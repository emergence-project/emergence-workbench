/** 대화가 쓰는 바깥 MCP 서버 (설정 › 에이전트 › 에이전트 도구와 연결, 12/2). 서버를 쓰는 맥은 서버의 목록 */
import type { ChatEnv } from '@rw/core'
import type { AgentMcpAddBody, AgentMcpList } from '@rw/core/contract/agentMcp'
import { json, req, send } from './http'

export type { AgentMcpList, AgentMcpServer } from '@rw/core/contract/agentMcp'

export const agentMcpApi = {
  list: () => req('/api/mcp-servers').then((r) => json<AgentMcpList>(r)),
  add: (body: AgentMcpAddBody) => req('/api/mcp-servers', send('POST', body)).then((r) => json<AgentMcpList>(r)),
  setEnv: (name: string, env: ChatEnv, on: boolean) => req(`/api/mcp-servers/${encodeURIComponent(name)}`, send('PUT', { env, on })).then((r) => json<AgentMcpList>(r)),
  remove: (name: string) => req(`/api/mcp-servers/${encodeURIComponent(name)}`, { method: 'DELETE' }).then((r) => json<AgentMcpList>(r)),
}
