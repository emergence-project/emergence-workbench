// 대화가 쓰는 바깥 MCP 서버 (12/2, agentMcp.ts): 쓰는 환경 · 옛 값 옮기기 · 화면에 보낼 줄 · claude mcp add 인자 · 이 컴퓨터 설정 읽고 쓰기
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CHAT_ENVS, CONV_KINDS, convKindOf, envOf, kindVia, type KindChat } from '@rw/core'
import type { McpUse } from '@rw/core/contract/agentMcp'
import { addArgs, claudeMcpStore, envsFromUse, envsOf, mcpPicks, serverRow, splitCommand, useFromEnvs } from './agentMcp.js'

/** 이 변경 전의 규칙 (main f70b24342의 connectorAllowed): 옮긴 값이 넓어지지 않는지 견준다 */
function oldAllowed(u: McpUse | undefined, chat: KindChat): boolean {
  if (u === undefined || u === 'all' || u === 'off') return u !== 'off'
  const kind = convKindOf(chat)
  return u === kind || u === kindVia(kind, chat)
}
/** 대화의 모든 꼴. 피드백 처리 · 검수는 앱 개발에서만 연다 (agentFeedbackTick.ts · plugins/proposals/routes.ts) */
const CHATS: KindChat[] = ['p', '_library', '_app', '_central', '_debate'].flatMap((rid) => [undefined, 'f'].flatMap((feedback) => [undefined, { id: 'q' }].flatMap((record) => [undefined, 'x'].flatMap((parent) => [false, true].map((screen) => ({ rid, screen, ...(feedback && { feedback }), ...(record && { record }), ...(parent && { parent }) })))))).filter((c) => c.rid === '_app' || !(c.feedback || c.screen))
const USES: McpUse[] = ['all', 'off', ...CONV_KINDS]

let home: string
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-mcp-'))
  process.env.RW_CLAUDE_HOME = home
})
afterEach(() => {
  delete process.env.RW_CLAUDE_HOME
  fs.rmSync(home, { recursive: true, force: true })
})

describe('대화가 쓰는 MCP 서버', () => {
  const config = () => path.join(home, 'config')
  const file = () => path.join(config(), 'agent-mcp.json')
  const put = (v: unknown) => { fs.mkdirSync(config(), { recursive: true }); fs.writeFileSync(file(), typeof v === 'string' ? v : JSON.stringify(v)) }
  const claude = (...names: string[]) => fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: Object.fromEntries(names.map((n) => [n, { command: 'npx' }])) }))
  const store = () => claudeMcpStore(config(), 'workbench', () => undefined)
  /** 환경마다 쓰는가: 중앙 · 프로젝트와 라이브러리 · 앱 개발 */
  const table = (name: string) => CHAT_ENVS.map((e) => envsOf(mcpPicks(config()), name).includes(e))

  it('옛 값을 환경으로 옮긴다: 표대로이고, 어느 대화도 전보다 많이 쓰지 않는다', () => {
    //                          중앙   프로젝트 앱 개발
    const want: Record<McpUse, boolean[]> = {
      all: [false, true, true], off: [false, false, false], project: [false, true, false],
      central: [false, false, false], app: [false, false, false], sub: [false, false, false], feedback: [false, false, false], screen: [false, false, false], record: [false, false, false],
    }
    put({ use: Object.fromEntries(USES.map((u) => [`s-${u}`, u])) })
    for (const u of USES) expect(table(`s-${u}`), u).toEqual(want[u])
    expect(table('none')).toEqual(want.all)
    for (const u of [undefined, ...USES]) for (const c of CHATS) if (store().allowed(u ? `s-${u}` : 'none', c.rid)) expect(oldAllowed(u, c), `${u} ${JSON.stringify(c)}`).toBe(true)
    // 파일이 없으면(고른 적 없음) 옛 「모든 대화」와 같다
    fs.rmSync(file()); expect(table('none')).toEqual(want.all)
  })
  it('읽지 못한 값은 끈다: 파일이 깨졌으면 모든 서버를, 한 값이 이상하면 그 서버만', () => {
    for (const bad of ['{', '[]', 'null', '{}', { use: null }, { use: ['x'] }, { envs: null, use: { a: 'all' } }, { envs: [] }]) { put(bad); expect(table('a'), JSON.stringify(bad)).toEqual([false, false, false]) }
    fs.rmSync(file()); fs.mkdirSync(file()); expect(table('a')).toEqual([false, false, false]); fs.rmdirSync(file())
    put({ use: { a: 'everything', b: 'all' } }); expect([table('a'), table('b')]).toEqual([[false, false, false], [false, true, true]])
    put({ envs: { a: 'project', b: ['project', 'later'], constructor: 1 } }); expect([table('a'), table('b'), table('constructor'), table('toString')]).toEqual([[false, false, false], [false, true, false], [false, false, false], [false, true, true]])
    // 깨진 파일에서 하나를 켜도 나머지는 꺼진 채다
    claude('a', 'b'); put('{'); store().setEnvs('a', ['project'])
    expect([table('a'), table('b')]).toEqual([[false, true, false], [false, false, false]])
  })
  it('앞 버전으로 돌아가도 옛 값이 남고, 바꾼 서버는 고른 환경보다 넓지 않다. 앞 버전이 다시 적어도 중앙은 꺼진 채다', () => {
    claude('a', 'b', 'c'); put({ use: { a: 'app', b: 'sub' } })
    const use = (): Record<string, McpUse> => JSON.parse(fs.readFileSync(file(), 'utf8')).use
    store().setEnvs('c', ['project', 'app'])
    expect(use()).toEqual({ a: 'app', b: 'sub', c: 'project' })
    for (let bits = 0; bits < 8; bits++) {
      const envs = CHAT_ENVS.filter((_, i) => bits & (1 << i))
      for (const rid of ['p', '_app', '_central']) if (oldAllowed(useFromEnvs(envs), { rid })) expect(envs).toContain(envOf(rid))
      expect(envsFromUse(useFromEnvs(envs)).every((e) => envs.includes(e))).toBe(true)
    }
    store().setEnvs('c', ['central', 'project', 'app']); expect(use().c).toBe('all'); expect(table('c')).toEqual([true, true, true])
    put({ use: use() }); expect(table('c')).toEqual([false, true, true])
  })
  it('화면에는 명령의 첫 낱말 · 주소의 호스트 · 열쇠 이름만', () => {
    const row = serverRow('gh', { command: '/opt/bin/npx', args: ['-y', 'secret-arg'], env: { GITHUB_TOKEN: 'ghp_secret' } }, ['project', 'app'])
    expect(row).toEqual({ name: 'gh', type: 'stdio', where: 'npx', keys: ['GITHUB_TOKEN'], use: 'all', envs: ['project', 'app'] })
    expect(serverRow('n', { type: 'http', url: 'https://mcp.example.com/x?k=secret', headers: { Authorization: 'Bearer y' } }, ['app'])).toEqual({ name: 'n', type: 'http', where: 'mcp.example.com', keys: ['Authorization'], use: 'app', envs: ['app'] })
    expect(JSON.stringify(row)).not.toContain('secret')
  })
  it('claude mcp add 인자: 명령은 -e와 -- 뒤 낱말, 주소는 --header (셸을 거치지 않음)', () => {
    expect(splitCommand(`npx -y "@scope/pkg name" '$HOME'`)).toEqual(['npx', '-y', '@scope/pkg name', '$HOME'])
    expect(splitCommand(`npx  srv --dir="/My Folder/x" --name='a b'c "" it's C:\\srv\\x.exe`)).toEqual(['npx', 'srv', '--dir=/My Folder/x', '--name=a bc', '', `it's`, 'C:\\srv\\x.exe'])
    expect(splitCommand('  ')).toEqual([])
    expect(addArgs({ name: 'gh', command: 'npx -y pkg', keys: [{ name: 'T', value: 'v; rm -rf /' }] })).toEqual(['mcp', 'add', '--scope', 'user', 'gh', '-e', 'T=v; rm -rf /', '--', 'npx', '-y', 'pkg'])
    expect(addArgs({ name: 'n', url: 'https://x.example/mcp', keys: [{ name: 'Authorization', value: 'Bearer z' }] })).toEqual(['mcp', 'add', '--scope', 'user', '--transport', 'http', 'n', 'https://x.example/mcp', '--header', 'Authorization: Bearer z'])
  })
  it('이 컴퓨터: ~/.claude.json을 읽고, 쓰는 환경은 앱 설정 폴더에, Claude Code가 없으면 더하지 못함', () => {
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { zotero: { command: 'npx', env: { KEY: 's' } }, workbench: { type: 'http', url: 'http://127.0.0.1/mcp' } } }))
    const s = store()
    expect(s.list().map((x) => x.name)).toEqual(['zotero'])
    expect(s.canEdit()).toBe(false)
    s.setEnvs('zotero', ['project'])
    expect(s.list()[0]!.envs).toEqual(['project'])
    expect(['p', '_app', '_central', '_debate'].map((rid) => s.allowed('zotero', rid))).toEqual([true, false, false, false])
    expect(() => s.setEnvs('nope', [])).toThrow()
    expect(() => s.add({ name: 'x', command: 'npx x', keys: [], use: 'all' })).toThrow(/Claude Code/)
    expect(() => s.add({ name: 'zotero', command: 'npx x', keys: [], use: 'all' })).toThrow()
  })
})
