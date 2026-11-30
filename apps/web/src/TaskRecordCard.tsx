import { useRef, useState, type ReactNode } from 'react'
import type { Task, Verdict } from './api'
import type { FlashAction } from './flash'
import { Icon } from './icons'
import { t } from './i18n'
import { kindLabel } from './recordLabels'
import { MoreMenu } from './MoreMenu'
import { go } from './router'
import { monthDay } from './format'
import { agentName, endCheckOf, judgeFace, needsJudgment, openAsks, startedNext, TASK_STATE_LABEL, taskNow, taskTiming } from './taskView'
import { SendBackRow, sendJudgment } from './WorkTasks'

type Saved = (message: string, action?: FlashAction) => void

/** 카드의 차례: 결정 필요(주황 점) · 확인만(옅은 점) · 아님 */
export type TaskTurn = 'decide' | 'confirm' | null

/** 한 줄 값: 여러 줄이면 첫 줄만, 전체는 툴팁 */
const firstLine = (s: string) => s.split('\n').find((x) => x.trim())?.trim() ?? ''

/**
 * 지시 카드 (11/30 사용자 결정 「안 A」: 프로젝트의 것을 기록과 흐름 둘로, 맡긴 일은 기록 종류 「지시」로 합침).
 * 종결 조건이 있는 지시(작업 파일 workbench/tasks/*.md, 형식은 그대로)를 기록 카드와 같은 모양으로 보인다:
 * 왼쪽 위 차례 점 · 종류 · 상태 태그(무채색), 가운데 제목과 있는 것만 종결 조건 · 검증 · 결과 · 다음, 아래 오른쪽 반려 · 승인.
 * 판단은 판단 카드와 같은 sendJudgment(POST …/tasks/:id/judge)로 보낸다. 카드를 누르면 보고서 탭
 */
export function TaskRecordCard({ rid, task: tk, turn, titleOf, onSaved, reload, onEditProposal }: {
  rid: string; task: Task; turn: TaskTurn
  /** 다음 일의 제목 (id → 제목) */
  titleOf(id: string): string | undefined
  onSaved: Saved; reload(): unknown; onEditProposal(t: Task): void
}) {
  const [sendBack, setSendBack] = useState(false)
  // 판단에 걸린 시간: 카드가 보인 때부터 (예전 판단 카드는 펼친 때부터 seconds를 보내 일지에 분으로 남겼다, 11/30 검토)
  const shown = useRef(Date.now())
  const judge = (verdict: Verdict, note?: string) => sendJudgment(rid, tk, verdict, { ...(note !== undefined && { note }), seconds: (Date.now() - shown.current) / 1000 }, onSaved, reload)
  const report = () => go({ page: 'task', rid, task: tk.id })
  const proposed = tk.state === 'proposed'
  const deciding = needsJudgment(tk)
  const closed = tk.state === 'done' || tk.state === 'stopped'
  const rows: { key: string; label: string; ui?: string; value: ReactNode }[] = []
  const now = taskNow(tk)
  if (now) rows.push({ key: 'now', label: t('지금', 'Now'), value: now })
  const end = proposed ? tk.proposal?.endCondition ?? [] : tk.endCondition ? [tk.endCondition] : []
  if (end.length) rows.push({ key: 'end', label: proposed ? t('종결 조건 제안', 'Proposed criteria') : t('종결 조건', 'Completion criteria'),
    value: end.length === 1 ? end[0] : <ol className="task-card-list">{end.map((c, i) => <li key={i}>{c}</li>)}</ol> })
  if (proposed && tk.proposal?.reason) rows.push({ key: 'why', label: t('까닭', 'Reason'), value: tk.proposal.reason })
  const check = endCheckOf(tk)
  const checks = [
    tk.check.machine && { who: t('기계', 'Machine'), text: tk.check.machine },
    tk.check.human && { who: t('사람', 'Human'), text: tk.check.human },
  ].filter((x): x is { who: string; text: string } => !!x)
  if (!proposed && (check || checks.length)) rows.push({ key: 'check', label: t('검증', 'Verification'), ui: '지시 검증', value: <span className="task-card-inline">
    {check && <span className={`task-card-check ${check.tone}`}>{check.text}</span>}
    {checks.map((c) => <span key={c.who} title={c.text}>{c.who} {firstLine(c.text)}</span>)}
  </span> })
  const hasResult = !proposed && (tk.resultAt || tk.conclusion)
  if (hasResult) rows.push({ key: 'result', label: t('결과', 'Result'), value: <span className="task-card-inline">
    {tk.conclusion && <span className="task-card-concl" title={tk.conclusion}>{firstLine(tk.conclusion)}</span>}
    {tk.outputs.length > 0 && <span title={tk.outputs.join('\n')}>{t(`산출물 ${tk.outputs.length}`, `${tk.outputs.length} ${tk.outputs.length === 1 ? 'output' : 'outputs'}`)}</span>}
    <button className="a" data-ui="보고서 열기" onClick={report}>{t('보고서', 'Report')} ›</button>
  </span> })
  const asks = proposed ? [] : openAsks(tk)
  if (deciding && asks.length) rows.push({ key: 'ask', label: t('확인 요청', 'Asks'), value: <span className="task-card-inline">
    <span className="task-card-concl" title={asks.map((a) => a.q).join('\n')}>{firstLine(asks[0]!.q)}{asks.length > 1 && t(` 외 ${asks.length - 1}`, ` +${asks.length - 1}`)}</span>
    <button className="a" onClick={report}>{t('보고서에서 답하기', 'Answer in the report')} ›</button>
  </span> })
  const next = startedNext(tk)
  if (next.length) rows.push({ key: 'next', label: t('다음', 'Next'), value: <span className="task-card-inline">
    {next.map((id) => <button key={id} className="a" data-ui="다음 지시로 가기" onClick={() => go({ page: 'task', rid, task: id })}>{titleOf(id) ?? id} ›</button>)}
  </span> })
  // 아래 왼쪽: 맡은 에이전트 · 시각 (판단할 일은 기다린 날수와 「먼저」, 끝난 일은 결과 날짜)
  const timing = taskTiming(tk)
  const face = deciding ? judgeFace(tk) : null
  const when = face ? face.wait : closed ? monthDay((tk.resultAt ?? tk.created).slice(0, 10)) : timing.text
  return (
    <article className={`record-row record-row-work task-card${turn === 'decide' ? ' turn' : ''}${closed ? ' done' : ''}`} data-ui="지시 카드" data-ui-item={tk.id}
      onClick={(e) => { if (e.target instanceof Element && !e.target.closest('button, a, input, textarea, summary, form')) report() }}>
      <div className="record-row-head">
        {turn && <span className="record-turn" data-tip={turn === 'confirm' ? t('확인만: 승인 한 번이면 끝납니다', 'Confirm only: one approval finishes it') : t('내 차례', 'Your turn')}>
          <span className={`turn-dot${turn === 'confirm' ? ' pale' : ''}`} role="img" aria-label={turn === 'confirm' ? t('확인만', 'Confirm only') : t('내 차례', 'Your turn')} /></span>}
        <span className="record-marker" aria-hidden>{Icon.send}</span>
        <span className="record-kind">{kindLabel('지시')}</span>
        <span className="tag task-card-state" data-ui="지시 상태" title={tk.file}>{TASK_STATE_LABEL[tk.state]}</span>
        {deciding && <div className="record-actions hover-actions" data-ui="고치기·지우기">
          <MoreMenu small items={[
            { label: t('멈춤으로 두기', 'Set to blocked'), ui: '지시 멈춤', onClick: () => void judge('pause') },
            { label: t('폐기', 'Drop'), ui: '지시 폐기', onClick: () => void judge('discard') },
          ]} />
        </div>}
      </div>
      <div className="record-content">
        <div className="record-body task-card-title">{tk.title}</div>
        {rows.length > 0 && <dl className="task-card-kv">
          {rows.map((r) => <div key={r.key} className="task-card-row" data-ui={r.ui}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}
        </dl>}
        <div className="record-meta">
          <span className="record-meta-left">
            <span className="record-by">{agentName(tk.agent)}</span>
            <span className="record-when" title={face?.waitTip ?? timing.tip}>{when}</span>
            {face?.first && <span className="task-card-first">{t('먼저', 'First')}</span>}
            {tk.topic && <span>{tk.topic}</span>}
            {!hasResult && !(deciding && asks.length) && <button className="a" data-ui="보고서 열기" onClick={report}>{t('보고서', 'Report')} ›</button>}
          </span>
          {deciding && <span className="record-meta-right">
            {proposed && <button className="btn sm" data-ui="고쳐서 승인" onClick={() => onEditProposal(tk)}>{Icon.pencil}<span>{t('고쳐서 승인', 'Edit and approve')}</span></button>}
            <button className="btn sm" data-ui="수정 요청" onClick={() => setSendBack(true)}>{Icon.sendBack}<span>{t('반려', 'Revise')}</span></button>
            <button className="btn sm" data-ui="승인" title={proposed ? t('승인: 이 종결 조건으로 시작', 'Approve: start with these completion criteria') : undefined} onClick={() => void judge('approve')}>{Icon.approve}<span>{t('승인', 'Approve')}</span></button>
          </span>}
        </div>
        {sendBack && <SendBackRow onCancel={() => setSendBack(false)} onSend={(note) => { setSendBack(false); void judge('send-back', note) }} />}
      </div>
    </article>
  )
}

/** 끝난 지시의 한 줄 카드 (접힌 완료 안, 다른 기록의 한 줄 카드와 같은 모양): 누르면 그 줄만 지시 카드로 펼친다 */
export function TaskDoneLine({ task: tk, children }: { task: Task; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  if (open) return <>{children}</>
  return <button type="button" className="record-line" data-ui="한 줄 맡긴 일" data-ui-item={tk.id} data-tip={`${TASK_STATE_LABEL[tk.state]} · ${t('펼치기', 'Expand')}`} onClick={() => setOpen(true)}>
    <span className="record-marker" aria-hidden>{Icon.send}</span>
    <span className="record-line-text">{tk.title}</span>
    <span className="record-line-when">{monthDay((tk.resultAt ?? tk.created).slice(0, 10))}</span>
  </button>
}
