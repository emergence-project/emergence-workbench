/**
 * 하위 대화의 차례를 누가 시작했나 · 그 끝이 중앙을 깨울 일인가 (12/28 사용자 결정: 할 일이 없는데 깨어나 토큰을 쓰지 않게).
 * 사용자가 그 대화에 직접 쓴 말만으로 시작된 차례의 끝은 조용히 싣는다(quiet, agentCentralWake.ts). 가릴 수 없으면 늘 깨운다.
 */
import { APP_RID } from '@rw/core/contract/agentChats'
import { kidReport, KID_REPORT_MAX } from './agentCentralDigest.js'
import { LIVE, now, type SendBody, type Stored } from './agentChatsBase.js'
import { pendingWait } from './agentJobs.js'
import { helpersRun } from './agentKidReport.js'

/** 차례의 시작: user = 지금까지 사용자가 직접 쓴 말뿐. 나머지는 새 PR · 커밋을 견줄 시작 때의 값 */
export type TurnFrom = { user: boolean; at: string; pr?: number; ci?: string; head?: string }

type Turned = Pick<Stored, 'rid' | 'state' | 'items' | 'pending' | 'jobs' | 'live' | 'tasks' | 'reportLater' | 'pr' | 'ciSince' | 'snap' | 'stoppedBy' | 'turnFrom'>

/**
 * 대화에 말이 왔다: 새 차례면 새로 적고, 앞의 일이 아직 끝나지 않았으면 섞는다 (하나라도 사용자의 말이 아니면 사용자의 차례가 아니다).
 * unread = 에이전트에게 넘겼지만 아직 읽지 않은 말이 있다
 */
export function turnFromOf(c: Turned, m: Pick<SendBody, 'typed' | 'app' | 'relayed'>, unread: boolean): TurnFrom {
  const user = !!m.typed && !m.app && !m.relayed
  if (LIVE.has(c.state) || c.pending?.length || unread || c.reportLater || helpersRun(c)) return { ...(c.turnFrom ?? startOf(c)), user: user && !!c.turnFrom?.user }
  return { ...startOf(c), user }
}

const startOf = (c: Turned): Omit<TurnFrom, 'user'> => ({ at: now(), ...(c.pr && { pr: c.pr.number }), ...(c.ciSince && { ci: c.ciSince }), ...(c.snap && { head: c.snap.head }) })

/** 이 차례의 끝을 조용히 실어도 되는가: 사용자의 차례이고, 탈 없이 끝났고(사용자가 멈춘 것 포함), 중앙이 할 일도 새 PR · 커밋도 없다 */
export function quietEnd(c: Turned): boolean {
  const from = c.turnFrom
  if (!from?.user) return false
  if (c.state !== 'idle' && !(c.state === 'stopped' && c.stoppedBy === 'user')) return false
  if (pendingWait(c) || !c.items.some((it) => it.at <= from.at)) return false // 차례의 앞이 잘려 나갔으면 다 보지 못한다
  const turn = c.items.filter((it) => it.at >= from.at)
  return !turn.some((it) => it.kind === 'error') && !newWork(c, from, turn) && !centralTodo(kidReport(c.items))
}

const GIT_COMMIT = /\bgit\b[\s\S]*\b(commit|merge|cherry-pick|revert|rebase|pull|am)\b/

/** 차례 동안 PR을 올렸거나 커밋이 생겼다 (알 수 없으면 생긴 것으로) */
function newWork(c: Turned, from: TurnFrom, turn: Stored['items']): boolean {
  if (c.pr?.number !== from.pr || c.ciSince !== from.ci) return true
  // 앱 고치기는 차례 끝마다 작업 폴더의 커밋을 적는다 (snap)
  if (c.rid === APP_RID) return !from.head || c.snap?.head !== from.head
  // 프로젝트 대화: 앱이 노트 고침을 바로 커밋한다 (agentCommit.ts). 명령은 글로 보고, 잘려 끝을 모르면 커밋한 것으로 본다
  return turn.some((it) => it.kind === 'edit' || it.kind === 'step' && (GIT_COMMIT.test(it.command ?? it.summary) || /…$/.test(it.command ?? it.summary)))
}

/** 들여 쓰지 않은 보고의 칸: 「- 남은 일: …」 · 「- **남은 일.** …」 · 「- **남은 일**: …」 */
const FIELD = /^(?:[-*]\s+)?(?:\*\*([^*]{1,20}?)[.:：]?\*\*\s*[:：]?|([^:：*]{1,20}?)\s*[:：])\s*(.*)$/
const LEFT = /^(남은 일|할 일|다음|left|what is left|next|remaining|to do)$/i
const NONE = /^(없음|없습니다|없다|none|nothing|nothing left|n\/a|-)?[.。]?$/i

/** 보고에 중앙이 할 일이 적혔는가: 중앙을 부르거나 「남은 일」이 비어 있지 않다. 잘린 보고는 끝을 모르니 있는 것으로 */
export function centralTodo(report: string | undefined): boolean {
  if (!report) return false
  if (report.length > KID_REPORT_MAX || /중앙|\bcentral\b/i.test(report)) return true
  let left = false
  for (const line of report.split('\n')) {
    const f = FIELD.exec(line) // 칸이 아닌 줄은 앞 칸에 딸린 것
    if (f) left = LEFT.test((f[1] ?? f[2] ?? '').trim())
    if (left && !NONE.test((f ? f[3]! : line.replace(/^\s*[-*]\s*/, '')).trim())) return true
  }
  return false
}
