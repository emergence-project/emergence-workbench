import { APP_RID, CENTRAL_RID, DEBATE_RID } from './contract/agentChats.js'
import { LIBRARY_RID } from './comment-target.js'

/** 「노트 쓰기 허용」 스위치가 있는 대화: 프로젝트의 주 대화와 하위 대화 (명세 112). 중앙 · 토론 · 앱 고치기 · 지식 라이브러리와 앱이 일 하나만 시켜 연 대화(명세 110)에는 없다. 서버와 화면이 함께 쓴다 */
export const hasNoteSwitch = (c: { rid: string; scope: { kind: string }; asked?: unknown }): boolean => !c.asked && c.scope.kind !== 'app' && ![APP_RID, CENTRAL_RID, DEBATE_RID, LIBRARY_RID].includes(c.rid)
