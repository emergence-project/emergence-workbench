/**
 * 대화의 「노트 쓰기 허용」 (명세 112): 앱 안의 프로젝트 대화는 노트를 쓰는 도구 없이 시작하고, 사용자가 대화마다 켠다.
 * - 막는 법은 도구 목록에서 빼기다(mcp.ts notesOff). 권한 판정(agentPolicy.ts)은 그대로이고, 켠 대화의 쓰기도 그 판정과 수정 검토를 거친다.
 * - 켜고 끈 것은 다음 차례부터 듣는다: 열린 에이전트의 열쇠(keyOf)가 달라져 다음 지시 전에 새 목록으로 다시 연다.
 * - 중앙 · 토론 · 앱 고치기 · 지식 라이브러리 대화와 앱 밖 입구는 전과 같다.
 */
import { hasNoteSwitch } from '@rw/core'
import type { ChatRow } from '@rw/core/contract/agentChats'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

type Where = Pick<ChatRow, 'rid' | 'noteTools' | 'asked'> & { scope: { kind: string } }

/** 이 대화가 노트 쓰기 도구를 받는가 */
export const noteToolsOn = (c: Where): boolean => !c.asked && (!hasNoteSwitch(c) || !!c.noteTools)

/** 켜고 끈다. 스위치가 없는 대화는 409. 꺼진 것은 칸을 두지 않는다 */
export function setNoteTools(c: Where, on: boolean): void {
  if (!hasNoteSwitch(c)) throw new WorkbenchError(409, t('「노트 쓰기 허용」은 프로젝트 대화에만 있습니다', 'Only project conversations have "Allow note writing"'))
  if (on) c.noteTools = true
  else delete c.noteTools
}

/** 프로젝트 대화의 지침 한 줄. 켜졌는지에 따라 글이 달라지지 않게 두 경우를 함께 적는다. 꺼져 있을 수 있는 도구의 이름은 적지 않는다 (명세 136 C3) */
export const NOTE_TOOLS_BRIEF = 'You can write notes only while the user has "Allow note writing" (노트 쓰기 허용) on for this conversation. Without it, report a result as a claim (report_task), or say what you would change in the note and ask the user to turn it on. Do not work around it with file edits, shell commands, the app API or another conversation.'
/** 도구를 뺀 입구의 안내에 더하는 줄. 노트를 쓰는 순서와 교정의 줄은 그 입구에서 뺀다 (mcpInstructions.ts) */
export const NOTE_TOOLS_OFF = 'The note-writing tools are off in this conversation: only the user can turn them on, with "Allow note writing" in the permission menu. Read a concept note: search_library → read_concept. The state of the whole library: library_check. A chapter of a study plan: study_chapter. To proofread a note (rules with part: "proofread"), say what you would change.'
