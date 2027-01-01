// 폰마다의 연결과 지문 (명세 187, 서버 phoneUnlock.ts): 기기 목록의 폰 줄과, 폰에서 한 번 권하는 지문 등록
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { phoneApi, type PhoneLink, type PhoneLinks, type PhonePasskey, type ServerPhones } from './api'
import { PasswordField, usePasswordInput } from './appPassword'
import { askConfirm } from './askText'
import { flash } from './flash'
import { isoDay } from './format'
import { t } from './i18n'
import { Button } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { Tag } from './parts/Tag'
import { Sheet } from './phone/Sheet'
import { usePhone } from './phoneLayout'
import { qk } from './queries'
import { store } from './store'

const LATER = 'rw-finger-later'
const usePhoneLinks = (enabled = true, every: number | false = false) => useQuery({ queryKey: qk.phoneLinks, queryFn: phoneApi.links, enabled, refetchInterval: every })

const KO: Record<string, string> = { Android: '안드로이드 폰', iPhone: '아이폰', iPad: '아이패드', Mac: '맥', Windows: '윈도우', Linux: '리눅스', Chrome: '크롬', Safari: '사파리', Edge: '엣지', Firefox: '파이어폭스', Opera: '오페라', 'Samsung Internet': '삼성 인터넷' }
/** 서버가 준 이름(기기 · 브라우저)을 화면의 말로 */
export const phoneName = (name: string): string => name === '?' ? t('이름을 모르는 기기', 'Unknown device') : t(name.split(' · ').map((x) => KO[x] ?? x).join(' · '), name)

/** 오늘이면 시각을, 아니면 날짜와 시각을 */
export function phoneWhen(iso: string, now = new Date()): string {
  const d = new Date(iso), time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return isoDay(d) === isoDay(now) ? t(`오늘 ${time}`, `today ${time}`) : t(`${d.getMonth() + 1}월 ${d.getDate()}일 ${time}`, `${d.getMonth() + 1}/${d.getDate()} ${time}`)
}

/** 기기 목록의 한 줄: 이어진 기기(link), 또는 이어진 기기가 없는 지문(passkey만) */
export type PhoneRow = { key: string; name: string; link?: PhoneLink; passkey?: PhonePasskey }
/** 기기마다 한 줄. 지문은 그것을 등록한 기기의 줄에 합치고, 이어진 기기가 없는 것만 따로 둔다 */
export function phoneRows(v: PhoneLinks): PhoneRow[] {
  const of = (id: string | undefined) => v.passkeys.find((p) => p.id === id)
  const used = new Set(v.links.map((l) => l.passkey))
  return [
    ...v.links.map((l): PhoneRow => { const passkey = of(l.passkey); return { key: l.id, name: l.name, link: l, ...(passkey && { passkey }) } }),
    ...v.passkeys.filter((p) => !used.has(p.id)).map((p): PhoneRow => ({ key: p.id, name: p.name, passkey: p })),
  ]
}

/** 지문 없이(비밀번호로) 다시 연 폰은 지문이 전의 줄에 남는다: 같은 이름의 지문이 따로 있는가 */
const twin = (v: PhoneLinks | undefined, r: PhoneRow): boolean => !r.passkey && !!v?.passkeys.some((p) => p.name === r.name)

/** 이 화면을 폰의 열쇠로 열었는가: 그때 「이 기기」는 앱이 도는 컴퓨터가 아니라 이 폰이다 */
export const usePhoneHere = (): boolean => usePhoneLinks().data?.links.some((l) => l.here) ?? false

/** 설정 › 여러 기기로 쓰기의 기기 목록에 드는 폰의 줄: 이 컴퓨터에 이어진 것과, 서버로 정한 컴퓨터에 이어진 것 */
export function PhoneDeviceRows({ me }: { /** 이 컴퓨터의 이름 */ me: string }) {
  const client = useQueryClient()
  const mine = usePhoneLinks(true, 60_000).data
  const far = useQuery({ queryKey: qk.phoneServer, queryFn: phoneApi.server, refetchInterval: 60_000 })
  const server = far.data?.server
  const canFinger = useCanFinger()
  const [adding, setAdding] = useState(false)
  const [cutting, setCutting] = useState<{ row: PhoneRow; twin: boolean; run(finger: boolean): Promise<unknown> } | null>(null)
  const here = (f: Promise<PhoneLinks>) => f.then((v) => client.setQueryData(qk.phoneLinks, v))
  // 답이 늦어 실패로 보여도 서버는 이미 끊었을 수 있다: 다시 읽는다
  const there = (f: Promise<ServerPhones>) => f.then((v) => client.setQueryData(qk.phoneServer, v)).catch((e: unknown) => { void far.refetch(); throw e })
  const remove = async (name: string, run: () => Promise<unknown>) => {
    if (await askConfirm({
      title: t(`${phoneName(name)}의 지문을 제거할까요?`, `Remove the fingerprint of ${phoneName(name)}?`), ok: t('지문 제거', 'Remove fingerprint'), danger: true,
      hint: t('이 지문으로는 앱을 열지 못합니다.', 'This fingerprint no longer opens the app.'),
    })) await run().catch((e: Error) => flash(e.message, undefined, { error: true }))
  }
  return (<>
    {mine && phoneRows(mine).map((r) => <PhoneDeviceRow key={r.key} row={r} at={me} onAdd={r.link?.here && mine.offer && canFinger ? () => setAdding(true) : undefined}
      onCut={(l) => setCutting({ row: r, twin: twin(mine, r), run: (finger) => here(phoneApi.cut(l.id, finger)) })} onRemove={(p) => void remove(r.name, () => here(phoneApi.removePasskey(p.id)))} />)}
    {server?.phones && phoneRows(server.phones).map((r) => <PhoneDeviceRow key={r.key} row={r} at={server.name}
      onCut={(l) => setCutting({ row: r, twin: twin(server.phones, r), run: (finger) => there(phoneApi.serverCut(l.id, finger)) })} onRemove={(p) => void remove(r.name, () => there(phoneApi.serverRemovePasskey(p.id)))} />)}
    {server?.error && <div className="setup-row dev-row off" data-ui="서버의 폰">
      <span className="g stopped" aria-hidden />
      <div className="setup-main"><div className="set-name">{t('서버의 폰', 'Phones on the server')}</div><div className="setup-desc">{t(`${server.name}에 이어진 폰을 볼 수 없습니다: ${server.error}`, `Cannot see the phones connected to ${server.name}: ${server.error}`)}</div></div>
      <div className="dev-acts"><Button data-ui="서버의 폰 다시 시도" disabled={far.isFetching} onClick={() => void far.refetch()}>{t('다시 시도', 'Try again')}</Button></div>
    </div>}
    {adding && <FingerForm onClose={() => setAdding(false)} />}
    {cutting && <CutDialog row={cutting.row} twin={cutting.twin} run={cutting.run} onClose={() => setCutting(null)} />}
  </>)
}

function PhoneDeviceRow({ row, at, onAdd, onCut, onRemove }: { row: PhoneRow; /** 이어진 컴퓨터의 이름 */ at: string; onAdd?: (() => void) | undefined; onCut(l: PhoneLink): void; onRemove(p: PhonePasskey): void }) {
  const { link, passkey } = row, on = !!(link?.live || link?.here)
  const state = on ? t('쓰는 중', 'In use') : link ? t(`마지막 사용 ${phoneWhen(link.seen)}`, `Last used ${phoneWhen(link.seen)}`)
    : passkey?.used ? t(`지문만 남음 · 마지막 사용 ${phoneWhen(passkey.used)}`, `Fingerprint only · last used ${phoneWhen(passkey.used)}`) : t('지문만 남음', 'Fingerprint only')
  return (
    <div className={`setup-row dev-row${on ? '' : ' off'}`} data-ui="폰 줄" data-item={row.key}>
      <span className={`g ${on ? 'solved' : 'stopped'}`} role="img" aria-label={on ? t('쓰는 중', 'In use') : t('쓰지 않음', 'Not in use')} />
      <div className="setup-main">
        <div className="set-name">{phoneName(row.name)}{link?.here && <small className="setup-sub">{t('이 기기', 'This device')}</small>}</div>
        <div className="setup-desc dev-meta"><span>{state}</span><span>{link ? t(`${at}에 연결`, `Connected to ${at}`) : at}</span></div>
        <div className="dev-accts"><Tag>{passkey ? t('지문 등록됨', 'Fingerprint registered') : t('지문 없음', 'No fingerprint')}</Tag></div>
      </div>
      <div className="dev-acts">
        {link && <Button data-ui="연결 끊기" onClick={() => onCut(link)}>{t('연결 끊기', 'Disconnect')}</Button>}
        {!link && passkey && <Button data-ui="지문 제거" onClick={() => onRemove(passkey)}>{t('지문 제거', 'Remove fingerprint')}</Button>}
        {onAdd && <Button data-ui="지문 등록" onClick={onAdd}>{t('지문 등록', 'Register fingerprint')}</Button>}
      </div>
    </div>
  )
}

/** 끊기 전에 한 번 묻는다. 잃어버린 폰은 지문까지 한 번에 제거한다 */
function CutDialog({ row, twin, run, onClose }: { row: PhoneRow; twin: boolean; run(finger: boolean): Promise<unknown>; onClose(): void }) {
  const [finger, setFinger] = useState(false)
  const [busy, setBusy] = useState(false)
  const name = phoneName(row.name)
  const go = () => { setBusy(true); run(finger).catch((e: Error) => flash(e.message, undefined, { error: true })).finally(onClose) }
  return (
    <Dialog ui="폰 연결 끊기" title={row.link?.here ? t('이 기기의 연결을 끊을까요?', 'Disconnect this device?') : t(`${name}의 연결을 끊을까요?`, `Disconnect ${name}?`)} onClose={onClose} footer={<>
      <Button autoFocus onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button danger disabled={busy} onClick={go}>{t('연결 끊기', 'Disconnect')}</Button>
    </>}>
      <p className="muted ask-hint">{finger ? t('그 기기는 바로 잠깁니다. 그 지문으로는 다시 열지 못합니다.', 'That device locks at once, and its fingerprint no longer opens the app.')
        : t('그 기기는 바로 잠깁니다. 지문이나 앱 비밀번호로 다시 열 수 있습니다.', 'That device locks at once. A fingerprint or the app password can open it again.')}</p>
      {twin && <p className="muted ask-hint">{t('이름이 같은 다른 줄에 지문이 남아 있습니다. 폰을 잃어버렸으면 그 지문도 제거하세요.', 'Another row with the same name still has a fingerprint. If the phone is lost, remove that one too.')}</p>}
      {row.passkey && <label className="ph-cut"><input type="checkbox" checked={finger} onChange={(e) => setFinger(e.target.checked)} />{t('등록한 지문도 제거 (폰을 잃어버렸을 때)', 'Also remove its fingerprint (if the phone is lost)')}</label>}
    </Dialog>
  )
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
      const made = await navigator.credentials.create({ publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options) })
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
