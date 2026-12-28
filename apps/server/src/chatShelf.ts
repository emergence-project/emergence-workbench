/**
 * 저장 공간 정리가 대화의 파일과 꾸러미를 지워도 되는지의 조건 (명세 93, agentChatsView.ts가 부른다).
 * 파일을 지울지 정하는 곳이라 따로 두고 고위험 목록(highRisk.ts tidy)에 넣는다. 알 수 없는 것은 지우지 않는 쪽으로 답한다
 */
import { CENTRAL_RID } from '@rw/core/contract/agentChats'
import { LIVE, type Stored } from './agentChatsStored.js'

/** 대화 줄 밖에서 아는 것: 에이전트가 열려 있는가, 대기열에 있는가 */
export interface ChatHeld { session: boolean; queued: boolean }
/** 클라우드의 일이 끝난 상태. 여기 없는 상태(새로 생긴 것도)는 결과를 기다리는 것으로 본다 (agentCloud.ts) */
const CLOUD_OVER = new Set(['local', 'dropped', 'failed', 'merged'])

/** 에이전트가 열려 있거나 도는 대화인가: 그 작업 폴더의 꾸러미는 쓰는 중이다 */
export const chatBusy = (c: Stored, held: ChatHeld): boolean => LIVE.has(c.state) || (c.tasks ?? 0) > 0 || held.session || held.queued

/** 앱 휴지통으로 보내도 되는 대화인가: 보관하며 압축했고, 도는 일 · 작업 폴더 · 열린 PR · 클라우드의 일 · 도는 확정 카드 · 저장하지 못한 것이 없다 */
export function canShelve(c: Stored, held: ChatHeld): boolean {
  if (!c.archived || !c.packed || c.main || c.rid === CENTRAL_RID) return false
  if (chatBusy(c, held) || c.worktree || (c.pr && !c.merged) || c.unsaved) return false
  // 칸이 없으면 확정 카드가 도는지 모른다 (agentConfirmCard.ts가 켤 때 적는다)
  return c.packedConfirm === false && (!c.cloud || CLOUD_OVER.has(c.cloud.state))
}
