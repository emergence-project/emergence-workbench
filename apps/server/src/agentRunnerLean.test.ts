// 실행기가 Lean 꾸러미 폴더를 쓰는 연구 대화에만 주는가 (12/23 명세 125): 격리에 넘기는 폴더와 셸의 RW_LEAN_DIR.
// SDK · 격리 만들기 · 커넥터 · 지출 기록은 가짜로 바꾸고, 폴더를 정하는 코드(leanDirFor)는 진짜를 쓴다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const seen = vi.hoisted(() => ({ env: undefined as Record<string, string> | undefined, leanDir: undefined as string | undefined, boxed: true }))
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: (o: { options?: { env?: Record<string, string> } }) => (seen.env = o.options?.env, {
    async *[Symbol.asyncIterator]() { yield { type: 'result', subtype: 'success', is_error: false, duration_ms: 1, usage: {}, modelUsage: {} } },
    setMaxThinkingTokens: async () => undefined,
    interrupt: async () => undefined,
    stopTask: async () => undefined,
    close: () => undefined,
  }),
}))
vi.mock('./agentSandbox.js', async (load) => ({
  ...await load<typeof import('./agentSandbox.js')>(),
  readRules: () => [],
  sandboxForRun: async (_input: unknown, _config: string, _session?: string, leanDir?: string) => { seen.leanDir = leanDir; return seen.boxed ? { enabled: true } : undefined },
}))
vi.mock('./agentExtras.js', () => ({ userConnectors: () => ({}), skillsPluginDir: () => null }))
vi.mock('./agentSpend.js', () => ({ noteClaudeSpend: () => undefined }))

const { claudeAgentRunner } = await import('./agentRunner.js')

describe.skipIf(process.platform === 'win32')('실행기의 Lean 꾸러미 폴더', () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-runner-lean-')))
  const config = path.join(tmp, 'config'), pins = path.join(config, 'lean-repos.json')
  afterAll(() => { vi.unstubAllEnvs(); fs.rmSync(tmp, { recursive: true, force: true }) })
  beforeEach(() => {
    // 이 컴퓨터의 진짜 설정 폴더 · 캐시에 적지 않게
    vi.stubEnv('RW_CONFIG_DIR', config); vi.stubEnv('RW_AGENT_CACHE_DIR', path.join(tmp, 'cache'))
    fs.rmSync(config, { recursive: true, force: true }); fs.mkdirSync(config)
    seen.env = undefined; seen.leanDir = undefined; seen.boxed = true
  })
  const run = async (over: object) => {
    const start = claudeAgentRunner(() => new McpServer({ name: 'fake', version: '0' }))
    for await (const _ of start({ prompt: 'hi', mode: 'ask', model: 'opus', effort: 'medium', cwd: tmp, extraDirs: [], brief: '', write: 'notes', canUseTool: async () => ({ allow: true }), signal: new AbortController().signal, ...over })) { /* 끝까지 */ }
    expect(seen.env).toBeDefined()
  }
  /** 쓰는 연구 대화를 열어 받은 폴더. 격리의 쓰기 허용과 RW_LEAN_DIR 은 늘 같다 */
  const open = async (cwd: string): Promise<string> => {
    await run({ cwd })
    expect(seen.leanDir).toBeDefined()
    expect(seen.env!.RW_LEAN_DIR).toBe(seen.leanDir)
    expect(seen.env!.MATHLIB_CACHE_DIR).toBe(path.join(seen.leanDir!, 'mathlib-cache'))
    return seen.leanDir!
  }
  const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd, stdio: 'pipe' })
  let n = 0
  const repo = () => { const d = path.join(tmp, `r${++n}`, 'main'); fs.mkdirSync(d, { recursive: true }); git(d, 'init', '-q'); git(d, 'commit', '-q', '--allow-empty', '-m', 'x'); return d }
  const worktree = (main: string) => { const d = path.join(path.dirname(main), 'wt'); git(main, 'worktree', 'add', '-q', '--detach', d); return d }
  /** 폴더는 두고 안만 비운다 (inode 가 그대로다) */
  const empty = (d: string) => { for (const f of fs.readdirSync(d)) fs.rmSync(path.join(d, f), { recursive: true }) }

  it('쓰는 연구 대화: 다시 열어도 같은 폴더를 격리와 RW_LEAN_DIR로 넘긴다 (본 폴더 · worktree)', async () => {
    const main = repo(), wt = worktree(main), a = await open(main), b = await open(wt)
    expect(path.basename(a)).toContain('main')
    expect(b).not.toBe(a)
    expect(await open(main)).toBe(a)
    expect(await open(wt)).toBe(b)
  })

  it.each<[string, () => void]>([
    ['없음', () => fs.rmSync(pins)],
    ['깨짐', () => fs.writeFileSync(pins, '{"a":')],
    ['다른 꼴', () => fs.writeFileSync(pins, '[]')],
    ['옛 형식 (경로만)', () => fs.writeFileSync(pins, JSON.stringify(Object.fromEntries(Object.keys(JSON.parse(fs.readFileSync(pins, 'utf8'))).map((k) => [k, k]))))],
  ])('기록이 %s이면 있던 폴더를 주지 않고 새 폴더를 만든다', async (_name, lose) => {
    const main = repo(), a = await open(main)
    lose()
    const b = await open(main)
    expect(b).not.toBe(a)
    expect(await open(main)).toBe(b)
  })

  it('기록이 없고, 본체에 남은 등록에 맞춰 .git 을 꾸며도 본체의 폴더를 주지 않는다', async () => {
    const main = repo(), wt = worktree(main), before = [await open(main), await open(wt)]
    fs.rmSync(wt, { recursive: true }); fs.mkdirSync(wt)
    fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${path.join(main, '.git', 'worktrees', 'wt')}\n`)
    fs.rmSync(pins)
    const now = await open(main), forged = await open(wt)
    expect([...before, now]).not.toContain(forged)
  })

  it.each<[string, (d: string) => void]>([
    ['git init', (d) => { git(d, 'init', '-q') }],
    ['git clone', (d) => { git(d, 'clone', '-q', repo(), '.') }],
  ])('본 폴더는 두고 안만 다른 저장소로 바꾸면(%s) 앞 저장소의 폴더를 주지 않는다', async (_name, fill) => {
    const main = repo(), a = await open(main), ino = fs.statSync(main).ino
    empty(main); fill(main)
    expect(fs.statSync(main).ino).toBe(ino)
    const b = await open(main)
    expect(b).not.toBe(a)
    expect(await open(main)).toBe(b)
  })

  it('worktree 를 지운 자리에 다른 저장소를 두거나 .git 을 꾸미면, 앞 저장소의 폴더를 주지 않는다', async () => {
    const main = repo(), wt = worktree(main), a = await open(main), b = await open(wt)
    fs.rmSync(wt, { recursive: true }); fs.mkdirSync(wt); git(wt, 'init', '-q')
    const c = await open(wt)
    expect([a, b]).not.toContain(c)
    fs.rmSync(path.join(wt, '.git'), { recursive: true })
    fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${path.join(main, '.git', 'worktrees', 'wt')}\n`)
    expect([a, b]).not.toContain(await open(wt))
    expect(await open(main)).toBe(a)
  })

  it('본 폴더를 지우고 같은 경로에 다른 저장소를 두면 새 폴더다', async () => {
    const main = repo(), a = await open(main)
    fs.rmSync(main, { recursive: true }); fs.mkdirSync(main); git(main, 'init', '-q')
    expect(await open(main)).not.toBe(a)
  })

  it.each([['읽기 전용', { write: 'read' }], ['중앙', { central: true }], ['앱 고치기', { appChat: 'c1' }]])('%s 대화에는 주지 않는다', async (_name, over) => {
    await run({ cwd: repo(), ...over })
    expect(seen.leanDir).toBeUndefined()
    expect(seen.env).not.toHaveProperty('RW_LEAN_DIR')
  })

  it('격리가 걸리지 않으면 RW_LEAN_DIR을 주지 않는다', async () => {
    seen.boxed = false
    await run({ cwd: repo() })
    expect(seen.leanDir).toBeDefined()
    expect(seen.env).not.toHaveProperty('RW_LEAN_DIR')
  })
})
