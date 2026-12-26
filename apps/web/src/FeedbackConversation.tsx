import { createContext, useContext, useState, type ReactNode } from 'react'
import { centralConfirmation } from '@rw/core'
import { api, type FeedbackItem } from './api'
import { Icon } from './icons'
import { LinkText, MemoText } from './memo'
import { ListArea } from './parts/ListArea'
import { CardThread } from './parts/Card'
import { FeedbackMockups } from './FeedbackViewer'
import { feedbackConversation, latestReply, lockedBefore, type ThreadStep } from './feedbackThread'
import { foldBy, isMergeNotice } from './talkFold'
import type { ChatLine } from './FeedbackChat'
import { plural, t } from './i18n'
import { editChanges, type EditChange } from './feedbackSpec'
import { approvePartName } from './feedbackRowState'
import { feedbackLabel as label, REPLY } from './feedbackTags'
import { Tag } from './parts/Tag'
import { Button, IconButton, TextButton } from './parts/Button'
import { OlderToggle } from './OlderToggle'

export const verdictName = (v: string) => REPLY[v] ?? label(v)
/** 내 답의 태그: 저장 값 「반려」는 화면에서 「재처리」(결과가 틀렸다, 12/2 시안 3절). 이름은 REPLY 한 곳에 있다 */
export const sayName = verdictName
/** 앱의 대화가 남긴 글을 사용자가 카드의 「올리기」 · 확인 물음의 진행으로 맞다고 한 답의 이름: 만들라는 승인(진행)과 가른다 (12/2) */
export const confirmName = () => t('글 확인', 'Text confirmed')
/** 피드백을 남기는 사람의 GitHub 계정: 대화에 "나 (계정)"으로 */
export const Account = createContext<string | null>(null)
/** 반영 커밋 옆: 지금 앱에 들어 있는지 (10/4 피드백 "반영했는지 어떻게 봐?"). 모르면 아무것도 안 붙인다 */
export function InApp({ e }: { e: FeedbackItem }) {
  if (e.inApp === undefined) return null
  return e.inApp
    ? <span className="fbp-inapp" data-ui="앱에 있음" title={t('이 커밋이 지금 쓰는 앱에 들어 있습니다', 'This commit is in the app you are using')}> · {t('앱에 있음', 'In app')}</span>
    : <span className="fbp-inapp need" data-ui="업데이트 필요" title={t('고친 코드가 아직 이 앱에 없습니다. 상단바의 새 버전 버튼이나 설정 › 앱 기본정보에서 업데이트하세요', 'The fix is not in this app yet. Update with the new version button in the top bar or in Settings › About this app')}> · {t('앱 업데이트 필요', 'App update needed')}</span>
}

/** "10-04 14:00" (reviews.yaml의 at: 2026-10-04T14:00, 대화 기록의 at: ISO) */
export const whenOf = (at: string) => {
  if (!/Z$|[+-]\d\d:\d\d$/.test(at)) return at.replace('T', ' ').slice(5, 16)
  const d = new Date(at)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
/** 처리 기록의 칸 이름 (이름의 정본은 .agents/forms/feedback-answer.md). 저장 칸은 그대로다 */
export const FIELD_NAME = { understood: t('목표', 'Goal'), cause: t('이유', 'Reason'), note: t('변경', 'Changes') }
/** 질문에 답한 처리는 바꾼 것이 없으니 「결론」 */
export const handlingName = (state: string | undefined): string => (state === '답변' ? t('결론', 'Conclusion') : FIELD_NAME.note)

/** 말풍선 밖 아래 「ㄴ 변경사항」 줄의 한 칸 (기록 카드와 같은 부품 .kcard-thread) */
interface Change { name: string; text: ReactNode }
/** 대화 한 줄기의 말풍선 하나: 주고받은 글(처리 기록 · 답) 또는 맡은 대화의 글. notice = 앱의 합침 알림(접을 때 글로 세지 않는다) */
interface Bubble { notice?: boolean; time: number; at?: string; me: boolean; ui: string; name: string; tag?: string; text?: ReactNode; extra?: ReactNode; changes: Change[]; step?: { s: ThreadStep; i: number } }

const timeOf = (at: string | undefined, last: number) => (at ? new Date(at).getTime() || last : last)

/**
 * 주고받은 글(처리 · 답 · 내 답 · 코멘트)과 맡은 대화의 글을 시각순 한 줄기로 (12/2 시안 3절 「대화」).
 * 처리에서 바뀐 것(고친 칸 · 반영 커밋)과 대화의 도구 단계는 그 말풍선 밖 아래 「변경사항」으로 접는다.
 */
function bubblesOf(e: FeedbackItem, steps: ThreadStep[], lines: ChatLine[], user: string | null): Bubble[] {
  const out: Bubble[] = []
  let last = 0
  const lastHandling = steps.map((s) => s.kind === '처리' || s.kind === '다시 처리').lastIndexOf(true)
  const latest = e.status && latestReply(e.status)
  const confirm = centralConfirmation(e)
  steps.forEach((s, i) => {
    if (s.kind === '대기') return
    const at = 'at' in s ? s.at : undefined
    last = timeOf(at, last)
    if (s.who === '나') {
      const name = user ? `${t('나', 'Me')} (${user})` : t('나', 'Me')
      // 보고서를 고친 코멘트 (12/2 PR1b): 「수정 · 보고서를 고침」과 그 아래 칸마다 전 → 후
      if (s.kind === '코멘트' && 'edit' in s && s.edit) {
        const c = { at: s.at, note: s.note ?? '', edit: s.edit }
        out.push({ time: last, at, me: true, ui: '보고서를 고친 글', name, tag: t('수정', 'Revise'), text: t('보고서를 고침', 'Edited the report'), changes: editChanges(e, c).map(changeOf), step: { s, i } })
        return
      }
      out.push({ time: last, at, me: true, ui: '사용자 글', name, tag: s.kind === '진행' && at && at === confirm?.at ? confirmName() : 'approved' in s && s.approved ? approvePartName(s.approved.length) : sayName(s.kind), text: s.note && <MemoText text={s.note} />, changes: [], step: { s, i } })
      return
    }
    const handling = s.kind === '처리' || s.kind === '다시 처리'
    const changes: Change[] = []
    if (handling && 'changes' in s) for (const c of s.changes ?? []) changes.push({ name: `${FIELD_NAME[c.field]} ${t('고침', 'changed')}`, text: <><s className="muted">{c.from || '—'}</s> → {c.to || '—'}</> })
    if (handling && 'commit' in s && s.commit) changes.push({ name: t('앱에 반영', 'Applied'), text: <span className="mono">{s.commit}</span> })
    // 지금 처리 · 그 뒤 마지막 답은 위 보고서에 있다: 첫 줄만 적고 보고서를 가리킨다 (같은 글을 두 번 보이지 않게)
    const pointer = !!e.status && ((handling && i === lastHandling) || (s.kind === '답' && latest?.at === s.at))
    const note = 'note' in s ? s.note : undefined
    out.push({
      time: last, at, me: false, ui: '관리자 글', name: 'by' in s && s.by ? s.by : 'Claude',
      text: note && (pointer ? <span><LinkText text={note.split('\n')[0]!} /> <span className="muted">→ {t('보고서', 'see the report')}</span></span> : <MemoText text={note} />),
      extra: !pointer && 'mockups' in s && s.mockups ? <FeedbackMockups e={e} paths={s.mockups} /> : undefined,
      changes,
    })
  })
  for (const l of lines) {
    const time = new Date(l.at).getTime() || last
    if (l.kind === 'steps') {
      out.push({ time, at: l.at, me: false, ui: '', name: '', changes: [{ name: l.answer !== undefined ? t('기록', 'Recorded') : t(`도구 ${l.n}번`, `${l.n} tool use${l.n > 1 ? 's' : ''}`), text: l.answer ?? l.last }] })
    } else out.push({ time, at: l.at, me: l.kind === 'me', ui: l.kind === 'me' ? '사용자 글' : '에이전트 글', name: l.kind === 'me' ? t('나', 'Me') : 'Claude', text: l.kind === 'error' ? <span className="error-text">{l.text}</span> : <MemoText text={l.text} />, changes: [], notice: l.kind !== 'me' && isMergeNotice(l.text) })
  }
  out.sort((a, b) => a.time - b.time)
  // 도구 단계만인 줄은 앞 말풍선의 「변경사항」으로 붙인다 (앞이 없으면 혼자 남는다)
  const merged: Bubble[] = []
  for (const b of out) {
    const prev = merged.at(-1)
    if (!b.name && prev) prev.changes.push(...b.changes)
    else merged.push(b)
  }
  return merged
}

const EDIT_NAME = { title: t('제목', 'Title'), done_when: t('완료 조건', 'Done condition'), scope: t('건드릴 영역', 'Areas'), decided: t('정한 것', 'Decided') }
/** 보고서 고침 한 칸: 「완료 조건 3 — 전(취소선) → 후」, 더한 줄은 「추가: 후」, 뺀 줄은 「뺌: 전」 */
function changeOf(c: EditChange): Change {
  const name = c.n ? `${EDIT_NAME[c.field]} ${c.n}` : EDIT_NAME[c.field]
  const text = !c.from ? <>{t('추가', 'Added')}: {c.to}</> : !c.to ? <>{t('뺌', 'Removed')}: <s className="muted">{c.from}</s></> : <><s className="muted">{c.from}</s> → {c.to}</>
  return { name, text }
}

/** 말풍선 밖 아래 「ㄴ 변경사항 n ›」: 누르면 펼친다 */
function Changes({ list }: { list: Change[] }) {
  const [open, setOpen] = useState(false)
  if (!list.length) return null
  const title = t(`변경사항 ${list.length}`, `${plural(list.length, 'change')}`)
  return (
    <CardThread data-ui="바뀐 것">
      {open
        ? <>
          <div className="kcard-thread-head">{title} <TextButton type="button" onClick={() => setOpen(false)}>{t('접기', 'Collapse')}</TextButton></div>
          {list.map((c, i) => <div key={i} className="kcard-thread-say"><b>{c.name}</b> — {c.text}</div>)}
        </>
        : <button type="button" className="kcard-thread-line" aria-expanded={false} onClick={() => setOpen(true)}>{title} ›</button>}
    </CardThread>
  )
}

/**
 * 대화 (12/2 시안 3절): 보고서 아래 한 줄기. 내 글은 오른쪽 말풍선(.ac-me), 에이전트 · 관리자 글은 왼쪽 테두리 말풍선, 위에 작은 「이름 · 시각」.
 * 마지막 두 글만 보이고 위는 「이전 n개 ›」로 펼치고 접는다(foldBy). 내 글은 관리자가 답하기 전까지 연필로 고치고, 마지막 답은 되돌린다
 */
export function FeedbackTalk({ e, chatLines: lines = [], chatWaiting }: { e: FeedbackItem; chatLines?: ChatLine[]; chatWaiting?: boolean }) {
  const user = useContext(Account)
  const [all, setAll] = useState(false)
  const steps = feedbackConversation(e)
  const bubbles = bubblesOf(e, steps, lines, user)
  const waiting = steps.at(-1)?.kind === '대기' && !chatWaiting
  if (!bubbles.length && !waiting) return null
  const locked = lockedBefore(steps)
  const lastMine = steps.map((s) => s.who === '나').lastIndexOf(true)
  const { start, older } = foldBy(bubbles, (b) => !b.notice)
  const hidden = all ? 0 : start
  return (
    <ol className="fbt-list" data-ui="주고받은 기록">
      {older > 0 && <OlderToggle n={older} open={all} onToggle={() => setAll((v) => !v)} />}
      {bubbles.slice(hidden).map((b, k) => <Say key={hidden + k} e={e} b={b} locked={!!b.step && b.step.i < locked} undo={!!b.step && b.step.i === lastMine && b.step.i === steps.length - 1} />)}
      {waiting && <li className="fbt-wait muted">{t('에이전트가 다시 처리하기를 기다립니다', 'Waiting for the agent to rework it')}</li>}
    </ol>
  )
}

const UNDOABLE = ['승인', '반려', '진행', '중단', '논의']

/** 말풍선 하나 */
function Say({ e, b, locked, undo }: { e: FeedbackItem; b: Bubble; locked: boolean; undo: boolean }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const s = b.step?.s
  const at = b.at
  const edited = s && s.who === '나' && 'edited' in s ? s.edited : undefined
  // 보고서를 고친 글은 글이 아니라 고친 값이라 연필로 고치지 않는다 (다시 고치려면 보고서의 연필)
  const canEdit = !!s && s.who === '나' && !!at && s.kind !== '승인' && !('edit' in s && s.edit) && !locked && !editing
  const save = () => {
    if (!at || !draft.trim()) return
    api.editFeedbackNote(e.key, at, draft).then(() => { setEditing(false); setError(null) }).catch((err: Error) => setError(err.message))
  }
  return (
    <li className={`fbt-item${b.me ? ' me' : ''}`} data-ui={b.ui || undefined}>
      {b.name && <div className="fbt-who">{b.name}{at && ` · ${whenOf(at)}`}{edited && ` · ${t('고침', 'edited')} ${edited.slice(11, 16)}`}
        {undo && s && UNDOABLE.includes(s.kind) && <TextButton title={t('마지막 답(승인 · 재처리 · 진행 · 중단 · 논의)을 되돌립니다', 'Undo the last answer (approve, redo, proceed, stop or discuss)')} onClick={() => void api.reviewFeedback(e.key, null).catch((err: Error) => setError(err.message))}>{t('되돌리기', 'Undo')}</TextButton>}
        {canEdit && <IconButton sm muted className="fbp-say-edit" data-tip={t('수정', 'Edit')} aria-label={t(`수정: ${whenOf(at!)} 글`, `Edit: message at ${whenOf(at!)}`)} onClick={() => { setDraft(s.note ?? ''); setEditing(true) }}>{Icon.pencil}</IconButton>}
      </div>}
      {editing
        ? (
          <div className="fbp-text fbt-edit">
            <ListArea className="fbp-input" grow autoFocus value={draft} onText={setDraft} onSend={save}
              onKeyDown={(ev) => { if (ev.key === 'Escape') setEditing(false) }} />
            <span className="fbp-edit on">
              <Button onClick={() => setEditing(false)}>{t('취소', 'Cancel')}</Button>
              <Button primary className="tip-end" disabled={!draft.trim()} data-tip={t('저장 (⌘↵)', 'Save (⌘↵)')} onClick={save}>{t('저장', 'Save')}</Button>
            </span>
          </div>
        )
        : (b.text || b.tag || b.extra) && (
          <div className={b.me ? 'ac-me fbt-bub' : 'fbt-bub fbt-bub-ag'}>
            {/* 태그는 글 옆 칸으로 (12/14 버그: float로 띄우면 말풍선 폭이 태그를 빼고 재져 짧은 글이 두 글자씩 끊겼다) */}
            {b.tag && <Tag className="fbt-tag">{b.tag}</Tag>}<div className="fbt-body">{b.text}{b.extra}</div>
          </div>
        )}
      {error && <span className="error-text">{error}</span>}
      <Changes list={b.changes} />
    </li>
  )
}

