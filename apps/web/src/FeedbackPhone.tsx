import { useEffect, useRef, useState } from 'react'
import { feedbackChanged, req } from './api'
import { FeedbackPage } from './FeedbackPage'
import { flash } from './flash'
import { t } from './i18n'
import { Banner } from './parts/Banner'
import { Button } from './parts/Button'
import { ListArea } from './parts/ListArea'
import { Segmented } from './parts/Segmented'
import { usePhone } from './phoneLayout'
import { like } from './store'
import { keptDrafts } from './unsent'
import { PhoneTurns } from './phone/PhoneTurns'
import { Sheet } from './phone/Sheet'
import { smallPicture } from './phone/smallPicture'
import { feedbackTurns, turnSum, useTurns } from './phone/turns'

/** 마지막에 본 갈래: 항목을 열었다 돌아와도 그대로 (창을 다시 열면 「답할 것」부터) */
let lastView: 'turns' | 'all' = 'turns'

/**
 * 피드백 (관리 › 피드백, 12/26 승인): 폰에서는 답할 것 | 모두, 맥에서는 「모두」의 화면 그대로. 항목을 바로 연 주소(열쇠)와 제안은 모두에서 연다.
 * 맥의 창을 폰 폭으로 줄여도(폰을 돌려도) 보던 항목과 쓰던 글이 닫히지 않게, 두 폭이 같은 자리에 같은 화면을 그리고 「모두」로 남는다
 */
export function FeedbackScreen({ focus, proposals, onSaved }: { focus?: string; proposals?: string; onSaved(m: string): void }) {
  const phone = usePhone(), opened = focus !== undefined || proposals !== undefined
  const [picked, setPicked] = useState(phone ? lastView : 'all')
  useEffect(() => { if (!phone) setPicked('all') }, [phone])
  const view = !phone || opened ? 'all' : picked
  const pick = (v: 'turns' | 'all') => { lastView = v; setPicked(v) }
  return (
    <div className={phone ? 'ph-feedback' : 'ph-feedback is-wide'} data-ui={phone ? '폰 피드백' : undefined}>
      {phone && !opened && <ViewPick view={view} pick={pick} />}
      {view === 'turns' ? <PhoneTurns key="turns" scope="feedback" onSaved={onSaved} /> : <FeedbackPage key="all" focus={focus} proposals={proposals} />}
    </div>
  )
}

function ViewPick({ view, pick }: { view: 'turns' | 'all'; pick(v: 'turns' | 'all'): void }) {
  const n = turnSum(feedbackTurns(useTurns().items))
  return (
    <Segmented className="ph-seg" role="tablist" aria-label={t('보기', 'View')} data-ui="폰 피드백 보기">
      <button role="tab" aria-selected={view === 'turns'} className={view === 'turns' ? 'on' : ''} onClick={() => pick('turns')}>{n ? t(`답할 것 ${n}`, `To answer ${n}`) : t('답할 것', 'To answer')}</button>
      <button role="tab" aria-selected={view === 'all'} className={view === 'all' ? 'on' : ''} onClick={() => pick('all')}>{t('모두', 'All')}</button>
    </Segmented>
  )
}

const KINDS = ['수정', '질문', '제안'] as const
type Kind = typeof KINDS[number]
const KIND_NAME: Record<Kind, string> = { 수정: t('수정', 'Fix'), 질문: t('질문', 'Question'), 제안: t('제안', 'Suggestion') }
const unsent = keptDrafts<{ kind: Kind; text: string }>('phone-feedback', like({ kind: '수정', text: '' }))

const themeName = () => {
  const theme = document.documentElement.getAttribute('data-theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  return theme === 'dark' ? t('다크', 'Dark') : t('라이트', 'Light')
}

/** 새 피드백: 화면 부위 없이 앱 전체에 대한 글로 남긴다 (맥의 피드백 모드와 같은 곳에 저장된다) */
export function NewFeedbackSheet({ onClose }: { onClose(): void }) {
  const [kept] = useState(() => unsent.get('new'))
  const [kind, setKindState] = useState<Kind>(kept?.kind ?? '수정'), [text, setTextState] = useState(kept?.text ?? '')
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  // 붙인 그림 (2027-01-02 사용자 승인 시안 phone-places). 글과 달리 초안에 남지 않아, 붙인 동안은 바깥을 눌러도 시트를 닫지 않는다
  const [image, setImage] = useState<string | null>(null), picker = useRef<HTMLInputElement>(null)
  const attach = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try { setImage(await smallPicture(file)) } catch { setError(t('이 그림을 읽지 못했습니다. 다른 그림을 골라 주세요.', 'Could not read this picture. Choose another one.')) }
  }
  const keep = (k: Kind, v: string) => { setKindState(k); setTextState(v); if (v.trim()) unsent.set('new', { kind: k, text: v }); else unsent.delete('new') }
  const save = async () => {
    setBusy(true); setError(null)
    try {
      const res = await req('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, target: '', text, snippet: '', route: location.hash || '#/', viewport: `${innerWidth}×${innerHeight}`, theme: themeName(), ...(image && { image }) }) })
      const b = await res.json()
      if (!res.ok) throw new Error(b.error)
      unsent.delete('new')
      feedbackChanged()
      flash(t('피드백을 남겼습니다', 'Feedback saved'))
      onClose()
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (
    <Sheet head={t('새 피드백', 'New feedback')} ui="새 피드백 시트" onClose={onClose} held={() => !!image}>
      {error && <Banner danger>{error}</Banner>}
      <Segmented className="ph-seg" role="radiogroup" aria-label={t('종류', 'Kind')}>
        {KINDS.map((k) => <button key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => keep(k, text)}>{KIND_NAME[k]}</button>)}
      </Segmented>
      <ListArea className="fbp-input ph-memo-text" rows={5} autoFocus value={text} onText={(v) => keep(kind, v)} placeholder={t('앱에서 고칠 점이나 묻고 싶은 것', 'What to fix or ask about the app')} aria-label={t('피드백', 'Feedback')} />
      {image && <div className="ph-attached" data-ui="붙인 그림"><img src={image} alt={t('붙인 그림', 'Attached picture')} />
        <Button onClick={() => setImage(null)}>{t('그림 제거','Remove picture')}</Button></div>}
      {!image && <Button className="ph-memo-save" data-ui="그림 붙이기" disabled={busy} onClick={() => picker.current?.click()}>{t('그림 붙이기', 'Attach a picture')}</Button>}
      <input ref={picker} type="file" accept="image/*" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; void attach(file) }} />
      <Button primary lg className="ph-memo-save" disabled={busy || !text.trim()} onClick={() => void save()}>{t('저장', 'Save')}</Button>
    </Sheet>
  )
}
