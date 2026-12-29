import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react'
import { LIMITS, type DocReview, type DocReviewChoice } from './api'
import { descriptionLines, MathText } from './parts/cardParts'
import { useConceptMacros } from './conceptMacros'
import { Icon } from './icons'
import { setInfoLeave, useInfoEditing } from './noteScreen'
import { useListText } from './parts/ListArea'
import { SendArea, SendBox } from './parts/SendArea'
import { Segmented } from './parts/Segmented'
import { Tag } from './parts/Tag'
import { Button } from './parts/Button'
import { t } from './i18n'

/**
 * 노트 정보의 공통 칸 (명세 70 ④): 개념노트와 프로젝트 마크다운 노트가 같은 부품으로 그린다.
 * 확인 상태(머리줄의 표시와 기본정보 상태 칸의 고르기 · 잠그기)와 요약 칸. noteParity.test.ts가 두 화면이 이 부품을 쓰는지 본다.
 */

const REVIEW: { v: DocReviewChoice; label: ReactNode; title: string }[] = [
  { v: 'none', label: <><i className="mark-ico" aria-hidden>{Icon.unchecked}</i> {t('확인 전', 'Not reviewed')}</>, title: t('확인 표시를 뺍니다', 'Removes the review mark') },
  { v: 'ok', label: <><i className="mark-ico" aria-hidden>{Icon.check}</i> {t('확인함', 'Reviewed')}</>, title: t('내용을 읽고 맞다고 확인했을 때. 본문이 바뀌면 "확인 뒤 고침"으로 바뀝니다', 'When you have read and confirmed the content. If the text changes, it becomes "Edited after review"') },
]

/** 확인 상태의 기호와 이름: 기본정보 · 링크 칸이 같이 쓴다. 확인 뒤 고침도 ○이라 이름으로 가린다 */
export const ReviewIcon = ({ review }: { review: DocReview }) => <i className="mark-ico" role="img" aria-label={reviewLabel(review)} title={reviewLabel(review)}>{review === 'ok' ? Icon.check : Icon.unchecked}</i>
export const reviewLabel = (review: DocReview): string => review === 'ok' ? t('확인함', 'Reviewed') : review === 'changed' ? t('확인 뒤 고침', 'Edited after review') : t('확인 전', 'Not reviewed')

/** 머리줄 상태 칸의 확인 표시: 확인함 · 확인 전 (확인 뒤 본문이 바뀌었으면 풍선말로 알린다) */
export function ReviewMark({ review }: { review: DocReview }) {
  return <span className="cn-confirm" data-ui="확인 표시" title={review === 'changed' ? t('확인 뒤 고침 — 본문을 다시 확인해 주세요', 'Edited after review. Please review the text again') : review === 'ok' ? t('확인함', 'Reviewed') : t('확인 전', 'Not reviewed')}>
    <i className="mark-ico" aria-hidden>{review === 'ok' ? Icon.check : Icon.unchecked}</i><span className="cn-confirm-text">{review === 'ok' ? t('확인함', 'Reviewed') : t('확인 전', 'Not reviewed')}</span>
  </span>
}

/**
 * 기본정보 「상태」 칸의 확인 상태와 잠금. 평소에는 값만(확인함 · 확인 전 · 확인 뒤 고침, 잠김), 정보 연필을 켜면 확인 고르기와 잠그기 칸.
 * before: 그 앞에 둘 종류 고유 값(프로젝트 노트의 진행 상태). tags: 잠김 앞의 표시(개념노트의 미완성). below: 맨 아래 줄(미완성 까닭)
 */
export function ReviewState({ review, at, locked, busy, onReview, onLock, before, unset, tags, below, again = false }: {
  review: DocReview
  /** 확인한 날 (있으면) */
  at?: string
  locked: boolean
  busy: boolean
  onReview(c: DocReviewChoice): void
  onLock(on: boolean): void
  before?: ReactNode
  /** 여기서 확인하지 않는 노트 (공부 노트는 옮길 때 확인한다, 명세 175): before만 보인다 */
  unset?: boolean
  tags?: ReactNode
  below?: ReactNode
  /** 이미 확인한 노트도 「확인함」을 다시 누를 수 있게 (기댄 글이 바뀌었을 때, 명세 156 C23) */
  again?: boolean
}) {
  const editing = useInfoEditing()
  // 검토 예정(todo)도 화면에서는 「확인 전」 하나로 보인다
  const cur: DocReviewChoice = review === 'ok' ? 'ok' : 'none'
  const shownAt = (review === 'ok' || review === 'changed') && at
  return <div className="cn-review" data-ui="확인 상태">
    {before}
    {unset ? null : editing
      ? <Segmented small role="radiogroup" aria-label={t('확인', 'Review')}>
        {REVIEW.map((r) => <button key={r.v} className={cur === r.v ? 'on' : ''} role="radio" aria-checked={cur === r.v} disabled={busy} title={r.title} onClick={() => { if (cur !== r.v || (again && r.v === 'ok')) onReview(r.v) }}>{r.label}</button>)}
      </Segmented>
      : <span className="cn-review-value"><i className="mark-ico" aria-hidden>{cur === 'ok' ? Icon.check : Icon.unchecked}</i> {reviewLabel(review)}</span>}
    {shownAt && <span className="muted">{shownAt}</span>}
    {editing && (review === 'changed' || again) && <span className="muted" title={at ? t(`${at}에 확인했습니다`, `Reviewed at ${at}`) : undefined}>{t('다시 확인하려면 ✓ 확인함', 'Click ✓ Reviewed to review again')}</span>}
    {tags}
    {!editing && locked && <Tag className="cn-state" title={t('앱과 에이전트가 이 노트를 고치지 않습니다', 'The app and agents do not edit this note')}>{t('잠김', 'Locked')}</Tag>}
    {editing && <label className="check" data-ui="고치기 잠금" title={t('잠그면 앱과 에이전트가 이 노트를 고치지 않습니다. 잠긴 노트도 연필을 누르면 고치는 동안만 풀립니다', 'When locked, the app and agents do not edit this note. The pencil still unlocks it while you edit')}>
      <input type="checkbox" checked={locked} disabled={busy} onChange={(e) => onLock(e.target.checked)} />{t('잠그기', 'Lock')}
    </label>}
    {below}
  </div>
}

/**
 * 요약 글: 카드와 똑같이 그린다 (`$…$` 안은 KaTeX, "- " 줄은 글머리표).
 * 공유 기호 파일의 정의를 쓰고, 그래도 그리지 못하는 수식 조각은 뺀다 — 메모용 그리개는 기호 정의를 읽지 않아 `\Kempe` 같은 명령이 빨간 글로 남았다.
 */
export function DescriptionText({ text }: { text: string }) {
  const macros = useConceptMacros()
  return (
    <div className="rs-desc-text">
      {descriptionLines(text).map((l, i) => <div key={i} className={l.bullet ? 'b' : ''}><MathText text={l.text} macros={macros} dropBad /></div>)}
    </div>
  )
}

/** 요약 길이 (줄바꿈은 세지 않는다) */
export const summaryLength = (s: string) => s.replace(/\n/g, '').length

/**
 * 기본정보 「요약」 칸 (명세 70 ④: 두 노트가 같은 칸). 평소에는 적은 요약(없으면 저절로 뽑은 글을 흐리게), 정보 연필을 켜면 입력란.
 * 연필을 끌 때 적던 글이 달라졌으면 저장하고, 저장하지 못하면 고치는 채로 둔다(적던 글이 남는다).
 * field: 칸의 값(없으면 칸이 숨는다), open: 입력란이 열렸다(기본정보의 wide에 쓴다)
 */
export function useSummaryField({ doc, written, auto, placeholder, save }: {
  /** 이 노트 (바뀌면 입력란을 새로 연다) */
  doc: string
  /** 적어 둔 요약 */
  written: string
  /** 적은 요약이 없을 때 대신 보이는 글 (프로젝트 노트는 본문 첫 문단) */
  auto?: string
  placeholder: string
  save(v: string): Promise<boolean>
}): { field: ReactNode; open: boolean } {
  const editing = useInfoEditing()
  /** 고치는 중의 글. null이면 고치지 않는 중 */
  const [desc, setDesc] = useState<string | null>(null)
  // 요약은 글머리와 수식만 그리고 링크는 그리지 않으므로(DescriptionText) @ · [[ 없이 목록 쓰기만 한다
  const list = useListText(desc ?? '', setDesc)
  useEffect(() => setDesc(editing ? written : null), [editing, doc]) // eslint-disable-line react-hooks/exhaustive-deps
  const ok = desc === null || summaryLength(desc) <= LIMITS.description
  useEffect(() => {
    setInfoLeave(async () => (desc === null || desc === written ? true : ok ? save(desc) : false))
    return () => setInfoLeave(null)
  })
  const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') setDesc(written) }
  const send = () => { if (desc !== null && ok && desc !== written) void save(desc) }
  if (desc === null) {
    const text = written || auto
    return {
      open: false,
      field: text && <div className={written ? '' : 'muted'} title={written ? undefined : t('적은 요약이 없어 본문 첫 문단에서 뽑았습니다', 'No summary written, so the first paragraph is used')}><DescriptionText text={text} /></div>,
    }
  }
  return {
    open: true,
    field: <div>
      <SendArea className="rs-desc-input" rows={4} value={list.value} aria-label={t('요약', 'Summary')} placeholder={placeholder}
        onChange={list.onChange} onPaste={list.onPaste} onCopy={list.onCopy} onCut={list.onCut} onSend={send} onKeyDown={(e) => { keys(e); if (!e.defaultPrevented) list.onKeyDown(e) }} />
      <SendBox className="rs-desc-bar" onSend={send} onKeyDown={keys}>
        <span className={`rs-count${ok ? '' : ' over'}`}>{summaryLength(desc)}/{LIMITS.description}</span>
        <span className="sp" />
        <Button sm disabled={desc === written} onClick={() => setDesc(written)}>{t('취소', 'Cancel')}</Button>
        <Button primary sm disabled={!ok || desc === written} onClick={send}>{t('저장', 'Save')}</Button>
      </SendBox>
    </div>,
  }
}
