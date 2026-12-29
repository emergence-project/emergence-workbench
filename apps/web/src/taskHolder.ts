import type { ChatRow } from '@rw/core/contract/agentChats'

// 작업을 맡은 대화와, 없을 때 대신 받는 주 대화 (12/26 피드백). 작업 문서(TaskDoc.tsx)와 옆 칸(taskSide.tsx)이 같은 판단을 쓴다. 서버의 짝은 taskHolder.ts

/** 작업을 맡아 일할 대화가 없나: 맡은 대화가 없거나, 목록에 없거나, 이 컴퓨터에서 보관했다. 다른 컴퓨터의 대화는 그곳에서 일한다 */
export const holderGone = (chat: string | undefined, row: ChatRow | undefined) => !chat || !row || (!!row.archived && !row.machine)

/** 맡은 대화가 없는 작업을 받을 프로젝트의 주 대화. 아직 열지 않은 것은 뺀다: 여는 순간 기본 점검이 시작된다 */
export const taskMain = (rows: readonly ChatRow[] | undefined, rid: string) => rows?.find((c) => c.main && c.rid === rid && !c.archived && !c.machine && !c.unopened)

/** 「승인하고 시작」을 받을 이 컴퓨터의 대화: 맡은 대화, 없으면 주 대화. 다른 컴퓨터의 대화가 맡았으면 없다 (서버 taskOpinions.ts receiver와 같다) */
export const taskStarter = (chat: string | undefined, rows: readonly ChatRow[] | undefined, rid: string): ChatRow | undefined => {
  const row = rows?.find((c) => c.id === chat && !c.archived)
  return row?.machine ? undefined : row ?? taskMain(rows, rid)
}
