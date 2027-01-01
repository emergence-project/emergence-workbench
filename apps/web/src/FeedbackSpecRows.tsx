// 보고서를 작업 명세로 (12/2 PR1b, 시안 feedback-redesign 3절): 완료 조건 · 범위 · 정한 것 · 작업 정보 줄, 고치기, 새 판 알림, 옛 양식. FeedbackReport.tsx가 길어 나눴다 (순수 계산은 feedbackSpec.ts)
import { centralConfirmation, doneLineChecked, doneLineMark, feedbackRests, lineApproved, partlyDone, userChecks } from '@rw/core'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { FeedbackItem } from './api'
import type { ChatRow } from './api/agentChats'
import { confirmName, sayName } from './FeedbackConversation'
import { whenOf } from './feedbackFormat'
import { SinceReport } from './FeedbackSince'
import { approvePartName, userCheckName } from './feedbackRowState'
import { type EditField, type ReportDraft, type ReportView } from './feedbackSpec'
import { t } from './i18n'
import { Icon } from './icons'
import { LinkText, MemoText } from './memo'
import { IconButton, TextButton } from './parts/Button'
import { VoiceArea } from './parts/VoiceArea'

/** 보고서 표의 한 줄: 왼쪽 회색 이름 칸. locked = 고치는 동안 흐린 칸 */
export const Row = ({ name, ui, locked, children }: { name: string; ui?: string; locked?: boolean; children: ReactNode }) =>
  <div className={`fbp-rep-row${locked ? ' locked' : ''}`} data-ui={ui}><dt>{name}</dt><dd className="fbp-rep-cell">{children}</dd></div>

/** 사용자가 고친 값 표시 (에이전트가 다음 판에 반영하기 전) */
export const MineMark = () => <span className="fbp-mine" data-ui="내가 고침" title={t('내가 고친 값입니다. 에이전트가 다음 판에 반영합니다', 'You edited this. The agent puts it in the next version')}>{t('내가 고침', 'My edit')}</span>

/**
 * 그 자리에서 고치는 글칸 (상자 없이 같은 표에서, 시안 3절 「고치기」): 옅은 밑줄, 누르면 옅은 바탕 + 진한 밑줄. 글에 맞춰 높이가 는다.
 * single = 한 줄(제목 · 완료 조건): Enter는 줄을 바꾸지 않고 onEnter(다음 조건 더하기). 한글 조합 중 Enter는 건드리지 않는다. ⌘↵ 저장은 보고서 칸이 받는다
 */
export function EdField({ value, onChange, single, onEnter, label, className = '' }: { value: string; onChange(v: string): void; single?: boolean; onEnter?(): void; label: string; className?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])
  return <textarea ref={ref} className={`fbp-ed ${className}`} rows={1} value={value} aria-label={label} data-ui="보고서 수정 칸"
    onChange={(ev) => onChange(single ? ev.target.value.replace(/\r?\n/g, ' ') : ev.target.value)}
    onKeyDown={(ev) => {
      if (!single || ev.key !== 'Enter' || ev.metaKey || ev.ctrlKey || ev.nativeEvent.isComposing) return
      ev.preventDefault()
      onEnter?.()
    }} />
}

/** 고친 칸의 이름 (충돌 · 빈 값 알림) */
export const editFieldName = (f: EditField): string =>
  ({ title: t('제목', 'Title'), done_when: t('완료 조건', 'Done condition'), scope: t('건드릴 영역', 'Areas'), decided: t('정한 것', 'Decided') })[f]

/** 저장하지 못한 칸 표시: 새 판에서도 바뀌었거나 빈 값 */
export const Clash = () => <span className="error-text fbp-clash" data-ui="고친 칸 충돌">{t('저장하지 못한 칸', 'Not saved')}</span>

/** 사용자의 결정(진행 · 논의 · 중단)과 그 말: 정한 것 줄에 시각과 인용으로. 앱의 대화가 남긴 글의 첫 진행은 「글 확인」(만들라는 승인이 아님, 12/2) */
function decisions(e: FeedbackItem): { at: string; text: string }[] {
  const all = e.review ? [...(e.review.history ?? []), e.review] : []
  const confirm = centralConfirmation(e)
  return all.filter((v) => v.approved || v.verdict === '진행' || v.verdict === '논의' || v.verdict === '중단')
    .map((v) => ({ at: v.at, text: `${v === confirm ? confirmName() : v.approved ? approvePartName(v.approved.length) : sayName(v.verdict)}${v.note ? ` ${t(`「${v.note.split('\n')[0]}」`, `"${v.note.split('\n')[0]}"`)}` : ''}` }))
}

/** 완료 조건 · 범위 · 정한 것 줄 (보는 때와 고치는 때가 같은 표) */
export function SpecRows({ e, view, draft, setDraft, conflicts }: { e: FeedbackItem; view: ReportView; draft: ReportDraft | null; setDraft(d: ReportDraft): void; conflicts?: ReadonlySet<EditField> }) {
  // 더한 조건 줄로 글자 자리를 옮긴다 (줄 열쇠가 차례라 새로 그려지는 칸이 더한 칸이 아닐 수 있다)
  const [focus, setFocus] = useState(-1)
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    if (focus < 0) return
    list.current?.querySelectorAll<HTMLTextAreaElement>('.fbp-done-line textarea')[focus]?.focus()
    setFocus(-1)
  }, [focus])
  const said = decisions(e)
  // 아직 닫을 수 없거나 볼 것이 남은 반영: 줄마다 어디까지인지(승인함 · 남음) 보인다
  const part = !!partlyDone(e) || userChecks(e).length > 0
  const ed = draft
  const setDone = (done: string[], at = -1) => { if (ed) { setDraft({ ...ed, done }); setFocus(at) } }
  return <>
    {!ed && <SinceReport e={e} />}
    {(view.done.length > 0 || ed) && (
      <Row name={t('완료 조건', 'Done condition')} ui="완료 조건">
        <ol ref={list} className={`fbp-done${ed ? ' editing' : ''}`}>
          {ed
            ? ed.done.map((text, i) => (
              <li key={i} className="fbp-done-line">
                <span className="fbp-done-box" aria-hidden>☐</span>
                <EdField single value={text} label={t(`완료 조건 ${i + 1}`, `Done condition ${i + 1}`)}
                  onChange={(v) => setDone(ed.done.map((x, j) => (j === i ? v : x)))} onEnter={() => setDone([...ed.done.slice(0, i + 1), '', ...ed.done.slice(i + 1)], i + 1)} />
                <IconButton type="button" sm className="fbp-done-x" data-ui="조건 제거" aria-label={t(`완료 조건 ${i + 1} 제거`, `Remove done condition ${i + 1}`)} data-tip={t('제거', 'Remove')} onClick={() => setDone(ed.done.filter((_, j) => j !== i))}>{Icon.x}</IconButton>
              </li>
            ))
            : view.done.map((d, i) => {
              // ✓ (12/13 피드백 14:03 「수행한 작업이면 체크가 되어 있어야」): 앱에서 확인함, 사용자가 승인함, PR 시험을 통과한 고침이 지금 앱에 들어 있음 셋 중 하나.
              // 일부 반영의 수 · 단계 줄과 같은 규칙 (core doneLineMark, 12/25)
              const mark = doneLineMark(d, { approved: lineApproved(e, d.text), inApp: e.inApp })
              const ok = doneLineChecked(mark) ? mark as 'app' | 'approved' | 'shipped' : undefined
              const why = { app: t('앱에서 확인함', 'Checked in the app'), approved: t('승인함', 'Approved'), shipped: t('PR 시험을 통과했고 지금 앱에 들어 있음', 'Passed in the pull request and is in the app now') }
              return <li key={i} className={`fbp-done-line${ok ? ' ok' : ''}`}>
                <span className="fbp-done-box" aria-label={ok ? why[ok] : t('아직', 'Not yet')}>{ok ? '✓' : '☐'}</span>
                <span className="fbp-done-text"><LinkText text={d.text} /></span>
                {d.app && !d.user ? <span className="fbp-done-at" title={t('지금 앱에 들어가 앱에서 확인한 시각', 'When it was checked in the app that contains the fix')}>{whenOf(d.app)}</span>
                  : d.user ?<span className="fbp-done-pr" title={t('에이전트가 확인할 수 없어 내가 앱에서 볼 조건입니다. 이 피드백을 닫으면 확인한 것이 됩니다', 'The agent cannot check this one, so you check it in the app. Closing this feedback counts as your check')}>{userCheckName()}</span>
                  : part && mark === 'approved' ? <span className="fbp-done-pr" title={t('이 조건은 승인했습니다', 'You approved this condition')}>{why.approved}</span>
                  : part && mark === 'none' ? <span className="fbp-done-pr" title={t('아직 하지 않은 조건입니다', 'This condition is not done yet')}>{t('남음', 'Left')}</span>
                  : d.pr && <span className="fbp-done-pr" title={ok === 'shipped' ? why.shipped : t('PR의 시험에서 통과했습니다. 변경사항이 앱에 들어가면 ✓가 붙습니다', 'Passed in the pull request. It gets a ✓ once the fix is in the app')}>{t('PR에서 통과', 'Passed in PR')}</span>}
              </li>
            })}
          {ed && <li className="fbp-done-add"><TextButton muted type="button" data-ui="조건 추가" onClick={() => setDone([...ed.done, ''], ed.done.length)}>＋ {t('조건 추가', 'Add a condition')}</TextButton></li>}
        </ol>
        {!ed && view.mine.has('done_when') && <MineMark />}
        {ed && conflicts?.has('done_when') && <Clash />}
      </Row>
    )}
    {(view.scope || ed) && (
      <Row name={t('건드릴 영역', 'Areas')} ui="범위">
        <table className="fbp-scope">
          <thead><tr><th>{t('바꾼다', 'Changes')}</th><th>{t('바꾸지 않는다', 'Keeps')}</th></tr></thead>
          <tbody><tr>
            {ed
              ? <>
                <td><EdField value={ed.change} label={t('바꾼다 (한 줄에 하나)', 'Changes (one per line)')} onChange={(v) => setDraft({ ...ed, change: v })} /></td>
                <td><EdField value={ed.keep} label={t('바꾸지 않는다 (한 줄에 하나)', 'Keeps (one per line)')} onChange={(v) => setDraft({ ...ed, keep: v })} /></td>
              </>
              : <>
                <td>{view.scope?.change.map((x, i) => <div key={i}><LinkText text={x} /></div>)}</td>
                <td>{view.scope?.keep.map((x, i) => <div key={i}><LinkText text={x} /></div>)}</td>
              </>}
          </tr></tbody>
        </table>
        {!ed && view.mine.has('scope') && <MineMark />}
        {ed && conflicts?.has('scope') && <Clash />}
      </Row>
    )}
    {(said.length > 0 || view.decided || ed) && (
      <Row name={t('정한 것', 'Decided')} ui="정한 것">
        {said.map((s) => <div key={s.at} className="fbp-said"><span className="muted">{whenOf(s.at)}</span> {t('나', 'Me')} {s.text}</div>)}
        {ed
          ? <VoiceArea grow className="fbp-ed" rows={1} data-ui="보고서 수정 칸" value={ed.decided} aria-label={t('정한 것', 'Decided')} onText={(v) => setDraft({ ...ed, decided: v })} row={(mic) => mic} />
          : view.decided && <div className="fbp-said"><span className="muted">{whenOf(view.decided.at)}</span> <MemoText text={view.decided.text} /></div>}
        {!ed && view.mine.has('decided') && <MineMark />}
        {ed && conflicts?.has('decided') && <Clash />}
      </Row>
    )}
  </>
}

/** 작업 정보 (접힘): 위치 · 검증. 에이전트는 접힘과 상관없이 이 칸을 늘 받는다 */
export function WorkInfo({ st, locked }: { st: NonNullable<FeedbackItem['status']>; locked?: boolean }) {
  const [open, setOpen] = useState(false)
  if (!st.target && !st.verify) return null
  return (
    <Row name={t('작업 정보', 'Work info')} ui="작업 정보" locked={locked}>
      <TextButton type="button" className="fbp-more-btn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{t('위치 · 검증', 'Location · verification')} {open ? '⌄' : '›'}</TextButton>
      {open && (
        <div className="fbp-more">
          {st.target && <div><b>{t('위치', 'Location')}</b><MemoText text={st.target} /></div>}
          {st.verify && <div><b>{t('검증', 'Verification')}</b><MemoText text={st.verify} /></div>}
          <div className="muted">{t('에이전트는 접힘과 상관없이 이 칸을 늘 받습니다.', 'The agent always gets these, folded or not.')}</div>
        </div>
      )}
    </Row>
  )
}

/** 옛 양식: 완료 조건 · 범위 · 작업 정보가 없는 처리 기록 (결과 단계 · 끝남이면 그리지 않는다) */
export const LegacyNote = () => (
  <div className="fbp-legacy" data-ui="옛 양식">{t('옛 양식이라 완료 조건 · 건드릴 영역 · 작업 정보가 없습니다. 진행하면 대화가 먼저 빈 칸을 채워 다음 판을 만든 뒤 일합니다.', 'This report is in the old format, without a done condition, areas or work info. If you go ahead, the conversation first fills them in as the next version, then works.')}</div>
)

/** 새 판 알림: 펼쳐 둔 동안 판이 바뀌면 한 줄. 누를 때 바꾼다(그 전엔 보던 판) */
export const NewVersion = ({ n, at, onShow }: { n: number; at?: string; onShow(): void }) => (
  <div className="fbp-newver" data-ui="새 판 알림" role="status">{t(`새 판(${n}판)이 있습니다`, `A new version (v${n}) is here`)}{at && ` · ${whenOf(at)}`} <TextButton type="button" onClick={onShow}>{t('보기', 'Show')}</TextButton></div>
)

/** 맡은 대화의 지금: 쉼(내 답을 기다림) · 일하는 중 (12/2 「피드백 하나에 대화 하나 · 쉼」, core feedbackRests) */
export function ChatNow({ chat, live }: { chat: ChatRow | null; live: boolean }) {
  if (!chat) return null
  const now = live ? t('일하는 중', 'Working') : feedbackRests(chat) ? t('쉼 · 내 답 기다림', 'Idle · your turn') : null
  return <span className="muted fbp-chat-now" data-ui="맡은 대화 상태">{t('맡은 대화', 'Conversation')} 「{chat.title}」{now && ` · ${now}`}</span>
}
