// 대화가 노트를 고칠 수 있는가 (서버 agentNoteTools.ts · noteComments.ts와 화면 commentTo.ts가 함께 쓴다)
// 화면도 부르므로 zod를 쓰는 contract를 가져오지 않는다: DEBATE는 contract/agentChats.ts의 DEBATE_RID와 같다 (시험이 본다)
import { KIND_RIDS } from './agent-kinds.js'
import { LIBRARY_RID } from './comment-target.js'
import type { ChatRow } from './contract/agentChats.js'
import type { EditTarget } from './contract/commentMark.js'

const { app: APP_RID, central: CENTRAL_RID } = KIND_RIDS, DEBATE_RID = '_debate'
/** 프로젝트의 대화가 아닌 곳 */
const APART: readonly string[] = [APP_RID, CENTRAL_RID, DEBATE_RID]

type Where = Pick<ChatRow, 'rid' | 'write' | 'asked'> & { scope: { kind: string } }

/** 뺄 도구: notesOff = 노트와 개념노트 모두, conceptsOff = 개념노트만. 무엇을 왜 빼는지는 서버 agentNoteTools.ts */
export function noteToolsOff(c: Where): { notesOff: boolean; conceptsOff: boolean } {
  if (c.asked) return { notesOff: true, conceptsOff: true }
  if (c.scope.kind === 'app' || APART.includes(c.rid)) return { notesOff: false, conceptsOff: false }
  const notesOff = c.write === 'read'
  return { notesOff, conceptsOff: notesOff || (c.rid !== LIBRARY_RID && c.scope.kind !== 'all') }
}

/** 이 대화가 그 노트를 고칠 수 있는가 (12/28). 다른 곳의 대화(앱 개발 · 다른 프로젝트)와 읽기만 하는 대화는 댓글에 답만 한다 */
export function canEditNote(c: Pick<ChatRow, 'rid' | 'write' | 'asked' | 'scope'>, tg: EditTarget): boolean {
  if (c.scope.kind === 'app' || APART.includes(c.rid)) return false
  const off = noteToolsOff(c)
  return tg.kind === 'concept' ? !off.conceptsOff : !off.notesOff && (c.rid === tg.rid || !!c.scope.also?.includes(tg.rid))
}

/** 댓글을 받을 수 있는 대화인가: 이 컴퓨터의, 보관하지 않은, 앱이 일 하나만 시켜 연 것이 아닌 대화. 중앙 · 토론은 받지 않는다 */
export const canTakeComment = (c: Pick<ChatRow, 'rid' | 'archived' | 'machine' | 'oldMain' | 'asked' | 'handedTo'>): boolean =>
  !c.archived && !c.machine && !c.oldMain && !c.asked && !c.handedTo && c.rid !== CENTRAL_RID && c.rid !== DEBATE_RID
