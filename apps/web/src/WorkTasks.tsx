import { MoreMenu } from './parts/MoreMenu'
import type { JournalEntry } from '@rw/core'
import { SendBox } from './parts/SendArea'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ConflictError, taskRules, tasksApi, type NewTask, type OpenTodo, type Task, type TaskDiagnostic, type Topic, type Verdict } from './api'
import { Dialog } from './parts/Dialog'
import { askConfirm } from './askText'
import type { FlashAction } from './flash'
import { isoDay, monthDay } from './format'
import { WEEK_DAYS, weekStartOf } from './homeData'
import { Icon } from './icons'
import { AgentTag } from './parts/NameTag'
import { useTaskScan } from './projectQueries'
import { qk } from './queries'
import { go } from './router'
import { StatusDot } from './parts/StatusDot'
import { agentName, agentPrompt, briefCounts, cardAsks, cardConclusion, judgeFace, needsJudgment, TASK_DOT, TASK_STATE_LABEL, taskTiming, weekItems, type WeekItem, type WeekMark } from './taskView'
import { t } from './i18n'
import { MarkIcon } from './marks'
import { draftMap } from './unsent'
import { ListArea } from './parts/ListArea'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { Tag } from './parts/Tag'
import { Button, IconButton, TextButton } from './parts/Button'
import { Banner } from './parts/Banner'

/**
 * 기록 화면의 맡긴 일 (10/7 사용자 결정, 시안 v31. 10/21 작업 탭을 기록 안으로 합침): 브리핑 · 한 주 달력, 판단 카드, 맡긴 일 목록, 맡기기 창.
 * 보고서 한 장은 TaskReport.tsx. 파일 형식과 규칙: docs/agent-delegated-work.md
 */

/** 이 프로젝트의 맡긴 일 (화면 캐시, 맡긴 일 파일이 바뀌면 다시 받는다). reload는 고친 뒤 부른다 */
export function useTasks(rid: string) {
  const client = useQueryClient()
  const q = useTaskScan(rid)
  return {
    tasks: q.data?.tasks ?? [], diagnostics: q.data?.diagnostics ?? [], loaded: q.isSuccess, error: q.error?.message ?? null,
    /** 이 저장소가 형식 2 쓰기를 켰다 (명세 107 C17) */
    format2: q.data?.format2 === true,
    reload: () => client.invalidateQueries({ queryKey: qk.tasks(rid) }),
  }
}

type Saved = (m: string, action?: FlashAction) => void

/**
 * 에이전트를 깨우는 말을 복사한다 (10/7): 맡긴 뒤 · 종결 조건 승인 뒤 · 수정 요청 뒤 알림의 버튼, 보고서 ⋯ 메뉴.
 * 실행은 앱 밖이므로 사용자가 그 프로젝트 폴더의 Claude Code나 Codex에 붙여 넣는다.
 */
export function copyAgentPrompt(file: string, onSaved: Saved) {
  const text = agentPrompt(file, taskRules.doc)
  const failed = () => onSaved(t(`복사하지 못했습니다. 이 말을 에이전트에게 주세요: ${text}`, `Could not copy. Give this to the agent: ${text}`))
  try {
    navigator.clipboard.writeText(text).then(() => onSaved(t('복사했습니다. 그 프로젝트 폴더의 Claude Code나 Codex에 붙여 넣으세요', "Copied. Paste it into Claude Code or Codex in that project's folder")), failed)
  } catch { failed() }
}
export const agentAction = (file: string, onSaved: Saved): FlashAction => ({ label: t('에이전트에게 줄 말 복사', 'Copy prompt for agent'), run: () => copyAgentPrompt(file, onSaved) })

/** 판단 하나를 보내고, 다른 곳에서 파일이 바뀌었으면 다시 읽으라고 알린다. 에이전트가 이어서 할 판단(종결 조건 승인 · 수정)이면 깨울 말 복사를 붙인다 */
export async function sendJudgment(rid: string, tk: Task, verdict: Verdict, extra: { note?: string; seconds?: number; endCondition?: string }, onSaved: Saved, reload: () => unknown) {
  try {
    await tasksApi(rid).judge(tk.id, { verdict, ...extra, baseHash: tk.hash })
    const wake = verdict === 'send-back' || (verdict === 'approve' && tk.state === 'proposed') ? agentAction(tk.file, onSaved) : undefined
    onSaved(verdict === 'approve' ? (tk.state === 'proposed' ? t('종결 조건을 승인했습니다', 'Approved the completion criteria')
      : t('승인했습니다', 'Approved')) : verdict === 'send-back' ? (tk.state === 'paused' ? t('다시 시작했습니다', 'Restarted') : t('의견을 보냈습니다', 'Comment sent')) : verdict === 'pause' ? t('멈춤으로 두었습니다', 'Set to blocked') : t('폐기했습니다', 'Dropped'), wake)
  } catch (e) {
    onSaved(e instanceof ConflictError ? t('에이전트가 파일을 고쳤습니다. 새 내용을 보고 다시 판단하세요', 'The agent edited the file. Read the new content and decide again') : (e as Error).message)
  }
  await reload()
}

/**
 * 판단 버튼: 의견 보내기 · 승인 (12/1 「카드 통일」: 판단 카드의 행동 쌍은 어디서나 이 차례 · 이 이름, 그 전 「승인 · 반려」).
 * 의견 보내기는 고칠 것 한 줄을 받는다(값은 send-back 그대로). data-ui는 예전 이름 그대로
 */
export function JudgeButtons({ onApprove, onSendBack, approveTip = t('승인', 'Approve') }: { onApprove(): void; onSendBack(): void; approveTip?: string }) {
  return <>
    <IconButton data-ui="수정 요청" data-tip={t('의견 보내기', 'Send comment')} aria-label={t('의견 보내기', 'Send comment')} onClick={onSendBack}>{Icon.comment}</IconButton>
    <IconButton data-ui="승인" data-tip={approveTip} aria-label={approveTip} onClick={onApprove}>{Icon.approve}</IconButton>
  </>
}

/** ⋯ 메뉴: 멈춤으로 두기 · 폐기 (상태 바꾸기) */
export function TaskMoreMenu({ items }: { items: { label: string; dot?: 'blocked' | 'stopped'; onClick(): void }[] }) {
  return <span className="tk-more"><MoreMenu items={items.map((it) => ({ label: it.label, lead: it.dot && <span className={`g ${it.dot}`} aria-hidden />, onClick: it.onClick }))} /></span>
}

/**
 * 폐기는 지시를 끝내고 되돌리는 단추가 없어 한 번 더 묻는다 (명세 59). 지시 카드 · 판단 카드 · 보고서가 함께 쓴다
 */
export function confirmDiscard(title: string): Promise<boolean> {
  return askConfirm({ title: t('이 지시를 폐기할까요?', 'Drop this instruction?'),
    hint: t(`「${title}」이 폐기로 끝납니다. 작업 파일과 판단 기록은 남습니다.`, `"${title}" ends as dropped. The task file and its decision history stay.`), ok: t('폐기', 'Drop') })
}

/**
 * 수정할 것 한 줄. resume이면 멈춘 지시를 다시 시작하며 무엇부터 할지 받는다 (명세 59: 값은 그대로 send-back, 상태는 working)
 */
export function SendBackRow({ onSend, onCancel, resume = false }: { onSend(note: string): void; onCancel(): void; resume?: boolean }) {
  const [note, setNote] = useState('')
  return (
    <form className="tk-return" data-ui={resume ? '다시 시작 입력란' : '수정 요청 입력란'} onSubmit={(e) => { e.preventDefault(); if (note.trim()) onSend(note.trim()) }}>
      <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') onCancel() }}
        placeholder={resume ? t('무엇부터 다시 할지 한 줄', 'What to do first, in one line') : t('무엇을 고칠지 한 줄 (그만둘 일이면 "하지 마")', 'What to change, in one line ("don\'t do it" to stop the task)')}
        aria-label={resume ? t('다시 시작할 때 할 일', 'What to do on restart') : t('수정할 내용', 'What to revise')} />
      <Button type="submit" disabled={!note.trim()}>{resume ? t('다시 시작', 'Restart') : t('보내기', 'Send')}</Button>
      <IconButton type="button" data-tip={t('닫기', 'Close')} aria-label={t('닫기', 'Close')} onClick={onCancel}>{Icon.x}</IconButton>
    </form>
  )
}

/** 번호 목록. 하나뿐이면 번호 없이 */
function Items({ list, empty }: { list: ReactNode[]; empty?: string }) {
  if (!list.length) return <p className="tk-none">{empty ?? t('없음', 'None')}</p>
  return <ol className={list.length === 1 ? 'one' : undefined}>{list.map((x, i) => <li key={i}>{x}</li>)}</ol>
}

/**
 * 판단할 일의 접힌 카드: 여섯 영역에 뜻 하나씩 (11/23 사용자 시안 judge-list-triage). 좌상 제목 · 우상 기다린 날수,
 * 가운데 결론과 오른쪽 끝 종결 조건 검사 · 남은 문제 수, 묻는 것(있을 때만), 좌하 주제 · 우하 할 일.
 * 에이전트 · 시작 시각 · 작업 시간은 기다린 날수의 툴팁에
 */
function JudgeFaceRow({ task: tk, open, onToggle }: { task: Task; open: boolean; onToggle(): void }) {
  const f = judgeFace(tk)
  return (
    <button className="tk-six" aria-expanded={open} onClick={onToggle} data-ui="판단 카드 머리">
      <span className="tk-title">{tk.title}</span>
      <span className="tk-wait" title={f.waitTip}>{f.wait}{f.first && <> · <span className="hot">{t('먼저', 'First')}</span></>}</span>
      <span className="tk-mid">
        <span className="tk-concl1">{f.middle || <span className="tk-none">{t('결론 없음', 'No conclusion')}</span>}</span>
        {f.check && <span className={`tk-m ${f.check.tone}`}>{f.check.text}</span>}
        {f.issues > 0 && <span className="tk-m">{t(`남은 문제 ${f.issues}`, `Open issues ${f.issues}`)}</span>}
      </span>
      {f.ask && <span className={`tk-q${f.ask.prop ? ' prop' : ''}`}>{f.ask.text}{f.ask.more > 0 && <span className="tk-m"> {t(`외 ${f.ask.more}`, `+${f.ask.more}`)}</span>}</span>}
      <span className="tk-topic">{f.topic && <Tag label line>{f.topic}</Tag>}</span>
      <span className={`tk-act ${f.act.kind}`}>{f.act.label}</span>
    </button>
  )
}

/**
 * 맡긴 일 결과 줄 (시안 v31, 10/27까지 이름 "판단 카드". data-ui는 그대로): 판단할 일의 접힌 줄은 여섯 영역 카드(JudgeFaceRow),
 * 그 밖의 일(폰의 맡긴 일 목록)은 상태 점 · 제목 · 에이전트 · 시작 시각 · 작업 시간(끝 시각은 툴팁).
 * 펼치면 결론 · 작업 내용, 그 아래 왼쪽 사용자 확인 요청 | 오른쪽 남은 문제. 판단에 쓴 시간은 펼친 때부터 잰다(보이지 않음).
 */
export function TaskCard({ rid, task: tk, open, onToggle, onSaved, reload, onEditProposal }: {
  rid: string; task: Task; open: boolean; onToggle(): void; onSaved: Saved; reload(): unknown; onEditProposal(t: Task): void
}) {
  const opened = useRef<number | null>(null)
  useEffect(() => { opened.current = open ? Date.now() : null }, [open])
  const seconds = () => (opened.current === null ? undefined : (Date.now() - opened.current) / 1000)
  const [sendBack, setSendBack] = useState(false)
  const judge = (verdict: Verdict, note?: string) => sendJudgment(rid, tk, verdict, { note, seconds: seconds() }, onSaved, reload)
  const timing = taskTiming(tk)
  const proposed = tk.state === 'proposed'
  // 읽기 전용 작업 (명세 105): 제목과 태그, 펼치면 주의 글과 오류 위치만. 쓰기 단추는 없다
  if (tk.readOnly) return (
    <article className={`tk${open ? ' open' : ''}`} data-ui="판단 카드" data-ui-item={tk.id}>
      <button className="tk-row" aria-expanded={open} onClick={onToggle}>
        <span className="tk-title">{tk.title}</span>
        <span className="tk-meta"><Tag caution data-ui="지시 상태" title={tk.file}>{readOnlyLabel()}</Tag></span>
        <span className="tk-chev" aria-hidden />
      </button>
      {open && <div className="tk-open"><TaskReadOnlyNote task={tk} /></div>}
    </article>
  )
  return (
    <article className={`tk${open ? ' open' : ''}`} data-ui="판단 카드" data-ui-item={tk.id}>
      {needsJudgment(tk) ? <JudgeFaceRow task={tk} open={open} onToggle={onToggle} /> : <button className="tk-row" aria-expanded={open} onClick={onToggle}>
        <StatusDot s={TASK_DOT[tk.state]} name={TASK_STATE_LABEL[tk.state]} />
        <span className="tk-title">{tk.title}</span>
        <span className="tk-meta"><span><AgentTag by={tk.agent} /></span><span title={timing.tip}>{timing.text}</span></span>
        <span className="tk-chev" aria-hidden />
      </button>}
      {open && <div className="tk-open">
        <dl className="tk-kv">
          <dt>{t('결론', 'Conclusion')}</dt><dd className="tk-concl">{cardConclusion(tk) || <span className="tk-none">{t('아직 없음', 'None yet')}</span>}</dd>
          <dt>{t('작업 내용', 'Task')}</dt><dd>{tk.task}</dd>
          {tk.checkpoint && (tk.state === 'working' || tk.state === 'paused') && <><dt>{t('지금', 'Now')}</dt><dd>{tk.checkpoint}{tk.checkpointAt && <span className="tk-none"> · {tk.checkpointAt.slice(5)}</span>}</dd></>}
        </dl>
        <div className="tk-2col">
          <div><div className="tk-h turn">{t('사용자 확인 요청', 'Asks for you')}</div><Items list={cardAsks(tk).map((a) => a.q)} /></div>
          <div><div className="tk-h">{t('남은 문제', 'Open issues')}</div><Items list={tk.issues.map((x) => x.text)} /></div>
        </div>
        <div className="tk-actions">
          {proposed
            ? <Button data-ui="고쳐서 승인" onClick={() => onEditProposal(tk)}>{Icon.pencil}{t('고쳐서 승인', 'Edit and approve')}</Button>
            : <Button data-ui="보고서 열기" onClick={() => go({ page: 'task', rid, task: tk.id })}>{t('보고서 열기', 'Open report')}</Button>}
          <span className="sp" />
          <JudgeButtons approveTip={proposed ? t('승인: 이 종결 조건으로 시작', 'Approve: start with these completion criteria') : t('승인', 'Approve')} onApprove={() => void judge('approve')} onSendBack={() => setSendBack(true)} />
          <TaskMoreMenu items={[{ label: t('멈춤으로 두기', 'Set to blocked'), dot: 'blocked', onClick: () => void judge('pause') }, { label: t('폐기', 'Drop'), dot: 'stopped', onClick: () => void confirmDiscard(tk.title).then((y) => { if (y) void judge('discard') }) }]} />
        </div>
        {sendBack && <SendBackRow onCancel={() => setSendBack(false)} onSend={(note) => { setSendBack(false); void judge('send-back', note) }} />}
      </div>}
    </article>
  )
}

/** 읽기 전용 작업의 상태 태그 글 (명세 105) */
export const readOnlyLabel = () => t('읽기 전용', 'Read-only')

/**
 * 읽기 전용 작업의 주의 글과 오류 위치 (명세 105): 모르는 형식이거나 머리말에 오류가 있는 작업 파일.
 * 앱은 그 파일의 내용을 풀지 않고 쓰지도 않으므로, 카드 · 보고서는 쓰기 단추 대신 이 띠만 보인다
 */
export function TaskReadOnlyNote({ task: tk }: { task: Task }) {
  if (!tk.readOnly) return null
  return <Banner data-ui="읽기 전용 작업">
    <div><strong>{tk.readOnly.reason === 'format' ? t('이 앱이 모르는 형식의 작업 파일입니다.', 'This task file has a format this app does not know.') : t('작업 파일의 머리말에 오류가 있습니다.', 'This task file has errors in its front matter.')}</strong>
      {/* 모르는 형식은 오류 줄이 같은 말을 하므로 덧붙이지 않는다 */}
      {tk.readOnly.reason === 'invalid' && <> {t('앱은 이 파일을 읽기만 하고 쓰지 않습니다. 오류를 고치면 다시 읽고 씁니다.', 'The app only reads this file and never writes it. Fix the errors and it reads and writes it again.')}</>}
      {tk.readOnly.errors.map((d, i) => <div key={`${d.line}:${i}`}><code>{d.file}:{d.line}{d.column ? `:${d.column}` : ''}</code> · {d.message}</div>)}
    </div>
  </Banner>
}

/** 작업 파일 오류 띠: 읽지 못한 맡긴 일 파일의 경로 · 줄 · 이유. 맡긴 일 · 기록이 하나도 없어도 보여 빈 목록으로 오해하지 않게 한다 */
export function TaskDiagnostics({ diagnostics }: { diagnostics: readonly TaskDiagnostic[] }) {
  if (!diagnostics.length) return null
  return <Banner danger data-ui="작업 파일 오류">
    <div><strong>{t('작업 파일 오류', 'Task file errors')} {diagnostics.length}</strong>
      {diagnostics.map((d, i) => <div key={`${d.file}:${d.line}:${i}`}><code>{d.file}:{d.line}{d.column ? `:${d.column}` : ''}</code> · {d.message}</div>)}
    </div>
  </Banner>
}

/** 하루 칸에 보일 항목 수. 나머지는 "외 N개" (홈 달력과 같은 규칙) */
const SHOWN = 3
// 맡김 · 판단한 결과는 글("맡김 · …", "결과 · …")이 이미 말하므로 기호를 두지 않는다 (10/15 15:04 피드백)
function Mark({ m }: { m: WeekMark }) {
  return m === 'result' ? <span className="g blocked" aria-hidden /> : m === 'given' || m === 'returned' ? <i aria-hidden /> : <MarkIcon k={m} />
}

/**
 * 브리핑 한 줄과 이 프로젝트의 한 주 달력 (시안: 맡김 · 결과 도착(사용자 차례) · 끝낸 할 일 · 메모 · 마감).
 * 날짜를 누르면 그날 항목을 아래에 모두 펼친다.
 */
export function TaskWeek({ rid, tasks, entries, todos, now = new Date() }: { rid: string; tasks: Task[]; entries: JournalEntry[]; todos: OpenTodo[]; now?: Date }) {
  const [start, setStart] = useState(() => weekStartOf(now))
  const [picked, setPicked] = useState<string | null>(null)
  const today = isoDay(now)
  const days = Array.from({ length: 7 }, (_, i) => isoDay(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)))
  const shift = (n: number) => { setPicked(null); setStart(new Date(start.getFullYear(), start.getMonth(), start.getDate() + n * 7)) }
  const byDay = weekItems(tasks, entries, todos)
  const itemsOn = (iso: string) => (byDay.get(iso) ?? []).filter((x) => (x.mark === 'due' ? iso >= today : iso <= today))
  const thisWeek = Array.from({ length: 7 }, (_, i) => isoDay(new Date(weekStartOf(now).getFullYear(), weekStartOf(now).getMonth(), weekStartOf(now).getDate() + i)))
  const c = briefCounts(tasks, thisWeek.filter((d) => d >= today), byDay)
  const lastDays = c.lastResult === null ? null : Math.max(0, Math.floor((now.getTime() - c.lastResult) / 86_400_000))
  const openItem = (x: WeekItem) => { if (x.task) go({ page: 'task', rid, task: x.task }) }
  return (
    <section className="tk-week" data-ui="작업 달력">
      <div className="tk-brief" data-ui="브리핑">
        <span className={c.judge ? 'turn' : ''}><b>{t(`판단 ${c.judge}`, `${c.judge} to decide`)}</b>{t(' 기다림', '')}</span>
        <span>{t(`지시 ${c.working} 진행 중`, `${c.working} ${c.working === 1 ? 'instruction' : 'instructions'} in progress`)}</span>
        <span>{t(`이번 주 마감 ${c.due}`, `${c.due} due this week`)}</span>
        {lastDays !== null && <span className="muted">{t('마지막 결과', 'Last result')} {lastDays === 0 ? t('오늘', 'today') : t(`${lastDays}일 전`, `${lastDays} d ago`)}</span>}
        <span className="sp" />
        <IconButton sm aria-label={t('지난주', 'Last week')} data-tip={t('지난주', 'Last week')} onClick={() => shift(-1)}>‹</IconButton>
        <TextButton onClick={() => { setPicked(null); setStart(weekStartOf(now)) }}>{t('이번 주', 'This week')}</TextButton>
        <IconButton sm aria-label={t('다음 주', 'Next week')} data-tip={t('다음 주', 'Next week')} onClick={() => shift(1)}>›</IconButton>
      </div>
      <div className="tk-wk" data-ui="주 칸">
        {days.map((iso, i) => {
          const items = itemsOn(iso)
          return (
            <button key={iso} className={`tk-wd${iso === today ? ' is-today' : ''}${iso > today ? ' future' : ''}${picked === iso ? ' on' : ''}`} data-ui="하루" aria-pressed={picked === iso}
              onClick={() => setPicked(picked === iso ? null : iso)} title={items.map((x) => `${x.time} ${x.text}`).join('\n') || undefined}>
              <span className="tk-wh" aria-label={`${WEEK_DAYS[i]} ${monthDay(iso)}${iso === today ? t(' 오늘', ' today') : ''}`}><span className="tk-wn" aria-hidden>{WEEK_DAYS[i]}</span><b aria-hidden>{i === 0 || iso.endsWith('-01') ? monthDay(iso) : Number(iso.slice(8))}</b></span>
              {items.slice(0, SHOWN).map((x) => <span key={x.key} className={`tk-ev m-${x.mark}`}><Mark m={x.mark} />{x.text}</span>)}
              {items.length > SHOWN && <span className="tk-ev-more">{t(`외 ${items.length - SHOWN}개`, `+${items.length - SHOWN} more`)}</span>}
            </button>
          )
        })}
      </div>
      {picked && <div className="tk-day" data-ui="하루 자세히">
        <div className="tk-day-h">{monthDay(picked)} ({WEEK_DAYS[new Date(`${picked}T00:00`).getDay()]}) <IconButton data-tip={t('닫기', 'Close')} aria-label={t('닫기', 'Close')} onClick={() => setPicked(null)}>{Icon.x}</IconButton></div>
        {itemsOn(picked).map((x) => (
          <div key={x.key} className={`tk-day-i m-${x.mark}`}>
            <span className="tm">{x.time}</span><Mark m={x.mark} /><span className="tx">{x.text}</span>
            {x.task ? <TextButton sm onClick={() => openItem(x)}>{t('보고서', 'Report')}</TextButton> : <span />}
          </div>
        ))}
        {!itemsOn(picked).length && <p className="muted tk-none">{t('이날은 기록이 없습니다.', 'No records on this day.')}</p>}
      </div>}
      <div className="tk-legend"><span className="g blocked" aria-hidden /> {t('결과 도착(판단 대기)', 'Result in (awaiting decision)')} · <MarkIcon k="done" /> {t('끝낸 할 일', 'Done to-do')} · <MarkIcon k="memo" /> {t('메모', 'Memo')} · <MarkIcon k="status" /> {t('상태 바꿈', 'Status changed')} · <MarkIcon k="due" /> {t('마감 · 날짜를 누르면 그날을 자세히 봅니다', 'Due · Click a date to see that day')}</div>
    </section>
  )
}

export type TaskDraft = Partial<NewTask> & { mode?: 'new' | 'proposal' | 'next'; from?: Task; nextIndex?: number }

/**
 * 맡기기 창: 제목 · 주제 · 맡을 에이전트 · 작업 내용 · 종결 조건(직접 적기 / 에이전트가 먼저 제안) · 참고 자료 · 하지 말 것.
 * 다음 지시를 고쳐 맡길 때와 종결 조건 제안을 고쳐 승인할 때도 같은 창을 쓴다.
 */
/** 새로 맡기는 창을 Esc · 바깥 누르기로 닫아도 적던 것이 남게: 프로젝트마다 하나, 맡기면 지운다 (화면을 새로 열면 없어진다) */
const keptTasks = draftMap<TaskDraft & { endMode?: 'self' | 'agent' }>()

export function TaskDialog({ rid, topics, draft: given, onClose, onSaved, reload }: {
  rid: string; topics: Topic[]; draft: TaskDraft; onClose(): void; onSaved: Saved; reload(): unknown
}) {
  // 빈 창으로 연 때만 되살린다 (다음 지시 · 종결 조건 고치기는 그 내용으로 연다)
  const blank = Object.keys(given).every((k) => k === 'mode') && (given.mode ?? 'new') === 'new'
  const kept = blank ? keptTasks.get(rid) : undefined
  const draft = kept ?? given
  const mode = draft.mode ?? 'new'
  const [title, setTitle] = useState(draft.title ?? '')
  const [topic, setTopic] = useState(draft.topic ?? '')
  const [agent, setAgent] = useState(draft.agent ?? 'claude-code')
  const [task, setTask] = useState(draft.task ?? '')
  const [endMode, setEndMode] = useState<'self' | 'agent'>(kept?.endMode ?? (draft.endCondition || mode !== 'new' ? 'self' : 'agent'))
  const [end, setEnd] = useState(draft.endCondition ?? '')
  const [refs, setRefs] = useState((draft.references ?? []).join('\n'))
  const [avoid, setAvoid] = useState(draft.avoid ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!blank) return
    if ([title, task, end, refs, avoid].some((x) => x.trim())) keptTasks.set(rid, { title, topic, agent, task, endCondition: end, endMode, references: refs.split('\n'), avoid })
    else keptTasks.delete(rid)
  }, [blank, rid, title, topic, agent, task, end, endMode, refs, avoid])
  const proposal = mode === 'proposal'
  const ready = proposal ? !!end.trim() : !!title.trim() && !!task.trim() && (endMode === 'agent' || !!end.trim())
  const submit = async () => {
    if (!ready || busy) return
    setBusy(true); setError(null)
    const input: NewTask = {
      title: title.trim(), task: task.trim(), agent, ...(topic ? { topic } : {}), ...(avoid.trim() ? { avoid: avoid.trim() } : {}),
      ...(endMode === 'self' && end.trim() ? { endCondition: end.trim() } : {}),
      references: refs.split('\n').map((x) => x.trim()).filter(Boolean),
    }
    try {
      if (proposal && draft.from) {
        await tasksApi(rid).judge(draft.from.id, { verdict: 'approve', endCondition: end.trim(), baseHash: draft.from.hash })
        onSaved(t('고친 종결 조건으로 승인했습니다', 'Approved with the edited completion criteria'), agentAction(draft.from.file, onSaved))
      } else if (mode === 'next' && draft.from && draft.nextIndex) {
        const { started } = await tasksApi(rid).next(draft.from.id, { i: draft.nextIndex, action: 'start', edit: input, baseHash: draft.from.hash })
        onSaved(t('고쳐서 맡겼습니다', 'Edited and delegated'), started && agentAction(started.file, onSaved))
      } else {
        const made = await tasksApi(rid).create(input)
        if (blank) keptTasks.delete(rid)
        onSaved(t('맡겼습니다', 'Delegated'), agentAction(made.file, onSaved))
      }
      await reload()
      onClose()
    } catch (e) {
      setError(e instanceof ConflictError ? t('에이전트가 파일을 고쳤습니다. 닫고 새 내용을 본 뒤 다시 하세요', 'The agent edited the file. Close, read the new content, and try again') : (e as Error).message)
      setBusy(false)
    }
  }
  const head = proposal ? t('종결 조건 고쳐서 승인', 'Edit and approve completion criteria') : mode === 'next' ? t('다음 지시 고쳐서 맡기기', 'Edit and delegate next instruction') : t('맡기기', 'Delegate')
  return (
    <Dialog title={head} ui="맡기기" wide onClose={onClose} footer={<>
      <span className="muted tk-path">{proposal ? draft.from?.file : t('workbench/tasks/에 작업 파일 하나가 생깁니다', 'Creates one task file in workbench/tasks/')}</span>
      <span className="sp" />
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={!ready || busy} onClick={() => void submit()} title="⌘↵">{proposal ? t('승인', 'Approve') : t('맡기기', 'Delegate')}</Button>
    </>}>
      <SendBox className="tk-form" onSend={() => void submit()}>
        {error && <Banner danger>{error}</Banner>}
        {proposal ? <>
          <p className="muted tk-form-note">{draft.from?.title} · {t('에이전트가 제안한 종결 조건을 고칩니다. 승인하면 이 조건으로 시작합니다.', 'Edit the completion criteria the agent proposed. Approving starts the task with these criteria.')}</p>
          <label className="field"><span>{t('종결 조건', 'Completion criteria')}</span><ListArea autoFocus rows={4} value={end} onText={setEnd} /></label>
        </> : <>
          <label className="field"><span>{t('제목', 'Title')} <em>{t('보고서 제목과 파일 이름이 됩니다', 'Becomes the report title and file name')}</em></span><input autoFocus value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></label>
          <div className="tk-form-2">
            <label className="field"><span>{t('주제', 'Topic')} <em>{t('선택', 'Optional')}</em></span>
              <Select value={topic} onChange={(e) => setTopic(e.target.value)}><option value="">{t('없음', 'None')}</option>{topics.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</Select></label>
            <div className="field"><span>{t('맡을 에이전트', 'Agent')}</span>
              <Segmented small role="radiogroup" aria-label={t('맡을 에이전트', 'Agent')}>
                {(['claude-code', 'codex'] as const).map((a) => <button key={a} type="button" role="radio" aria-checked={agent === a} className={agent === a ? 'on' : ''} onClick={() => setAgent(a)}>{agentName(a)}</button>)}
              </Segmented></div>
          </div>
          <label className="field"><span>{t('작업 내용', 'Task')}</span><ListArea rows={3} value={task} onText={setTask} /></label>
          <div className="field"><span>{t('종결 조건', 'Completion criteria')} <em>{t('무엇과 대조해 어떤 기준이면 끝인지', 'What to compare against and when it counts as done')}</em></span>
            <div className="tk-radio" role="radiogroup" aria-label={t('종결 조건', 'Completion criteria')}>
              <label><input type="radio" name="tk-end" checked={endMode === 'agent'} onChange={() => setEndMode('agent')} /> {t('에이전트가 먼저 제안하고, 내가 승인한 뒤 시작', 'Agent proposes first; start after I approve')}</label>
              <label><input type="radio" name="tk-end" checked={endMode === 'self'} onChange={() => setEndMode('self')} /> {t('직접 적기', 'Write them myself')}</label>
            </div>
            {endMode === 'self' && <ListArea rows={2} value={end} aria-label={t('종결 조건', 'Completion criteria')} placeholder={t('예: legacy 결과와 모든 k에서 1e-8 이내로 같다', 'Example: matches the legacy result within 1e-8 at every k')} onText={setEnd} />}
          </div>
          <label className="field"><span>{t('참고 자료', 'References')} <em>{t('선택 · 에이전트가 먼저 읽을 노트 · 논문 · 폴더, 한 줄에 하나', 'Optional · notes, papers, or folders the agent reads first, one per line')}</em></span><textarea rows={2} value={refs} onChange={(e) => setRefs(e.target.value)} /></label>
          <label className="field"><span>{t('하지 말 것', "Don't")} <em>{t('선택', 'Optional')}</em></span><input value={avoid} placeholder={t('예: 공개 함수 이름은 바꾸지 않는다', 'Example: do not rename public functions')} onChange={(e) => setAvoid(e.target.value)} /></label>
        </>}
      </SendBox>
    </Dialog>
  )
}
