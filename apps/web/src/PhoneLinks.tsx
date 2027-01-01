// 폰마다의 연결과 지문 (명세 187, 서버 phoneUnlock.ts): 설정의 두 목록과, 폰에서 한 번 권하는 지문 등록
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { phoneApi, type PhoneLink, type PhoneLinks } from './api'
import { PasswordField, usePasswordInput } from './appPassword'
import { askConfirm } from './askText'
import { flash } from './flash'
import { isoDay } from './format'
import { t } from './i18n'
import { Button } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { SetRow } from './parts/SetRow'
import { Sheet } from './phone/Sheet'
import { usePhone } from './phoneLayout'
import { qk } from './queries'
import { store } from './store'

const LATER = 'rw-finger-later'
const usePhoneLinks = (enabled = true) => useQuery({ queryKey: qk.phoneLinks, queryFn: phoneApi.links, enabled })

const KO: Record<string, string> = { Android: '안드로이드 폰', iPhone: '아이폰', iPad: '아이패드', Mac: '맥', Windows: '윈도우', Linux: '리눅스', Chrome: '크롬', Safari: '사파리', Edge: '엣지', Firefox: '파이어폭스', Opera: '오페라', 'Samsung Internet': '삼성 인터넷' }
/** 서버가 준 이름(기기 · 브라우저)을 화면의 말로 */
export const phoneName = (name: string): string => name === '?' ? t('이름을 모르는 기기', 'Unknown device') : t(name.split(' · ').map((x) => KO[x] ?? x).join(' · '), name)

/** 오늘이면 시각을, 아니면 날짜와 시각을 */
export function phoneWhen(iso: string, now = new Date()): string {
  const d = new Date(iso), time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return isoDay(d) === isoDay(now) ? t(`오늘 ${time}`, `today ${time}`) : t(`${d.getMonth() + 1}월 ${d.getDate()}일 ${time}`, `${d.getMonth() + 1}/${d.getDate()} ${time}`)
}
const day = (iso: string) => { const d = new Date(iso); return t(`${d.getMonth() + 1}월 ${d.getDate()}일`, `${d.getMonth() + 1}/${d.getDate()}`) }

const howText = (how: PhoneLink['how']): string => how === 'passkey' ? t('지문으로 열림', 'Opened with a fingerprint')
  : how === 'password' ? t('앱 비밀번호로 열림', 'Opened with the app password')
  : how === 'link' ? t('QR로 열림', 'Opened with the QR code')
  : how === 'computer' ? t('다른 컴퓨터의 앱으로 열림', 'Opened from the app on another computer')
  : t('전부터 연결됨', 'Connected from before')

/** 설정 › 폰에서 보기 아래의 두 목록. 비었으면 보이지 않는다 */
export function PhoneLinkList() {
  const client = useQueryClient()
  const v = usePhoneLinks().data
  const canFinger = useCanFinger()
  const [adding, setAdding] = useState(false)
  if (!v) return null
  const offer = v.offer && canFinger
  const act = (f: () => Promise<PhoneLinks>) => f().then((n) => client.setQueryData(qk.phoneLinks, n), (e: Error) => flash(e.message, undefined, { error: true }))
  const cut = async (l: PhoneLink) => {
    if (await askConfirm({
      title: l.here ? t('이 기기의 연결을 끊을까요?', 'Disconnect this device?') : t(`${phoneName(l.name)} 연결을 끊을까요?`, `Disconnect ${phoneName(l.name)}?`), ok: t('연결 끊기', 'Disconnect'), danger: true,
      hint: t('그 기기는 바로 잠깁니다. 지문이나 앱 비밀번호로 다시 열 수 있습니다. 잃어버린 기기이면 「등록한 지문」에서 그 지문도 제거하세요.', 'That device locks at once. A fingerprint or the app password can open it again. If the device is lost, remove its fingerprint under “Registered fingerprints” too.'),
    })) await act(() => phoneApi.cut(l.id))
  }
  const remove = async (id: string, name: string) => {
    if (await askConfirm({
      title: t(`${phoneName(name)}의 지문을 제거할까요?`, `Remove the fingerprint of ${phoneName(name)}?`), ok: t('제거', 'Remove'), danger: true,
      hint: t('이 지문으로는 앱을 열지 못합니다. 지금 연결된 기기는 그대로입니다.', 'This fingerprint no longer opens the app. Devices connected now stay connected.'),
    })) await act(() => phoneApi.removePasskey(id))
  }
  return (<>
    {v.links.length > 0 && <>
      <h3 className="set-h3">{t('연결된 폰', 'Connected phones')}</h3>
      <div className="set-rows" data-ui="연결된 폰">
        {v.links.map((l) => <SetRow key={l.id} ui="연결된 폰 줄" item={l.id} name={<>{phoneName(l.name)}{l.here && <span className="muted"> · {t('이 기기', 'this device')}</span>}</>} desc={`${howText(l.how)} · ${phoneWhen(l.seen)}`}>
          <Button data-ui="연결 끊기" onClick={() => void cut(l)}>{t('연결 끊기', 'Disconnect')}</Button>
        </SetRow>)}
      </div>
    </>}
    {(v.passkeys.length > 0 || offer) && <>
      <h3 className="set-h3">{t('등록한 지문', 'Registered fingerprints')}</h3>
      <div className="set-rows" data-ui="등록한 지문">
        {v.passkeys.map((p) => <SetRow key={p.id} ui="등록한 지문 줄" item={p.id} name={phoneName(p.name)} desc={<>{t(`${day(p.made)} 등록`, `Registered ${day(p.made)}`)}{p.used && ` · ${t(`마지막 사용 ${phoneWhen(p.used)}`, `last used ${phoneWhen(p.used)}`)}`}</>}>
          <Button data-ui="지문 제거" onClick={() => void remove(p.id, p.name)}>{t('제거', 'Remove')}</Button>
        </SetRow>)}
        {offer && <SetRow name={t('이 기기의 지문', 'Fingerprint of this device')} desc={t('아직 등록하지 않았습니다.', 'Not registered yet.')}>
          <Button data-ui="지문 등록" onClick={() => setAdding(true)}>{t('지문 등록', 'Register fingerprint')}</Button>
        </SetRow>}
      </div>
    </>}
    {adding && <FingerForm onClose={() => setAdding(false)} />}
  </>)
}

const onPhoneAddress = () => /\.ts\.net$/i.test(window.location.hostname)

/** 이 브라우저가 이 주소에서 지문을 등록할 수 있는가 */
function useCanFinger(): boolean {
  const [can, setCan] = useState(false)
  useEffect(() => {
    if (!onPhoneAddress() || typeof PublicKeyCredential === 'undefined' || typeof PublicKeyCredential.parseCreationOptionsFromJSON !== 'function') return
    let live = true
    void PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then((v) => { if (live) setCan(v) }, () => undefined)
    return () => { live = false }
  }, [])
  return can
}

/** App에 한 번 둔다: 링크 · QR · 비밀번호로 연 폰에 한 번 권한다. 「나중에」를 누르면 이 브라우저에는 다시 권하지 않는다 (설정에서는 등록할 수 있다) */
export function PhoneFingerOffer() {
  const [later, setLater] = useState(() => store.get(LATER, false))
  const can = useCanFinger()
  const touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  const offer = usePhoneLinks(can && touch && !later).data?.offer
  if (!can || !touch || later || !offer) return null
  return <FingerForm onClose={() => { store.set(LATER, true); setLater(true) }} />
}

const isNamed = (e: unknown, name: string) => e instanceof Error && e.name === name

function FingerForm({ onClose }: { onClose(): void }) {
  const phone = usePhone()
  const client = useQueryClient()
  const input = usePasswordInput('')
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    try {
      const { options } = await phoneApi.passkeyOptions(input.value)
      const made = await navigator.credentials.create({ publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options as unknown as PublicKeyCredentialCreationOptionsJSON) })
      if (!(made instanceof PublicKeyCredential)) throw new Error(t('지문을 등록하지 못했습니다. 다시 해 보세요.', 'Could not register the fingerprint. Try again.'))
      client.setQueryData(qk.phoneLinks, await phoneApi.addPasskey(made.toJSON()))
      flash(t('지문을 등록했습니다', 'Fingerprint registered'))
      onClose()
    } catch (e) {
      // 같은 폰에 이미 있는 지문: 다시 등록할 것이 없다
      if (isNamed(e, 'InvalidStateError')) { flash(t('이 기기의 지문은 이미 등록되어 있습니다', 'This device’s fingerprint is already registered')); onClose(); return }
      input.failed(isNamed(e, 'NotAllowedError') ? new Error(t('지문을 확인하지 못했습니다. 다시 눌러 보세요.', 'The fingerprint was not confirmed. Try again.')) : e)
      setBusy(false)
    }
  }
  const title = t('다음부터 지문으로 열까요?', 'Open with your fingerprint from now on?')
  const body = <>
    <p>{t('연결이 풀려도 이 폰에서 지문으로 다시 엽니다.', 'If the connection is lost, your fingerprint opens the app again on this phone.')}</p>
    <PasswordField input={input} onEnter={() => { if (!busy) void go() }} />
  </>
  const add = <Button primary data-ui="지문 등록" disabled={busy || !input.ready} onClick={() => void go()}>{t('지문 등록', 'Register fingerprint')}</Button>
  const skip = <Button ghost disabled={busy} onClick={onClose}>{t('나중에', 'Later')}</Button>
  if (!phone) return <Dialog title={title} ui="지문 등록" onClose={onClose} footer={<>{skip}{add}</>}>{body}</Dialog>
  return <Sheet head={title} ui="지문 등록 시트" onClose={onClose}><div className="ph-finger">{body}{add}{skip}</div></Sheet>
}
