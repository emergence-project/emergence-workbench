/** 앱이 일 하나만 시켜 연 대화(명세 110, agentAsked.ts)의 도구 목록과 안내. 보고하는 도구만 남기고, 원래 대화와 작업의 결론을 보이는 읽기 도구도 뺀다 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ChatAsked } from '@rw/core/contract/agentChats'
import { registeredTools } from './mcpResearchWrites.js'

const REPORTS: Record<ChatAsked['kind'], readonly string[]> = { 'run-check': ['task_run_add', 'wake_later', 'chat_title'], meaning: ['verification_meaning', 'chat_title'], review: ['proof_review_add', 'chat_title'], proposals: ['proposal_screen', 'chat_title'] }
/** 검산의 task_read는 자료만 준다(mcpTasks.ts). 뜻 점검과 증명 검토는 첫 말이 자료의 전부다. 제안을 거르는 대화는 근거의 자리를 열어야 해서 작업도 읽는다. app_look은 작업과 원래 대화의 화면도 보인다 */
const TELLS: Record<ChatAsked['kind'], readonly string[]> = { 'run-check': ['task_list', 'chat_list', 'app_look'], meaning: ['task_list', 'chat_list', 'task_read', 'app_look'], review: ['task_list', 'chat_list', 'task_read', 'app_look'], proposals: ['chat_list', 'app_look'] }
export const ASKED_BRIEF = 'The app opened this conversation for one job, described in the first message. Only the tools for that job are here: you cannot write notes, records, tasks or messages to other conversations. If a folder or site is blocked, you cannot ask for it (env_request is not here): say so in your report.'
export function hideForAsked(server: McpServer, kind: ChatAsked['kind']): void {
  for (const x of registeredTools(server)) if (TELLS[kind].includes(x.name) || (x.kind !== 'read' && !REPORTS[kind].includes(x.name))) x.disable()
}
