/** 앱이 일 하나만 시켜 연 대화(명세 110, agentAsked.ts)의 도구 목록과 안내. 보고하는 도구만 남기고, 원래 대화와 작업의 결론을 보이는 읽기 도구도 뺀다 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { registeredTools } from './mcpResearchWrites.js'

const REPORTS = new Set(['record_run', 'wake_later', 'chat_title'])
const TELLS = new Set(['list_tasks', 'chat_list'])
export const ASKED_BRIEF = 'The app opened this conversation for one job, described in the first message. Only the tools for that job are here: you cannot write notes, records, tasks or messages to other conversations.'
export function hideForAsked(server: McpServer): void {
  for (const x of registeredTools(server)) if (TELLS.has(x.name) || (x.kind !== 'read' && !REPORTS.has(x.name))) x.disable()
}
