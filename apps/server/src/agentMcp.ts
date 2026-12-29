/**
 * 대화가 쓰는 바깥 MCP 서버 (설정 › 에이전트 › 에이전트 도구와 연결 › 대화가 쓰는 도구, 12/2 시안 「에이전트 설정 탭 넷」 4절).
 * - 목록: 이 컴퓨터의 Claude Code 사용자 범위 MCP 서버(~/.claude.json mcpServers, agentExtras.ts userConnectors). 앱 대화는 전부터 이것을 붙였다.
 * - 더하기 · 빼기: 그 파일을 앱이 직접 고치지 않고 `claude mcp add|remove --scope user`를 부른다 (Claude Code가 그 파일을 함께 쓰므로).
 *   열쇠는 명령이면 환경 변수(-e), 주소면 머리(--header)로 넘겨 Claude Code의 설정에 남는다(이 컴퓨터에만). 앱은 열쇠를 따로 두지 않고 화면에는 이름만 보낸다.
 * - 쓰는 환경 (명세 138): 이 컴퓨터의 앱 설정 폴더 agent-mcp.json의 envs. 적지 않은 서버는 프로젝트와 라이브러리 · 앱 개발이 쓰고 중앙은 쓰지 않는다.
 *   파일이나 값을 읽지 못하면 모두 끈다. 옛 값 use(쓰는 대화의 종류)는 지우지 않는다: 앞 버전이 읽는다. Claude 대화에만 붙는다(Codex · Gemini · 더한 에이전트는 앱 도구만).
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { CHAT_ENVS, envOf, type ChatEnv } from '@rw/core'
import { McpUse, type AgentMcpAddBody, type AgentMcpServer } from '@rw/core/contract/agentMcp'
import { claudeEnv } from './ask.js'
import { userConnectors } from './agentExtras.js'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const USE_FILE = 'agent-mcp.json'

/** 적지 않은 서버를 쓰는 환경 */
const START: readonly ChatEnv[] = ['project', 'app']

/** 옛 「쓰는 대화」를 쓰는 환경으로. 그 환경의 모든 대화가 쓰던 서버만 켠다: 「앱 고치기」는 피드백 대화가, 「하위 대화」 · 「기록」은 나머지 대화가 쓰지 않았다. 중앙은 늘 끈다 */
export const envsFromUse = (u: McpUse): ChatEnv[] => (u === 'all' ? [...START] : u === 'project' ? ['project'] : [])
/** 앞 버전이 읽을 값: 고른 환경보다 넓지 않은 한 가지 */
export const useFromEnvs = (envs: readonly ChatEnv[]): McpUse =>
  CHAT_ENVS.every((e) => envs.includes(e)) ? 'all' : (['project', 'app', 'central'] as const).find((e) => envs.includes(e)) ?? 'off'

/** 읽은 값. closed = 파일을 읽지 못했다: 적지 않은 서버도 모두 끈다. use = 앞 버전이 읽는 값 */
interface Picks { envs: Map<string, ChatEnv[]>; use: Map<string, McpUse>; closed: boolean }
const entries = (v: unknown): [string, unknown][] | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : undefined)

export function mcpPicks(configDir: string): Picks {
  const none = (closed: boolean): Picks => ({ envs: new Map(), use: new Map(), closed })
  let text: string
  try { text = fs.readFileSync(path.join(configDir, USE_FILE), 'utf8') } catch (e) { return none(!(e instanceof Error && 'code' in e && e.code === 'ENOENT')) }
  let top: Map<string, unknown>
  try { top = new Map(entries(JSON.parse(text))) } catch { return none(true) }
  const old = entries(top.get('use')), envs = entries(top.get('envs'))
  if (top.has('envs') ? !envs : !old) return none(true)
  const use = new Map((old ?? []).map(([name, v]) => { const got = McpUse.safeParse(v); return [name, got.success ? got.data : 'off'] as const }))
  return {
    envs: envs ? new Map(envs.map(([name, v]) => [name, CHAT_ENVS.filter((e) => Array.isArray(v) && v.includes(e))])) : new Map([...use].map(([name, u]) => [name, envsFromUse(u)])),
    use, closed: false,
  }
}
export const envsOf = (p: Pick<Picks, 'envs' | 'closed'>, name: string): readonly ChatEnv[] => p.envs.get(name) ?? (p.closed ? [] : START)

/** 서버 하나의 쓰는 환경을 적는다 (null = 지움). known = 지금 있는 서버: 읽지 못한 파일을 새로 적을 때, 고르지 않은 서버가 켜지지 않게 끔으로 적는다 */
function writeEnvs(configDir: string, name: string, envs: readonly ChatEnv[] | null, known: string[]): void {
  const p = mcpPicks(configDir)
  if (p.closed) for (const n of known) { p.envs.set(n, []); p.use.set(n, 'off') }
  if (envs) { p.envs.set(name, [...envs]); p.use.set(name, useFromEnvs(envs)) } else { p.envs.delete(name); p.use.delete(name) }
  fs.mkdirSync(configDir, { recursive: true })
  writeAtomic(path.join(configDir, USE_FILE), `${JSON.stringify({ envs: Object.fromEntries(p.envs), use: Object.fromEntries(p.use) }, null, 2)}\n`)
}

type Raw = Record<string, unknown>
const names = (v: unknown): string[] => (v && typeof v === 'object' ? Object.keys(v) : [])

/** 화면에 보낼 한 줄: 명령은 첫 낱말, 주소는 호스트, 열쇠는 이름만 */
export function serverRow(name: string, c: Raw, envs: readonly ChatEnv[]): AgentMcpServer {
  const url = typeof c.url === 'string' ? c.url : undefined
  const type = c.type === 'http' || c.type === 'sse' ? c.type : url ? 'http' : 'stdio'
  let where = typeof c.command === 'string' ? path.basename(c.command) : ''
  if (url) { try { where = new URL(url).host } catch { where = '' } }
  return { name, type, where, keys: [...names(c.env), ...names(c.headers)], use: START.every((e) => envs.includes(e)) ? 'all' : useFromEnvs(envs), envs: [...envs] }
}

/**
 * 명령 줄을 낱말로. 따옴표 안의 빈칸은 한 낱말이고, 낱말 가운데에서 연 따옴표도 그렇다(--dir="/My Folder", 12/27: 전에는 두 낱말로 잘렸다).
 * 짝이 없는 따옴표와 역슬래시(Windows 경로)는 글자 그대로. 셸을 거치지 않고 Claude Code에 인자로 넘긴다
 */
export function splitCommand(line: string): string[] {
  return (line.match(/(?:"[^"]*"|'[^']*'|\S)+/g) ?? []).map((w) => w.replace(/"([^"]*)"|'([^']*)'/g, (_, a?: string, b?: string) => a ?? b ?? ''))
}

/** `claude mcp add`에 넘길 인자 */
export function addArgs(b: AgentMcpAddBody & { keys: { name: string; value: string }[] }): string[] {
  if (b.url) return ['mcp', 'add', '--scope', 'user', '--transport', 'http', b.name, b.url, ...b.keys.flatMap((k) => ['--header', `${k.name}: ${k.value}`])]
  return ['mcp', 'add', '--scope', 'user', b.name, ...b.keys.flatMap((k) => ['-e', `${k.name}=${k.value}`]), '--', ...splitCommand(b.command ?? '')]
}

export interface McpStore {
  list(): AgentMcpServer[]
  canEdit(): boolean
  add(b: AgentMcpAddBody & { keys: { name: string; value: string }[]; use: McpUse }): void
  remove(name: string): void
  setEnvs(name: string, envs: readonly ChatEnv[]): void
  /** 그 대화(rid)의 환경이 쓰는 서버인가 (agentRunner.ts가 서버마다 묻는다) */
  allowed(name: string, rid: string): boolean
}

/** 이 컴퓨터의 Claude Code 설정을 읽고 고치는 것. reserved = 앱 MCP의 이름(겹치면 뺌), cli = claude 실행 파일 */
export function claudeMcpStore(configDir: string, reserved: string, cli: () => string | undefined): McpStore {
  const run = (args: string[]) => {
    const bin = cli()
    if (!bin) throw new WorkbenchError(409, t('이 컴퓨터에 Claude Code가 없어 MCP 서버를 더하거나 빼지 못합니다', 'Claude Code is not on this computer, so MCP servers cannot be added or removed'))
    const r = spawnSync(bin, args, { encoding: 'utf8', timeout: 20_000, env: claudeEnv(), windowsHide: true })
    if (r.status !== 0) throw new WorkbenchError(400, (r.stderr || r.stdout || '').trim().split('\n').slice(-3).join(' ') || t('Claude Code가 받지 않았습니다', 'Claude Code did not accept it'))
  }
  const servers = () => userConnectors(reserved)
  return {
    list: () => { const p = mcpPicks(configDir); return Object.entries(servers()).map(([n, c]) => serverRow(n, c, envsOf(p, n))) },
    canEdit: () => !!cli(),
    add: (b) => {
      if (b.name === reserved || servers()[b.name]) throw new WorkbenchError(409, t(`같은 이름의 MCP 서버가 있습니다: ${b.name}`, `An MCP server with this name exists: ${b.name}`))
      run(addArgs(b))
      writeEnvs(configDir, b.name, envsFromUse(b.use), Object.keys(servers()))
    },
    remove: (name) => {
      if (!servers()[name]) throw new WorkbenchError(404, t(`MCP 서버가 없습니다: ${name}`, `No such MCP server: ${name}`))
      run(['mcp', 'remove', '--scope', 'user', name])
      writeEnvs(configDir, name, null, Object.keys(servers()))
    },
    setEnvs: (name, envs) => {
      if (!servers()[name]) throw new WorkbenchError(404, t(`MCP 서버가 없습니다: ${name}`, `No such MCP server: ${name}`))
      writeEnvs(configDir, name, envs, Object.keys(servers()))
    },
    allowed: (name, rid) => envsOf(mcpPicks(configDir), name).includes(envOf(rid)),
  }
}

/** 예제 모드 · 시험: 이 컴퓨터의 실제 설정을 보지도 고치지도 않는다 (그림에 보일 서버 하나) */
export function sampleMcpStore(): McpStore {
  const rows = new Map<string, Raw>([['github', { command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'], env: { GITHUB_TOKEN: 'x' } }]])
  const envs = new Map<string, readonly ChatEnv[]>([['github', ['app']]])
  const of = (name: string) => envs.get(name) ?? START
  const has = (name: string) => { if (!rows.has(name)) throw new WorkbenchError(404, t(`MCP 서버가 없습니다: ${name}`, `No such MCP server: ${name}`)) }
  return {
    list: () => [...rows].map(([n, c]) => serverRow(n, c, of(n))),
    canEdit: () => true,
    add: (b) => {
      if (rows.has(b.name)) throw new WorkbenchError(409, t(`같은 이름의 MCP 서버가 있습니다: ${b.name}`, `An MCP server with this name exists: ${b.name}`))
      const keys = Object.fromEntries(b.keys.map((k) => [k.name, 'x']))
      rows.set(b.name, b.url ? { type: 'http', url: b.url, headers: keys } : { command: splitCommand(b.command ?? '')[0] ?? '', env: keys })
      envs.set(b.name, envsFromUse(b.use))
    },
    remove: (name) => { has(name); rows.delete(name); envs.delete(name) },
    setEnvs: (name, v) => { has(name); envs.set(name, v) },
    allowed: (name, rid) => of(name).includes(envOf(rid)),
  }
}
