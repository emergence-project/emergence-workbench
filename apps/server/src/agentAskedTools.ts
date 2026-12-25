/** 앱이 일 하나만 시켜 연 대화(명세 110, agentAsked.ts)의 도구 목록과 안내. 보고하는 도구만 남기고, 원래 대화와 작업의 결론을 보이는 읽기 도구도 뺀다 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ChatAsked } from '@rw/core/contract/agentChats'
import { registeredTools } from './mcpResearchWrites.js'

const REPORTS: Record<ChatAsked['kind'], readonly string[]> = { 'run-check': ['record_run', 'wake_later', 'chat_title'], meaning: ['verification_meaning', 'chat_title'], review: ['record_review', 'chat_title'] }
/** 검산의 read_task는 자료만 준다(mcpTasks.ts). 뜻 점검과 증명 검토는 첫 말이 자료의 전부다 */
const TELLS: Record<ChatAsked['kind'], readonly string[]> = { 'run-check': ['list_tasks', 'chat_list'], meaning: ['list_tasks', 'chat_list', 'read_task'], review: ['list_tasks', 'chat_list', 'read_task'] }
export const ASKED_BRIEF = 'The app opened this conversation for one job, described in the first message. Only the tools for that job are here: you cannot write notes, records, tasks or messages to other conversations. If a folder or site is blocked, you cannot ask for it (env_request is not here): say so in your report.'
export function hideForAsked(server: McpServer, kind: ChatAsked['kind']): void {
  for (const x of registeredTools(server)) if (TELLS[kind].includes(x.name) || (x.kind !== 'read' && !REPORTS[kind].includes(x.name))) x.disable()
}
