/**
 * 대화의 백그라운드 일 (11/30 피드백 「백그라운드 작업이 무엇인지 보이게」, 사용자가 고른 안 A): 하위 에이전트 · 뒤에서 도는 명령 · 모니터.
 * 오른쪽 사이드바 작업 현황의 「백그라운드 n」이 이 목록을 보인다 (화면 AgentJobs.tsx, 계약 ChatJob).
 *
 * Claude Agent SDK(0.3)가 알려 주는 것 (sdk.d.ts):
 * - system/task_started: task_id · tool_use_id(띄운 도구 호출) · description · subagent_type · task_type(local_agent · local_bash · …) · is_backgrounded · skip_transcript · ambient
 * - system/task_updated: patch.status(running · completed · failed · killed …) · description · error · is_backgrounded
 * - system/task_progress: description · summary(돌 때의 한 줄. 하위 에이전트는 agentProgressSummaries를 켰을 때만, 앱은 토큰 때문에 켜지 않는다)
 * - system/task_notification: status(completed · failed · stopped) · summary(결과 한 줄) · ambient · skip_transcript
 * - system/background_tasks_changed: 지금 살아 있는 백그라운드 일 전체(task_id · task_type · description · ambient). 다른 사건보다 먼저 올 수 있어, 모르는 것만 더한다
 * - 허락: canUseTool의 agentID(하위 에이전트 안에서 물을 때) · toolUseID. 멈춤: query.stopTask(task_id)
 * 명령 줄은 SDK 사건에 없어서, 띄운 도구 호출(assistant 메시지의 tool_use 블록)을 tool_use_id로 찾아 그 input.command를 쓴다.
 */
import type { ChatItem, ChatJob } from '@rw/core/contract/agentChats'

export type JobKind = ChatJob['kind']
export type JobState = 'running' | 'done' | 'failed' | 'stopped'

/** 대화 파일에 두는 모양 (화면에는 jobsWire로) */
export interface StoredJob {
  id: string
  kind: JobKind
  title: string
  agentType?: string
  command?: string
  state: JobState
  /** false = 앞에서 도는 명령 (도구 호출이 기다리는 보통 명령이라 보이지 않는다. 뒤로 보내면 true) */
  bg?: boolean
  started: string
  ended?: string
  summary?: string
  /** 띄운 도구 호출의 id (하위 에이전트의 허락을 이 일에 잇는다) */
  tool?: string
  /** 이 일이 물은 허락 카드 (답하면 카드가 답을 가진다) */
  ask?: string
  /** 확인 예약 (agentAlarm.ts): at = 앱이 대화를 깨울 시각, check = 확인할 것, row = 사용자의 말 없이 이어 깨운 수, fails = 깨우는 글을 보내지 못한 수. 에이전트 프로세스와 상관없이 산다 */
  alarm?: { at: string; check: string; row: number; fails?: number }
  /** 한도 뒤에 이어 가기 (명세 137, agentNextChats.ts): at = 앱이 저절로 이어 갈 시각, fails = 잇는 글을 보내지 못한 수. 확인 예약과 따로 하나 */
  limit?: { at: string; fails?: number; /** 추가 사용량을 새로 읽는 동안 기다린다: 이때도 모르면 닫는다 */ asked?: true; /** 중앙의 계정을 새로 읽는 동안 기다린다 */ central?: true; /** 다른 계정으로 옮길지 중앙에 물은 수 */ asks?: number; /** 중앙이 고른 계정 (keyOfAccount) */ to?: string }
}

/** 사건 하나가 바꿀 것. seen = 살아 있다는 신호만(background_tasks_changed): 모르는 일이면 더하고, 아는 일은 바꾸지 않는다 */
export type JobPatch = Partial<Pick<StoredJob, 'kind' | 'title' | 'agentType' | 'command' | 'bg' | 'summary' | 'tool' | 'state'>> & { seen?: true }

/** 대화 하나에 두는 일의 수 (오래 끝난 것부터 버린다) */
export const MAX_JOBS = 30
const MAX_LINE = 240

/** 글 한 줄 (첫 줄, 길면 자름) */
export const lineOf = (s: unknown, max = MAX_LINE): string | undefined => {
  if (typeof s !== 'string') return undefined
  const first = s.split('\n').map((x) => x.trim()).find(Boolean)
  if (!first) return undefined
  return first.length > max ? `${first.slice(0, max - 1)}…` : first
}

/** SDK의 task_type (또는 띄운 도구 이름) → 종류 */
export function kindOf(taskType?: string, tool?: string): JobKind {
  const s = `${taskType ?? ''} ${tool ?? ''}`.toLowerCase()
  if (/agent|subagent|\btask\b/.test(s)) return 'agent'
  if (/bash|shell/.test(s)) return 'shell'
  if (/monitor/.test(s)) return 'monitor'
  return 'other'
}

const STATE_OF: Record<string, JobState> = { completed: 'done', failed: 'failed', stopped: 'stopped', killed: 'stopped', running: 'running', pending: 'running', paused: 'running' }

type Call = { name: string; input: Record<string, unknown> }
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const str = (x: unknown): string | undefined => (typeof x === 'string' ? x : undefined)
const bool = (x: unknown): boolean | undefined => (typeof x === 'boolean' ? x : undefined)

/**
 * 실행기 쪽: SDK 메시지를 보며 도구 호출 · 하위 에이전트를 기억하고 백그라운드 일 사건으로 바꾼다 (agentRunner.ts).
 * 허락 요청이 어느 일에서 왔는지도 여기서 푼다(jobFor).
 */
export class JobTracker {
  /** 도구 호출 id → 이름 · 입력 */
  private calls = new Map<string, Call>()
  /** 하위 에이전트 안의 도구 호출 id → 그 하위 에이전트를 띄운 도구 호출 id */
  private parents = new Map<string, string>()
  /** 띄운 도구 호출 id → task_id */
  private tasks = new Map<string, string>()
  private known = new Set<string>()

  /** 앱이 다시 켜져 도는 에이전트에 다시 붙음 (명세 162): 앞의 앱이 알던 일 */
  seed(jobs: readonly { id: string; tool?: string }[]): void { for (const j of jobs) { this.known.add(j.id); if (j.tool) this.tasks.set(j.tool, j.id) } }

  /** SDK 메시지 하나 → 일 사건들 (일과 상관없으면 빈 목록) */
  see(m: unknown): { id: string; patch: JobPatch }[] {
    if (!isObj(m)) return []
    if (m.type === 'assistant') { this.calls_(m); return [] }
    if (m.type !== 'system') return []
    if (m.subtype === 'background_tasks_changed' && Array.isArray(m.tasks)) {
      return m.tasks.flatMap((x) => {
        const id = isObj(x) && !x.ambient ? str(x.task_id) : undefined
        return id && isObj(x) ? [{ id, patch: { seen: true as const, kind: kindOf(str(x.task_type)), title: lineOf(x.description) ?? '', bg: true, state: 'running' as const } }] : []
      })
    }
    const id = str(m.task_id)
    if (!id) return []
    const hidden = !!m.skip_transcript || !!m.ambient
    if (m.subtype === 'task_started') {
      if (hidden) return []
      const use = str(m.tool_use_id)
      const call = use ? this.calls.get(use) : undefined
      if (use) this.tasks.set(use, id)
      this.known.add(id)
      const kind = kindOf(str(m.task_type), call?.name)
      const agentType = str(m.subagent_type) ?? (kind === 'agent' ? lineOf(call?.input.subagent_type) : undefined)
      const command = kind === 'agent' ? undefined : lineOf(call?.input.command, 120)
      const bg = bool(m.is_backgrounded)
      // 앞에서 도는 셸 명령은 대화의 보통 단계라 담지 않는다: 화면에 보이지 않으면서 30개 한도를 채워 끝난 하위 에이전트 줄을 밀어냈다 (11/30 검토)
      if (kind !== 'agent' && bg === false) return []
      return [{ id, patch: {
        kind, title: lineOf(m.description) ?? lineOf(call?.input.description) ?? command ?? '', state: 'running',
        ...(agentType && { agentType }), ...(command && { command }), ...(use && { tool: use }), ...(bg !== undefined && { bg }),
      } }]
    }
    if (m.subtype === 'task_updated' && isObj(m.patch)) {
      const p = m.patch
      const status = str(p.status)
      const state = status ? STATE_OF[status] : undefined
      const title = lineOf(p.description), error = lineOf(p.error), bg = bool(p.is_backgrounded)
      const patch: JobPatch = { ...(state && { state }), ...(title && { title }), ...(error && { summary: error }), ...(bg !== undefined && { bg }) }
      return Object.keys(patch).length ? [{ id, patch }] : []
    }
    if (m.subtype === 'task_progress') {
      const summary = lineOf(m.summary)
      return summary ? [{ id, patch: { summary } }] : []
    }
    if (m.subtype === 'task_notification') {
      if (hidden) return []
      const status = str(m.status)
      const state = status ? STATE_OF[status] : undefined
      const summary = lineOf(m.summary)
      return [{ id, patch: { ...(state && { state }), ...(summary && { summary }) } }]
    }
    return []
  }

  /** 허락을 물은 하위 에이전트의 일 id: agentID가 아는 일이면 그것, 아니면 그 도구 호출을 낸 하위 에이전트를 띄운 호출로 찾는다. 모르면 agentID 그대로 */
  jobFor(agentID?: string, toolUseID?: string): string | undefined {
    if (!agentID) return undefined
    if (this.known.has(agentID)) return agentID
    const parent = toolUseID ? this.parents.get(toolUseID) : undefined
    return (parent && this.tasks.get(parent)) ?? agentID
  }

  private calls_(m: Record<string, unknown>) {
    const parent = str(m.parent_tool_use_id)
    const msg = m.message
    const content = isObj(msg) && Array.isArray(msg.content) ? msg.content : []
    for (const b of content) {
      if (!isObj(b) || b.type !== 'tool_use' || typeof b.id !== 'string' || typeof b.name !== 'string') continue
      this.calls.set(b.id, { name: b.name, input: isObj(b.input) ? b.input : {} })
      if (parent) this.parents.set(b.id, parent)
    }
    // 오래 도는 대화에서 끝없이 늘지 않게
    if (this.calls.size > 2000) for (const k of [...this.calls.keys()].slice(0, 1000)) { this.calls.delete(k); this.parents.delete(k) }
  }
}

/** 사건 하나를 목록에 더한다. 바뀐 것이 없으면 같은 목록(===)을 돌려준다 */
export function applyJob(jobs: StoredJob[] | undefined, id: string, patch: JobPatch, at: string): StoredJob[] | undefined {
  const list = jobs ?? []
  const i = list.findIndex((j) => j.id === id)
  if (i < 0) {
    // 끝났다는 알림만 온 모르는 일(앱이 다시 켜지기 전에 띄운 것 등)은 보이지 않는다
    if (!patch.title && !patch.seen && !patch.kind) return jobs
    const { seen: _, ...p } = patch
    const job: StoredJob = { id, kind: p.kind ?? 'other', title: p.title ?? '', state: p.state ?? 'running', started: at, ...p }
    if (job.state !== 'running') job.ended = at
    return trim([...list, job])
  }
  if (patch.seen) return jobs
  const old = list[i]!
  const { seen: _, ...p } = patch
  // 빈 글로 덮지 않는다 (task_started의 설명이 빈 때 살아 있다는 신호의 설명을 둔다)
  const next: StoredJob = { ...old, ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== '' && v !== undefined)) }
  if (next.state !== 'running' && old.state === 'running') next.ended = at
  if (next.state === 'running') delete next.ended
  if (JSON.stringify(next) === JSON.stringify(old)) return jobs
  const out = [...list]
  out[i] = next
  return out
}

/** 오래 끝난 것부터 버려 MAX_JOBS개까지 */
function trim(list: StoredJob[]): StoredJob[] {
  let over = list.length - MAX_JOBS
  if (over <= 0) return list
  return list.filter((j) => !(over > 0 && j.state !== 'running' && over-- > 0))
}

/** 허락 카드를 그 일에 잇는다: 그 id의 일만. 모르는 일이면 잇지 않는다(다른 일에 「허락 기다림」을 잘못 붙이지 않게, 11/30 검토) */
export function askOnJob(jobs: StoredJob[] | undefined, job: string, ask: string): StoredJob[] | undefined {
  if (!jobs?.length) return jobs
  const i = jobs.findIndex((j) => j.id === job)
  if (i < 0) return jobs
  const out = [...jobs]
  out[i] = { ...out[i]!, ask }
  return out
}

/** 에이전트 프로세스가 닫힘 (앱이 닫거나 다시 켜짐): 돌던 일은 멈춘 것으로. 확인 예약 · 한도 뒤 이어 가기는 앱이 지키므로 남는다 */
export function endJobs(jobs: StoredJob[] | undefined, at: string): StoredJob[] | undefined {
  const ends = (j: StoredJob) => j.state === 'running' && !j.alarm && !j.limit
  if (!jobs?.some(ends)) return jobs
  return jobs.map((j) => (ends(j) ? { ...j, state: 'stopped' as const, ended: at } : j))
}

/** 대화의 확인 예약을 이것으로 (대화마다 하나: 앞의 것은 끝났든 아니든 바꾼다) */
export const putAlarm = (jobs: StoredJob[] | undefined, alarm: StoredJob): StoredJob[] => trim([...(jobs ?? []).filter((j) => !j.alarm), alarm])

/** 아직 오지 않은 확인 예약의 시각 (작업 현황의 「지금」, agentBoard.ts) */
export const alarmAt = (c: { jobs?: StoredJob[] }): string | undefined => c.jobs?.find((j) => j.alarm && j.state === 'running')?.alarm?.at

/** 한도 뒤 이어 가기를 이것으로 (대화마다 하나). 에이전트가 건 확인 예약은 건드리지 않는다 */
export const putWait = (jobs: StoredJob[] | undefined, wait: StoredJob): StoredJob[] => trim([...(jobs ?? []).filter((j) => !j.limit), wait])
/** 아직 잇지 않은 한도 뒤 이어 가기 */
export type WaitJob = StoredJob & { limit: NonNullable<StoredJob['limit']> }
export const pendingWait = (c: { jobs?: StoredJob[] }): WaitJob | undefined => c.jobs?.find((j): j is WaitJob => !!j.limit && j.state === 'running')

/**
 * 화면에 보낼 모양: 앞에서 도는 명령은 빼고(대화의 보통 단계라서), 답하지 않은 허락 카드를 기다리는 일은 waiting과 그 카드.
 * live = 에이전트가 열려 있음 (도는 일을 ×로 멈출 수 있다)
 */
export function jobsWire(jobs: StoredJob[] | undefined, items: ChatItem[], live: boolean): ChatJob[] | undefined {
  const shown = (jobs ?? []).filter((j) => j.kind === 'agent' || j.bg !== false)
  if (!shown.length) return undefined
  return shown.map((j) => {
    const card = j.ask && j.state === 'running' ? items.find((it): it is Extract<ChatItem, { kind: 'ask' }> => it.kind === 'ask' && it.id === j.ask && !it.answer) : undefined
    const state: ChatJob['state'] = card ? 'waiting' : j.state
    return {
      id: j.id, kind: j.kind, title: j.title, state, started: j.started,
      ...(j.agentType && { agentType: j.agentType }), ...(j.command && { command: j.command }), ...(j.ended && { ended: j.ended }), ...(j.summary && { summary: j.summary }),
      ...(card && { ask: { id: card.id, tool: card.tool, text: lineOf(card.summary, 160) ?? '' } }),
      ...((live || j.alarm || j.limit) && j.state === 'running' && { stoppable: true }),
    }
  })
}
