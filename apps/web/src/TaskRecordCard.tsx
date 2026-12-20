import { useRef, useState, type ReactNode } from 'react'
import type { Task, Verdict } from './api'
import type { FlashAction } from './flash'
import { Icon } from './icons'
import { t } from './i18n'
import { kindLabel } from './recordLabels'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { Card, CardActions, CardAct, cardClass, CardLabel, CardTurn } from './parts/Card'
import { AgentTag } from './parts/NameTag'
import { go } from './router'
import { monthDay } from './format'
import { endCheckOf, judgeFace, needsJudgment, openAsks, startedNext, TASK_STATE_LABEL, taskNow, taskTiming } from './taskView'
import { confirmDiscard, copyAgentPrompt, readOnlyLabel, SendBackRow, sendJudgment, TaskReadOnlyNote } from './WorkTasks'
import { Tag } from './parts/Tag'
import { TextButton } from './parts/Button'

type Saved = (message: string, action?: FlashAction) => void

/** 카드의 차례: 결정 필요(주황 점) · 확인만(옅은 점) · 아님 */
export type TaskTurn = 'decide' | 'confirm' | null

/** 한 줄 값: 여러 줄이면 첫 줄만, 전체는 툴팁 */
const firstLine = (s: string) => s.split('\n').find((x) => x.trim())?.trim() ?? ''

/**
 * 지시 카드 (11/30 사용자 결정 「안 A」: 프로젝트의 것을 기록과 흐름 둘로, 맡긴 일은 기록 종류 「지시」로 합침).
 * 종결 조건이 있는 지시(작업 파일 workbench/tasks/*.md, 형식은 그대로)를 기록 카드와 같은 틀(Card.tsx, 12/1 「카드 통일」)로 보인다:
 * 상단줄 왼쪽 차례 점 · 종류 · 상태 태그(무채색), 오른쪽 의견 보내기 · 승인 · ⋯(고쳐서 승인 · 멈춤 · 폐기), 본문줄 제목과 있는 것만 종결 조건 · 검증 · 결과 · 다음,
 * 하단줄 맡은 에이전트(로고 + 이름) · 기다린 시간 · 주제 · 보고서 ›.
 * 판단은 판단 카드와 같은 sendJudgment(POST …/tasks/:id/judge)로 보낸다. 카드를 누르면 보고서 탭
 */
export function TaskRecordCard({ rid, task: tk, turn, titleOf, topicOf, onSaved, reload, onEditProposal }: {
  rid: string; task: Task; turn: TaskTurn
  /** 다음 일의 제목 (id → 제목) */
  titleOf(id: string): string | undefined
  /** 주제의 이름 (id → 이름). 없으면 id를 그대로 보인다 */
  topicOf?(id: string): string | undefined
  onSaved: Saved; reload(): unknown; onEditProposal(t: Task): void
}) {
  // 의견 보내기(판단할 때) · 다시 시작(멈춘 지시, 명세 59)이 같은 한 줄 입력을 쓴다
  const [sendBack, setSendBack] = useState(false)
  // 판단에 걸린 시간: 카드가 보인 때부터 (예전 판단 카드는 펼친 때부터 seconds를 보내 일지에 분으로 남겼다, 11/30 검토)
  const shown = useRef(Date.now())
  // 판단 시간은 판단할 지시에만 남긴다 (진행 중 · 멈춘 지시의 멈춤 · 다시 시작 · 폐기는 판단이 아니다)
  const judge = (verdict: Verdict, note?: string) => sendJudgment(rid, tk, verdict, { ...(note !== undefined && { note }), ...(needsJudgment(tk) && { seconds: (Date.now() - shown.current) / 1000 }) }, onSaved, reload)
  const report = () => go({ page: 'task', rid, task: tk.id })
  // 읽기 전용 작업 (명세 105): 모르는 형식 · 머리말 오류. 내용을 풀지 않으니 제목 · 주의 글 · 오류 위치만 보이고 쓰기 단추는 없다
  if (tk.readOnly) return (
    <Card kind="task" link wide className="record-row task-card" data-ui="지시 카드" data-ui-item={tk.id}
      onClick={(e) => { if (e.target instanceof Element && !e.target.closest('button, a, input, textarea, summary, form')) report() }}
      top={<>
        <CardLabel icon={Icon.send}>{kindLabel('지시')}</CardLabel>
        <Tag caution className="task-card-state" data-ui="지시 상태" title={tk.file}>{readOnlyLabel()}</Tag>
      </>}
      bottom={<TextButton data-ui="보고서 열기" onClick={report}>{t('보고서', 'Report')} ›</TextButton>}>
      <div className="kcard-title task-card-title">{tk.title}</div>
      <TaskReadOnlyNote task={tk} />
    </Card>
  )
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
    <TextButton sm data-ui="보고서 열기" onClick={report}>{t('보고서', 'Report')} ›</TextButton>
  </span> })
  const asks = proposed ? [] : openAsks(tk)
  if (deciding && asks.length) rows.push({ key: 'ask', label: t('확인 요청', 'Asks'), value: <span className="task-card-inline">
    <span className="task-card-concl" title={asks.map((a) => a.q).join('\n')}>{firstLine(asks[0]!.q)}{asks.length > 1 && t(` 외 ${asks.length - 1}`, ` +${asks.length - 1}`)}</span>
    <TextButton onClick={report}>{t('보고서에서 답하기', 'Answer in the report')} ›</TextButton>
  </span> })
  const next = startedNext(tk)
  if (next.length) rows.push({ key: 'next', label: t('다음', 'Next'), value: <span className="task-card-inline">
    {next.map((id) => <TextButton key={id} data-ui="다음 지시로 가기" onClick={() => go({ page: 'task', rid, task: id })}>{titleOf(id) ?? id} ›</TextButton>)}
  </span> })
  // 아래 왼쪽: 맡은 에이전트 · 시각 (판단할 일은 기다린 날수와 「먼저」, 끝난 일은 결과 날짜)
  const timing = taskTiming(tk)
  const face = deciding ? judgeFace(tk) : null
  const when = face ? face.wait : closed ? monthDay((tk.resultAt ?? tk.created).slice(0, 10)) : timing.text
  const discard = () => void confirmDiscard(tk.title).then((y) => { if (y) void judge('discard') })
  // ⋯ 안: 판단할 지시는 고쳐서 승인 · 멈춤 · 폐기. 진행 중 · 멈춘 지시도 보고서와 같은 관리를 카드에서 한다 (명세 59)
  const working = tk.state === 'working'
  const paused = tk.state === 'paused'
  const more: MoreItem[] = deciding ? [
    ...(proposed ? [{ label: t('고쳐서 승인', 'Edit and approve'), ui: '고쳐서 승인', onClick: () => onEditProposal(tk) }] : []),
    { label: t('멈춤으로 두기', 'Set to blocked'), ui: '지시 멈춤', divider: proposed, onClick: () => void judge('pause') },
    { label: t('폐기', 'Drop'), ui: '지시 폐기', danger: true, onClick: discard },
  ] : working || paused ? [
    ...(working ? [{ label: t('에이전트에게 줄 말 복사', 'Copy prompt for agent'), ui: '에이전트에게 줄 말 복사', onClick: () => copyAgentPrompt(tk.file, onSaved) },
      { label: t('멈춤으로 두기', 'Set to blocked'), ui: '지시 멈춤', onClick: () => void judge('pause') }] : []),
    ...(paused ? [{ label: t('다시 시작', 'Restart'), ui: '지시 다시 시작', onClick: () => setSendBack(true) }] : []),
    { label: t('폐기', 'Drop'), ui: '지시 폐기', divider: true, danger: true, onClick: discard },
  ] : []
  return (
    <Card kind="task" link wide className={`record-row task-card${turn === 'decide' ? ' turn' : ''}${closed ? ' done' : ''}`} data-ui="지시 카드" data-ui-item={tk.id}
      onClick={(e) => { if (e.target instanceof Element && !e.target.closest('button, a, input, textarea, summary, form')) report() }}
      top={<>
        {turn && <CardTurn pale={turn === 'confirm'} tip={turn === 'confirm' ? t('확인만: 승인 한 번이면 끝납니다', 'Confirm only: one approval finishes it') : undefined} />}
        <CardLabel icon={Icon.send}>{kindLabel('지시')}</CardLabel>
        <Tag className="task-card-state" data-ui="지시 상태" title={tk.file}>{TASK_STATE_LABEL[tk.state]}</Tag>
        {/* 판단 카드의 행동 쌍은 어디서나 「의견 보내기 · 승인」(12/1, 그 전 「반려 · 승인」). 고쳐서 승인 · 멈춤 · 폐기는 ⋯ 안 */}
        {deciding && <CardActions data-ui="고치기·지우기">
          <CardAct icon={Icon.comment} label={t('의견 보내기', 'Send comment')} data-ui="수정 요청" onClick={() => setSendBack(true)} />
          <CardAct icon={Icon.approve} label={t('승인', 'Approve')} data-ui="승인" tip={proposed ? t('승인: 이 종결 조건으로 시작', 'Approve: start with these completion criteria') : undefined} onClick={() => void judge('approve')} />
          <MoreMenu small items={more} />
        </CardActions>}
        {!deciding && more.length > 0 && <CardActions data-ui="고치기·지우기"><MoreMenu small items={more} /></CardActions>}
      </>}
      bottom={<>
        <span className="record-by"><AgentTag by={tk.agent} /></span>
        <span className="kcard-when" title={face?.waitTip ?? timing.tip}>{when}</span>
        {face?.first && <span className="task-card-first">{t('먼저', 'First')}</span>}
        {/* 주제는 이름으로, 누르면 그 주제 (명세 59, 오른쪽 정보 칸 TaskInfo와 같게) */}
        {tk.topic && <TextButton data-ui="지시 주제" onClick={() => go({ page: 'topic', rid, tid: tk.topic! })}>{topicOf?.(tk.topic) ?? tk.topic}</TextButton>}
        {!hasResult && !(deciding && asks.length) && <TextButton data-ui="보고서 열기" onClick={report}>{t('보고서', 'Report')} ›</TextButton>}
      </>}>
      <div className="kcard-title task-card-title">{tk.title}</div>
      {rows.length > 0 && <dl className="kcard-kv task-card-kv">
        {rows.map((r) => <div key={r.key} className="task-card-row" data-ui={r.ui}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}
      </dl>}
      {sendBack && <SendBackRow resume={paused} onCancel={() => setSendBack(false)} onSend={(note) => { setSendBack(false); void judge('send-back', note) }} />}
    </Card>
  )
}

/** 끝난 지시의 한 줄 카드 (접힌 완료 안, 다른 기록의 한 줄 카드와 같은 모양): 누르면 그 줄만 지시 카드로 펼친다 */
export function TaskDoneLine({ task: tk, children }: { task: Task; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  if (open) return <>{children}</>
  return <button type="button" className={cardClass({ line: true, link: true, className: 'record-line' })} data-ui="한 줄 맡긴 일" data-ui-item={tk.id} data-tip={`${TASK_STATE_LABEL[tk.state]} · ${t('펼치기', 'Expand')}`} onClick={() => setOpen(true)}>
    <span className="kcard-top">
      <CardLabel icon={Icon.send}>{tk.title}</CardLabel>
      <span className="kcard-m kcard-fixed kcard-when">{monthDay((tk.resultAt ?? tk.created).slice(0, 10))}</span>
    </span>
  </button>
}
