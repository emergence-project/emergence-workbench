// 작업을 맡은 대화와, 맡은 대화가 없을 때 대신 받는 주 대화 (12/26 피드백 12/25 18:56).
// 보고 받기(routes/tasks.ts) · 의견 보내기(taskOpinions.ts) · 하위 대화에 넘기기(taskStart.ts)가 같은 판단을 쓴다.
import { LIBRARY_RID } from '@rw/core'
import type { ChatRow } from '@rw/core/contract/agentChats'
import type { Task } from '@rw/core/contract/tasks'

/** 그 작업을 맡아 일할 수 있는 대화: 보관하지 않은 이 프로젝트의 대화. 다른 컴퓨터의 대화(machine)도 그곳에서 일하므로 넣는다 */
export const holderOf = (rows: readonly ChatRow[], rid: string, t: Task): ChatRow | undefined =>
  // 라이브러리의 작업은 짝 저장소의 대화가 맡기도 한다 (taskStart.ts ChatAt)
  (t.v2?.chat ? rows.find((c) => c.id === t.v2?.chat && !c.archived && (c.rid === rid || (rid === LIBRARY_RID && !!c.scope.also?.includes(rid)))) : undefined)

/** 이 컴퓨터에서 일하는 프로젝트의 주 대화. 사용자가 아직 열지 않은 것은 뺀다: 말을 보내면 기본 점검이 저절로 시작된다 */
export const mainOf = (rows: readonly ChatRow[], rid: string): ChatRow | undefined =>
  rows.find((c) => c.main && c.rid === rid && !c.archived && !c.machine && !c.unopened)
