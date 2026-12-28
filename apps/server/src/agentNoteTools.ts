/**
 * 대화가 받는 노트 쓰기 도구 (명세 136 Q1: 대화마다 켜던 「노트 쓰기 허용」을 없앴다).
 * - 프로젝트 대화: 노트를 쓴다. 개념노트 쓰기는 판정(agentPolicy.ts)이 늘 거절하므로 목록에도 없다. 전체 범위로 연 옛 대화는 물어보고 고치므로 받는다
 * - 라이브러리 대화: 넷 모두. 「읽기만」 대화와 앱이 일 하나만 시켜 연 대화: 없음
 * - 중앙 · 토론 · 앱 고치기 대화와 앱 밖 입구는 여기서 빼지 않는다
 * 막는 법은 도구 목록에서 빼기다(mcp.ts). 권한 판정은 그대로이고, 쓴 것은 수정 검토를 거친다.
 * 셈은 core note-tools.ts에 있다: 화면의 댓글 받을 대화 고르기도 같은 셈을 쓴다 (12/28)
 */
export { noteToolsOff } from '@rw/core'

/** 「읽기만」 대화의 도구 안내에서 노트를 고치는 순서 자리에 오는 줄 (mcpInstructions.ts) */
export const NOTES_READ_ONLY = 'This conversation is read-only, so the note-writing tools are not here. Read a concept note: library_search → concept_read. The state of the whole library: library_check. To proofread a note (rules with part: "proofread"), say what you would change.'
