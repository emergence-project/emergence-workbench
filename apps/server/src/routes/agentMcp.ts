// 대화가 쓰는 바깥 MCP 서버 (설정 › 에이전트 › 에이전트 도구와 연결, 12/2, agentMcp.ts).
// 서버를 쓰는 맥은 서버의 목록을 읽고 고친다 (대화가 서버에서 돌므로, 12/1 「대화가 도는 컴퓨터의 값」). 서버에 닿지 않으면 503.
// 에이전트(MCP 입구의 x-rw-agent)는 더하기 · 빼기 · 쓰는 환경을 바꾸지 못한다: 자기에게 도구를 붙이는 길이 되지 않게
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { CHAT_ENVS, kindEnv, type ChatEnv } from '@rw/core'
import * as C from '@rw/core/contract/agentMcp'
import { knownOnly, parseBody, replies } from '../contract.js'
import { DEVICE_KEY_HEADER, type ServerConfig } from '../deviceServer.js'
import { ServerRefused, askServer, serverName } from '../serverRelay.js'
import { envsFromUse, type McpStore } from '../agentMcp.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'

export interface McpRelay { remote(): ServerConfig | null; fetch: typeof fetch }

/** 앞 버전의 서버에서 이 서버를 쓰는 환경: 그 서버는 아직 중앙에도 「모든 대화」의 서버를 붙인다 */
const oldEnvs = (u: C.McpUse): ChatEnv[] => u === 'all' ? [...CHAT_ENVS] : u === 'off' ? [] : CHAT_ENVS.filter((e) => e === kindEnv(u))

/** changed = 그 환경들의 도구가 바뀌었다: 열어 둔 에이전트를 닫아 다음 지시부터 새 도구로 연다 */
export function registerAgentMcp(app: FastifyInstance, store: McpStore, changed: (envs: readonly ChatEnv[]) => void, relay?: McpRelay): void {
  const remote = (req: FastifyRequest) => (relay && req.headers[DEVICE_KEY_HEADER] === undefined ? relay.remote() : null)
  const ask = async (cfg: ServerConfig, path: string, init?: { method: string; body?: unknown }): Promise<C.AgentMcpList> => {
    let raw: unknown
    try { raw = await askServer(cfg, path, init ?? {}, relay?.fetch) } catch (e) { throw new WorkbenchError(e instanceof ServerRefused ? 409 : 503, e instanceof Error ? e.message : String(e)) }
    return C.AgentMcpList.parse(knownOnly(C.AgentMcpList, raw))
  }
  const fromServer = async (...to: Parameters<typeof ask>): Promise<C.AgentMcpList> => {
    const got = await ask(...to)
    return { ...got, servers: got.servers.map((s) => ({ ...s, envs: s.envs ?? oldEnvs(s.use) })), place: { server: serverName(to[0]) } }
  }
  const envsNow = (name: string) => store.list().find((s) => s.name === name)?.envs ?? []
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
    changed(envsNow(b.name))
    return here()
  })
  app.put<{ Params: { name: string } }>('/api/mcp-servers/:name', replies(C.AgentMcpList), async (req): Promise<C.AgentMcpList> => {
    userOnly(req)
    const b = parseBody(C.AgentMcpUseBody, req.body)
    const cfg = remote(req)
    const { name } = req.params
    if (cfg) {
      // 환경을 모르는 앞 버전의 서버는 이 몸을 받지 못한다. 옛 값으로 바꿔 보내면 다른 환경까지 바뀌므로 보내지 않는다
      if ('env' in b && (await ask(cfg, '/api/mcp-servers')).servers.some((s) => s.name === name && !s.envs)) throw new WorkbenchError(409, t(`서버(${serverName(cfg)})의 앱이 옛 버전이라 환경마다 고르지 못합니다. 서버의 앱을 업데이트해 주세요`, `The app on the server (${serverName(cfg)}) is an older version that cannot choose per environment. Update the app on the server`))
      return fromServer(cfg, `/api/mcp-servers/${encodeURIComponent(name)}`, { method: 'PUT', body: b })
    }
    const was = envsNow(name)
    const envs = 'env' in b ? CHAT_ENVS.filter((e) => e === b.env ? b.on : was.includes(e)) : envsFromUse(b.use)
    store.setEnvs(name, envs)
    changed(CHAT_ENVS.filter((e) => was.includes(e) !== envs.includes(e)))
    return here()
  })
  app.delete<{ Params: { name: string } }>('/api/mcp-servers/:name', replies(C.AgentMcpList), async (req): Promise<C.AgentMcpList> => {
    userOnly(req)
    const cfg = remote(req)
    if (cfg) return fromServer(cfg, `/api/mcp-servers/${encodeURIComponent(req.params.name)}`, { method: 'DELETE' })
    const was = envsNow(req.params.name)
    store.remove(req.params.name)
    changed(was)
    return here()
  })
}
