/**
 * 앱 밖 에이전트의 접속 (명세 195 PR 1, 설정 › 에이전트 › 에이전트 도구와 연결): 에이전트마다 MCP 접속을 받거나 막는다. 처음에는 모두 받는다.
 * - 앱 밖 입구(mcp.ts startStdio)만 요청에 OUTSIDE_HEADER를 붙인다. 앱 안 대화의 도구와 화면의 요청에는 없어, 막아도 그대로다.
 * - 막은 에이전트의 표시 붙은 요청은 모두 거절한다. 서버를 부르지 않는 도구(rules의 일부)도 있어, 입구는 도구마다 먼저 OUTSIDE_CHECK를 부른다.
 * - 이름은 에이전트가 스스로 밝힌 것이다. 이름을 속이거나 표시를 떼는 프로그램은 막지 못한다.
 * - 막은 것은 이 컴퓨터의 설정 폴더 outside-access.json에만 둔다. 에이전트 설정의 등록은 지우지 않는다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { FastifyInstance } from 'fastify'
import { OutsideKey } from '@rw/core/contract/setup'
import { noteAgentCall, outsideSeen } from './agentSeen.js'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

/** 앱 밖 입구가 붙이는 머리. 값은 에이전트가 밝힌 이름(encodeURIComponent) */
export const OUTSIDE_HEADER = 'x-rw-outside'
/** 도구를 돌리기 전에 입구가 부르는 주소. 막혔으면 다른 요청처럼 403이다 */
export const OUTSIDE_CHECK = '/api/outside/access'

export const outsideName = (clientName: string | undefined): string => encodeURIComponent((clientName ?? '').trim().slice(0, 80)) || 'unknown'

/** 밝힌 이름이 설정의 어느 줄인가. Claude Code는 claude-code, Claude 앱은 그 밖의 claude(claude-ai 등)다 */
export function outsideKeyOf(header: string): OutsideKey {
  let name = header
  try { name = decodeURIComponent(header) } catch { /* 깨진 값은 그대로 본다 */ }
  // Grok은 「grok-shell-<등록한 이름>」으로 밝힌다: 등록한 이름에 다른 에이전트의 이름이 있어도 Grok이다
  if (/^grok/i.test(name)) return 'grok'
  if (/claude[-_ ]?code/i.test(name)) return 'claude-code'
  if (/claude/i.test(name)) return 'claude-desktop'
  if (/codex/i.test(name)) return 'codex'
  if (/antigravity/i.test(name)) return 'antigravity'
  return 'other'
}

const FILE = 'outside-access.json'
/** chats = 사용자가 켠 것. 'read'는 대화 읽기만이다: 중앙에 말하기(PR 3)는 읽기를 켠 것으로 저절로 켜지지 않는다 */
const Saved = z.object({ blocked: z.array(OutsideKey), chats: z.literal('read').optional().catch(undefined) })
type Saved = z.infer<typeof Saved>
/** 파일이 없으면 아무도 막지 않은 것, 있는데 읽지 못하면 null */
function saved(configDir: string): Saved | null {
  try { return Saved.parse(JSON.parse(fs.readFileSync(path.join(configDir, FILE), 'utf8'))) } catch (e) {
    return e instanceof Error && 'code' in e && e.code === 'ENOENT' ? { blocked: [] } : null
  }
}
function save(configDir: string, s: Saved): void {
  fs.mkdirSync(configDir, { recursive: true })
  writeAtomic(path.join(configDir, FILE), `${JSON.stringify(s)}\n`)
}

/** 막은 에이전트. 막은 것을 읽지 못하면 모두 막은 것으로 본다 (막아 둔 것이 저절로 풀리지 않게) */
export const blockedOutside = (configDir: string): ReadonlySet<OutsideKey> => new Set(saved(configDir)?.blocked ?? OutsideKey.options)

export function setOutsideAccess(configDir: string, key: OutsideKey, allowed: boolean): void {
  const next = new Set(blockedOutside(configDir))
  if (allowed) next.delete(key)
  else next.add(key)
  save(configDir, { ...saved(configDir), blocked: OutsideKey.options.filter((k) => next.has(k)) })
}

/** 앱 밖 에이전트가 대화를 읽어도 되나. 처음에는, 그리고 파일을 읽지 못하면 아니다 */
export const outsideChatsOn = (configDir: string): boolean => saved(configDir)?.chats === 'read'
export const setOutsideChats = (configDir: string, on: boolean): void => save(configDir, { blocked: [...blockedOutside(configDir)], ...(on && { chats: 'read' }) })

/** 앱 밖 입구의 요청이면 그 줄의 이름 (아니면 undefined). 막은 에이전트면 403 */
export function outsideCaller(configDir: string, header: string | string[] | undefined): OutsideKey | undefined {
  if (header === undefined) return undefined
  const key = outsideKeyOf(String(header))
  if (blockedOutside(configDir).has(key)) throw new WorkbenchError(403, t('사용자가 앱에서 이 에이전트의 접속을 막았습니다. 다시 시도하지 말고 사용자에게 알리세요 (설정 › 에이전트 › 에이전트 도구와 연결)', 'The user blocked this agent from the app. Do not retry; tell the user (Settings › Agents › Agent tools and connections)'))
  return key
}

/** 모든 요청에서: 에이전트가 부른 때를 적고(설정의 「연결」), 막은 앱 밖 에이전트의 요청은 여기서 끝낸다 */
export function watchAgents(app: FastifyInstance, configDir: string): void {
  app.addHook('onRequest', async (req) => {
    const key = outsideCaller(configDir, req.headers[OUTSIDE_HEADER]), agent = req.headers['x-rw-agent']
    if (typeof agent === 'string' && agent) noteAgentCall(configDir, agent)
    if (key) noteAgentCall(configDir, outsideSeen(key))
  })
}

const Refused = z.object({ error: z.string() })
/** 앱 밖 입구의 도구를 모두 감싼다: 막혔으면 어느 도구도 돌리지 않는다. 서버가 꺼졌거나 이 주소를 모르는 옛 서버면 도구가 스스로 알린다 */
export function guardTools(server: McpServer, ask: () => Promise<Response>): void {
  const register = server.registerTool.bind(server)
  Reflect.set(server, 'registerTool', (name: string, config: object, run: (...a: unknown[]) => unknown) => Reflect.apply(register, undefined, [name, config, async (...a: unknown[]) => {
    const r = await ask().catch(() => undefined)
    if (r?.status !== 403) return run(...a)
    const why = Refused.safeParse(await r.json().catch(() => null))
    return { content: [{ type: 'text', text: why.success ? why.data.error : 'The user blocked this agent from the app. Do not retry; tell the user.' }], isError: true }
  }]))
}
