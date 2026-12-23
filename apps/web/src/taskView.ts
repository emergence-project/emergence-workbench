import { taskTurn, type BlockStatus } from '@rw/core'
import type { Task, TaskAsk, TaskState } from './api/tasks'
import { plural, t as tr } from './i18n'

/**
 * 맡긴 일(작업 탭, 10/7)을 화면에 보이는 말과 묶음으로 바꾸는 순수 함수들.
 * 형식과 규칙: docs/agent-delegated-work.md
 */

/** 상태 점: 사용자 차례(판정 대기 · 끝낼 조건 승인 대기)와 멈춤은 주황, 진행 파랑, 해결 청록, 폐기 회색 고리 */
export const TASK_DOT: Record<TaskState, BlockStatus> = {
  working: 'in-progress', proposed: 'blocked', result: 'blocked', done: 'solved', paused: 'blocked', stopped: 'stopped',
}
export const TASK_STATE_LABEL: Record<TaskState, string> = {
  working: tr('진행', 'In progress'), proposed: tr('끝낼 조건 승인 대기', 'Awaiting end-condition approval'), result: tr('판정 대기', 'Awaiting verdict'), done: tr('해결', 'Solved'), paused: tr('멈춤', 'Blocked'), stopped: tr('폐기', 'Dropped'),
}

/** 탭 이름에 쓰는 맡긴 일 제목 (id → 제목). 목록을 읽을 때마다 채운다 */
export const taskTitles = new Map<string, string>()

/** 판단할 것: 결과가 왔거나 끝낼 조건을 제안한 일 */
export const needsJudgment = (t: Task) => t.state === 'result' || t.state === 'proposed'

const AGENT_NAMES: Record<string, string> = { 'claude-code': 'Claude Code', codex: 'Codex', mcp: 'MCP' }
/** 사용자가 더한 에이전트(x-이름)는 그 이름만 */
export const agentName = (agent: string) => AGENT_NAMES[agent] ?? agent.replace(/^x-/, '')

/** "2026-10-05 09:10" → 그 시각(ms). 읽을 수 없으면 null */
export function stampMs(stamp: string | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(stamp ?? '')
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0)).getTime()
}

/** "2026-10-05 09:10" → "10/5 09:10" */
export function shortStamp(stamp: string | undefined): string {
  const m = /^\d{4}-(\d{2})-(\d{2})(?:[ T](\d{1,2}:\d{2}))?/.exec(stamp ?? '')
  return m ? `${Number(m[1])}/${Number(m[2])}${m[3] ? ` ${m[3]}` : ''}` : stamp ?? ''
}

/** 걸린 시간: "35분", "27시간 49분", "3일 4시간" */
export function durationText(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000))
  if (min < 60) return tr(`${min}분`, `${min} min`)
  const h = Math.floor(min / 60)
  if (h < 48) return min % 60 ? tr(`${h}시간 ${min % 60}분`, `${h} h ${min % 60} min`) : tr(`${h}시간`, `${h} h`)
  const d = Math.floor(h / 24)
  return h % 24 ? tr(`${d}일 ${h % 24}시간`, `${plural(d, 'day')} ${h % 24} h`) : tr(`${d}일`, plural(d, 'day'))
}

/** 작업 시간의 끝: 결과를 낸 시각, 없으면 진행 중이면 지금, 아니면 파일을 마지막으로 고친 시각 */
export function taskEnd(t: Task, now = Date.now()): number {
  return stampMs(t.resultAt) ?? (t.state === 'working' ? now : t.mtime)
}

/** 카드 접힌 줄의 시각: "10/5 09:10 시작 · 27시간 49분"과 툴팁 */
export function taskTiming(t: Task, now = Date.now()): { text: string; tip: string } {
  const start = stampMs(t.created)
  const end = taskEnd(t, now)
  const span = start === null ? '' : ` · ${durationText(end - start)}`
  const endLabel = t.resultAt ? tr(`결과 ${shortStamp(t.resultAt)}`, `Result ${shortStamp(t.resultAt)}`) : t.state === 'working' ? tr('진행 중', 'In progress') : tr(`마지막 고침 ${shortStamp(localStamp(t.mtime))}`, `Last edited ${shortStamp(localStamp(t.mtime))}`)
  return { text: tr(`${shortStamp(t.created)} 시작${span}`, `Started ${shortStamp(t.created)}${span}`), tip: tr(`시작 ${shortStamp(t.created)} → ${endLabel}`, `Started ${shortStamp(t.created)} → ${endLabel}`) }
}

const pad = (n: number) => String(n).padStart(2, '0')
export function localStamp(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 카드의 결론: 끝낼 조건 제안이면 그 제안을 한 문장으로 */
export function cardConclusion(t: Task): string {
  if (t.state === 'proposed' && t.proposal) {
    const c = t.proposal.endCondition
    return c.length ? tr(`끝낼 조건 ${c.length}개를 제안했습니다: ${c.join(', ')}.`, `Proposed ${plural(c.length, 'end condition')}: ${c.join(', ')}.`) : tr('끝낼 조건을 제안했습니다.', 'Proposed end condition.')
  }
  return t.conclusion ?? ''
}

/** 카드·보고서의 사용자 확인 요청: 끝낼 조건 제안에는 "이 끝낼 조건으로 시작할까요?"가 먼저 온다 */
export function cardAsks(t: Task): TaskAsk[] {
  if (t.state === 'proposed' && !t.asks.length) return [{ q: tr('이 끝낼 조건으로 시작할까요?', 'Start with this end condition?'), options: [] }]
  return t.asks
}

/** 확인 요청의 고를 것: 에이전트가 주지 않았으면 예/아니요 (작업 파일에 적는 값이라 한국어 그대로) */
export const askOptions = (a: TaskAsk) => (a.options.length ? a.options : ['예', '아니요'])
/** 고를 것의 화면 이름: 기본 예/아니요만 바꾼다 */
export const askOptionLabel = (o: string) => (o === '예' ? tr('예', 'Yes') : o === '아니요' ? tr('아니요', 'No') : o)

/** 맡긴 일 목록의 묶음 (판정 대기 → 진행 → 멈춤 → 해결 · 폐기) */
export const TASK_GROUPS = [
  { key: 'judge', title: tr('판정 대기', 'Awaiting verdict'), states: ['result', 'proposed'] },
  { key: 'working', title: tr('진행', 'In progress'), states: ['working'] },
  { key: 'paused', title: tr('멈춤', 'Blocked'), states: ['paused'] },
  { key: 'closed', title: tr('해결 · 폐기', 'Solved · Dropped'), states: ['done', 'stopped'] },
] as const satisfies readonly { key: string; title: string; states: readonly TaskState[] }[]

/** 맡긴 일 목록 한 줄의 가운데 글: 지금 무엇을 기다리는지 */
export function taskLine(t: Task): string {
  const last = t.judged.at(-1)
  switch (t.state) {
    case 'proposed': return tr('끝낼 조건 승인 대기', 'Awaiting end-condition approval')
    case 'result': return t.endCheck === 'pass' ? tr('끝낼 조건 통과', 'End condition met') : t.endCheck === 'fail' ? tr('끝낼 조건 미달', 'End condition not met') : tr('결과 도착', 'Result in')
    case 'working':
      if (last?.verdict === 'send-back' && !(t.checkpointAt && last.at && t.checkpointAt > last.at)) return `${tr('보낸 의견', 'Your comment')}: ${last.note ?? ''}`
      // 지금 상태 한 줄 (10/30): 에이전트가 고비마다 덮어쓴다
      if (t.checkpoint) return `${tr('지금', 'Now')}: ${t.checkpoint}`
      return t.endCondition ? `${tr('끝낼 조건', 'End condition')}: ${t.endCondition}` : tr('끝낼 조건 제안을 기다림', 'Waiting for a proposed end condition')
    case 'paused': return t.checkpoint ? `${tr('지금', 'Now')}: ${t.checkpoint}` : t.issues[0] ? `${tr('남은 문제', 'Open issue')}: ${t.issues[0].text}` : tr('멈춤', 'Blocked')
    case 'done': return `${tr('해결', 'Solved')}${last?.seconds ? ` · ${tr(`판단 ${Math.max(1, Math.round(last.seconds / 60))}분`, `decided in ${Math.max(1, Math.round(last.seconds / 60))} min`)}` : ''}`
    case 'stopped': return `${tr('폐기', 'Dropped')}${last?.note ? ` · ${last.note}` : ''}`
  }
}

/** 판단 · 맡긴 일 목록의 순서: 사용자 차례는 오래 기다린 것부터, 나머지는 최근 것부터 */
export function judgeOrder(tasks: Task[]): Task[] {
  return tasks.filter(needsJudgment).sort((a, b) => (stampMs(a.resultAt) ?? a.mtime) - (stampMs(b.resultAt) ?? b.mtime))
}

/** 사용자 차례인 맡긴 일을 결정 필요 · 확인만으로 (11/23). 확인만 = 끝낼 조건을 통과했고 답할 물음이 없는 결과. 순서는 judgeOrder */
export function splitJudge(tasks: Task[]): { decide: Task[]; confirm: Task[] } {
  const list = judgeOrder(tasks)
  return { decide: list.filter((x) => taskTurn(x) !== 'confirm'), confirm: list.filter((x) => taskTurn(x) === 'confirm') }
}

/**
 * 판단 카드의 여섯 영역 (11/23 사용자 시안 judge-list-triage, 영역 하나에 뜻 하나):
 * ① 제목 ② 기다린 날수(+먼저) ③ 결론 | 끝낼 조건 검사 · 남은 문제 수 ④ 묻는 것(있을 때만) ⑤ 주제 ⑥ 할 일 동사.
 * 산출물 · 참고 문서는 카드에 두지 않는다(펼친 곳 · 보고서).
 */
export interface JudgeFace {
  wait: string
  waitTip: string
  first: boolean
  middle: string
  check: { text: string; tone: 'ok' | 'bad' } | null
  issues: number
  ask: { text: string; more: number; prop: boolean } | null
  topic: string
  act: { kind: 'ask' | 'prop' | 'res'; label: string }
}

const DAY = 86_400_000

/** 끝낼 조건 검사의 이름과 색 (판단 카드 · 지시 카드). 검사하지 않았으면 null */
export function endCheckOf(t: Pick<Task, 'endCheck'>): { text: string; tone: 'ok' | 'bad' } | null {
  return !t.endCheck ? null
    : t.endCheck === 'pass' ? { text: tr('끝낼 조건 통과', 'End condition met'), tone: 'ok' }
    : t.endCheck === 'fail' ? { text: tr('끝낼 조건 미달', 'End condition not met'), tone: 'bad' }
    : { text: tr('끝낼 조건 모름', 'End condition unknown'), tone: 'bad' }
}

/** 답하지 않은 확인 요청 (물음 번호는 1부터) */
export const openAsks = (t: Pick<Task, 'asks' | 'answers'>): TaskAsk[] => {
  const answered = new Set(t.answers.map((a) => a.n))
  return t.asks.filter((_, i) => !answered.has(i + 1))
}

export function judgeFace(t: Task, now = Date.now()): JudgeFace {
  const since = stampMs(t.resultAt) ?? t.mtime
  const days = Math.max(0, Math.floor((now - since) / DAY))
  const posted = t.resultAt ? shortStamp(t.resultAt) : shortStamp(localStamp(t.mtime))
  const timing = taskTiming(t, now)
  const proposed = t.state === 'proposed'
  const cond = t.proposal?.endCondition ?? []
  const check = proposed ? null : endCheckOf(t)
  const ask = proposed
    ? (cond.length ? { text: tr(`끝낼 조건 ${cond.length}개: ${cond.join(', ')}`, `${plural(cond.length, 'end condition')}: ${cond.join(', ')}`), more: 0, prop: true } : null)
    : t.asks[0] ? { text: t.asks[0].q, more: t.asks.length - 1, prop: false } : null
  return {
    wait: days ? tr(`${days}일 기다림`, `waited ${plural(days, 'day')}`) : tr('오늘', 'today'),
    waitTip: `${tr(`올림 ${posted}`, `Posted ${posted}`)} · ${agentName(t.agent)} · ${timing.tip}`,
    first: t.priority === 1,
    middle: (proposed ? t.proposal?.reason : t.conclusion) ?? '',
    check,
    issues: t.issues.length,
    ask,
    topic: t.topic ?? '',
    act: proposed ? { kind: 'prop', label: tr('승인', 'Approve') }
      : t.asks.length ? { kind: 'ask', label: tr(`답하기 ${t.asks.length}`, `Answer ${t.asks.length}`) }
      : { kind: 'res', label: tr('검토', 'Review') },
  }
}

/**
 * 보고서 본문을 두 절로: "## 요약과 결론"은 1절, "## 근거"와 그 밖의 절은 2절(제목을 남긴다).
 * 앱이 맡길 때 넣은 안내 주석(<!-- -->)은 뺀다. 제목이 없는 글은 1절이다.
 */
export function splitReport(body: string): { summary: string; evidence: string } {
  const text = body.replace(/<!--[^]*?-->/g, '')
  const parts = text.split(/^##[ \t]+(.+?)[ \t]*$/m)
  let summary = parts[0]!.trim()
  const evidence: string[] = []
  for (let i = 1; i < parts.length; i += 2) {
    const title = parts[i]!, content = (parts[i + 1] ?? '').trim()
    if (/^요약과 결론$/.test(title)) summary = [summary, content].filter(Boolean).join('\n\n')
    else if (/^근거$/.test(title)) { if (content) evidence.unshift(content) }
    else if (content) evidence.push(`### ${title}\n\n${content}`)
  }
  return { summary, evidence: evidence.join('\n\n') }
}

/**
 * 에이전트에게 줄 말 (맡긴 뒤 · 수정 요청 뒤 에이전트를 깨운다, 10/7): 그 프로젝트 폴더에서 Claude Code나 Codex에 붙여 넣는다.
 * 작업 파일이 곧 지시서이므로 파일과 규칙 문서만 가리킨다.
 */
export function agentPrompt(file: string, rules: string): string {
  return tr(`${file}에 적힌 작업을 해 줘. 먼저 이 파일과 규칙 문서 ${rules}를 읽고, 결과는 같은 파일에 채워. MCP emergence-workbench가 있으면 read_task로 읽고 결과는 report_task로 써.`, `Do the task delegated in ${file}. First read this file and the rules document ${rules}, then fill in the results in the same file. With the emergence-workbench MCP, read it with read_task and write the results with report_task.`)
}
