// 대화가 쓰는 바깥 MCP 서버 (설정 › 에이전트 › 에이전트 도구와 연결, 12/2, agentMcp.ts).
// 서버를 쓰는 맥은 서버의 목록을 읽고 고친다 (대화가 서버에서 돌므로, 12/1 「대화가 도는 컴퓨터의 값」). 서버에 닿지 않으면 503.
// 에이전트(MCP 입구의 x-rw-agent)는 더하기 · 빼기 · 쓰는 대화를 바꾸지 못한다: 자기에게 도구를 붙이는 길이 되지 않게
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as C from '@rw/core/contract/agentMcp'
import { knownOnly, parseBody, replies } from '../contract.js'
import { DEVICE_KEY_HEADER, type ServerConfig } from '../deviceServer.js'
import { ServerRefused, askServer, serverName } from '../serverRelay.js'
import type { McpStore } from '../agentMcp.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'

export interface McpRelay { remote(): ServerConfig | null; fetch: typeof fetch }

export function registerAgentMcp(app: FastifyInstance, store: McpStore, relay?: McpRelay): void {
  const remote = (req: FastifyRequest) => (relay && req.headers[DEVICE_KEY_HEADER] === undefined ? relay.remote() : null)
  const fromServer = async (cfg: ServerConfig, path: string, init?: { method: string; body?: unknown }): Promise<C.AgentMcpList> => {
    let raw: unknown
    try { raw = await askServer(cfg, path, init ?? {}, relay?.fetch) } catch (e) { throw new WorkbenchError(e instanceof ServerRefused ? 409 : 503, e instanceof Error ? e.message : String(e)) }
    return { ...C.AgentMcpList.parse(knownOnly(C.AgentMcpList, raw)), place: { server: serverName(cfg) } }
  }
  const here = (): C.AgentMcpList => ({ servers: store.list(), canEdit: store.canEdit() })
  const userOnly = (req: FastifyRequest) => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('대화가 쓰는 MCP 서버는 사용자가 설정 화면에서 더하고 뺍니다. 에이전트 도구로는 바꾸지 못합니다', 'MCP servers for conversations are added and removed by the user in Settings. An agent tool cannot change them'))
  }

  app.get('/api/mcp-servers', replies(C.AgentMcpList), async (req): Promise<C.AgentMcpList> => {
    const cfg = remote(req)
    return cfg ? fromServer(cfg, '/api/mcp-servers') : here()
  })
  app.post('/api/mcp-servers', replies(C.AgentMcpList), async (req): Promise<C.AgentMcpList> => {
    userOnly(req)
    const b = parseBody(C.AgentMcpAddBody, req.body)
    const cfg = remote(req)
    if (cfg) return fromServer(cfg, '/api/mcp-servers', { method: 'POST', body: b })
    store.add(b)
    return here()
  })
  app.put<{ Params: { name: string } }>('/api/mcp-servers/:name', replies(C.AgentMcpList), async (req): Promise<C.AgentMcpList> => {
    userOnly(req)
    const b = parseBody(C.AgentMcpUseBody, req.body)
    const cfg = remote(req)
    if (cfg) return fromServer(cfg, `/api/mcp-servers/${encodeURIComponent(req.params.name)}`, { method: 'PUT', body: b })
    store.setUse(req.params.name, b.use)
    return here()
  })
  app.delete<{ Params: { name: string } }>('/api/mcp-servers/:name', replies(C.AgentMcpList), async (req): Promise<C.AgentMcpList> => {
    userOnly(req)
    const cfg = remote(req)
    if (cfg) return fromServer(cfg, `/api/mcp-servers/${encodeURIComponent(req.params.name)}`, { method: 'DELETE' })
    store.remove(req.params.name)
    return here()
  })
}
