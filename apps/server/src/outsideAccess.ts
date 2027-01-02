/**
 * 앱 밖 에이전트의 접속과 권한 (명세 195, 설정 › 에이전트 › 에이전트 도구와 연결): 전체 스위치 하나와 회사별 권한.
 * - 앱 밖 입구(mcp.ts startStdio)만 요청에 OUTSIDE_HEADER를 붙인다. 앱 안 대화의 도구와 화면의 요청에는 없어, 막아도 그대로다.
 * - 권한은 서버가 요청마다 본다 (outsideGuard.ts). 서버를 부르지 않는 도구(rules의 일부)도 있어, 입구는 도구마다 먼저 OUTSIDE_CHECK를 부른다.
 * - 이름은 에이전트가 스스로 밝힌 것이다. 이름을 속이거나 표시를 떼는 프로그램은 막지 못한다.
 * - 권한은 이 컴퓨터의 설정 폴더 outside-access.json에만 둔다. 에이전트 설정의 등록은 지우지 않는다.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { COMPANY_OF, OutsideCompany, OutsideKey, OutsidePerms } from '@rw/core/contract/outside'
import { agentSeen, outsideSeen } from './agentSeen.js'
import { writeAtomic } from './fsutil.js'

/** 앱 밖 입구가 붙이는 머리. 값은 에이전트가 밝힌 이름(encodeURIComponent) */
export const OUTSIDE_HEADER = 'x-rw-outside'
/** 어느 도구의 몇 번째 부름인가 「도구;id」: 한 번 부른 것의 요청 여럿을 이력 한 줄로 모은다 */
export const TOOL_HEADER = 'x-rw-tool'
/** 도구를 돌리기 전에 입구가 부르는 주소. 막혔으면 다른 요청처럼 403이다 */
export const OUTSIDE_CHECK = '/api/outside/access'

export const outsideName = (clientName: string | undefined): string => encodeURIComponent((clientName ?? '').trim().slice(0, 80)) || 'unknown'
export function shownName(header: string): string { try { return decodeURIComponent(header) } catch { return header } }

/** 밝힌 이름이 어느 에이전트인가. Claude Code는 claude-code, Claude 앱은 그 밖의 claude(claude-ai 등)다 */
export function outsideKeyOf(header: string): OutsideKey {
  const name = shownName(header)
  // Grok은 「grok-shell-<등록한 이름>」으로 밝힌다: 등록한 이름에 다른 에이전트의 이름이 있어도 Grok이다
  if (/^grok/i.test(name)) return 'grok'
  if (/claude[-_ ]?code/i.test(name)) return 'claude-code'
  if (/claude/i.test(name)) return 'claude-desktop'
  if (/codex/i.test(name)) return 'codex'
  if (/antigravity/i.test(name)) return 'antigravity'
  return 'other'
}

const FILE = 'outside-access.json'
/** PR 2에서 저장한 파일에는 say가 없다: 끈 것으로 읽는다 */
const Saved = OutsidePerms.extend({ say: z.boolean().default(false) })
const Policy = z.object({ v: z.literal(2), on: z.boolean(), companies: z.object({ anthropic: Saved, openai: Saved, google: Saved, xai: Saved, other: Saved }).strict() }).strict()
export type Policy = z.infer<typeof Policy>
/** PR 1의 모양: 막은 에이전트 */
const Old = z.object({ blocked: z.array(OutsideKey) })
const each = (f: (c: OutsideCompany) => OutsidePerms): Policy['companies'] => ({ anthropic: f('anthropic'), openai: f('openai'), google: f('google'), xai: f('xai'), other: f('other') })
const CLOSED: OutsidePerms = { allowed: false, projects: false, library: false, chats: false, write: false, say: false, scope: null }

/**
 * 처음 값 (명세 195 4절): 전에 접속한 회사는 하던 대로(읽기와 쓰기), 새 회사는 프로젝트와 라이브러리 읽기만. 대화는 모두 끈다.
 * 에이전트 하나라도 막아 둔 회사는 막는다
 */
function first(configDir: string, blocked: readonly OutsideKey[]): Policy {
  const seen = agentSeen(configDir)
  const keys = (c: OutsideCompany) => OutsideKey.options.filter((k) => COMPANY_OF[k] === c)
  return { v: 2, on: true, companies: each((c) => ({ allowed: !keys(c).some((k) => blocked.includes(k)), projects: true, library: true, chats: false, write: keys(c).some((k) => !!(seen[outsideSeen(k)] ?? seen[k])), say: false, scope: null })) }
}

function load(configDir: string): { policy: Policy; saved: boolean } {
  let raw: string
  try { raw = fs.readFileSync(path.join(configDir, FILE), 'utf8') } catch (e) {
    if (e instanceof Error && 'code' in e && e.code === 'ENOENT') return { policy: first(configDir, []), saved: false }
    return { policy: { v: 2, on: false, companies: each(() => CLOSED) }, saved: true }
  }
  try {
    const v: unknown = JSON.parse(raw), now = Policy.safeParse(v)
    return now.success ? { policy: now.data, saved: true } : { policy: first(configDir, Old.parse(v).blocked), saved: false }
  } catch { return { policy: { v: 2, on: false, companies: each(() => CLOSED) }, saved: true } }
}

/** 지금의 권한. 읽지 못하는 파일이면 모두 막은 것으로 본다 (막아 둔 것이 저절로 풀리지 않게) */
export const outsidePolicy = (configDir: string): Policy => load(configDir).policy
function save(configDir: string, p: Policy): void {
  fs.mkdirSync(configDir, { recursive: true })
  writeAtomic(path.join(configDir, FILE), `${JSON.stringify(p)}\n`)
}
/** 처음 값을 적어 둔다. 에이전트가 부른 때를 적기 전에 부른다: 새 회사가 부르자마자 「전에 접속한 회사」가 되지 않게 */
export function keepFirst(configDir: string): void {
  const l = load(configDir)
  if (!l.saved) try { save(configDir, l.policy) } catch { /* 설정 폴더에 못 쓰면 다음에 다시 */ }
}
export function setOutsideOn(configDir: string, on: boolean): void { save(configDir, { ...outsidePolicy(configDir), on }) }
export function setOutsidePerms(configDir: string, company: OutsideCompany, change: Partial<OutsidePerms>): void {
  const p = outsidePolicy(configDir)
  save(configDir, { ...p, companies: { ...p.companies, [company]: { ...p.companies[company], ...change } } })
}
/** 접속을 받는 회사의 권한. 막았으면 null */
export function permsOf(configDir: string, company: OutsideCompany): OutsidePerms | null {
  const p = outsidePolicy(configDir), c = p.companies[company]
  return p.on && c.allowed ? c : null
}

/** 이 회사의 에이전트가 지금 중앙에 말할 수 있나. 답은 중앙의 대화에서 읽으므로 그 대화를 읽을 수 있어야 한다 */
export function maySay(configDir: string, company: OutsideCompany): boolean {
  const p = permsOf(configDir, company)
  return !!p && p.chats && p.say && p.scope === null
}

const calling = new AsyncLocalStorage<string>()
/** 지금 도는 도구의 TOOL_HEADER */
export const toolHeader = (): Record<string, string> => { const c = calling.getStore(); return c ? { [TOOL_HEADER]: c } : {} }

const Refused = z.object({ error: z.string() })
/** 앱 밖 입구의 도구를 모두 감싼다: 막혔으면 어느 도구도 돌리지 않는다. 서버가 꺼졌거나 이 주소를 모르는 옛 서버면 도구가 스스로 알린다 */
export function guardTools(server: McpServer, ask: () => Promise<Response>): void {
  const register = server.registerTool.bind(server)
  Reflect.set(server, 'registerTool', (name: string, config: object, run: (...a: unknown[]) => unknown) => Reflect.apply(register, undefined, [name, config, (...a: unknown[]) => calling.run(`${name};${randomUUID()}`, async () => {
    const r = await ask().catch(() => undefined)
    if (r?.status !== 403) return run(...a)
    const why = Refused.safeParse(await r.json().catch(() => null))
    return { content: [{ type: 'text', text: why.success ? why.data.error : 'The user blocked this agent from the app. Do not retry; tell the user.' }], isError: true }
  })]))
}
