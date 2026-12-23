// 실행기가 Lean 꾸러미 폴더를 쓰는 연구 대화에만 주는가 (12/23 명세 125): 격리에 넘기는 폴더와 셸의 RW_LEAN_DIR.
// SDK · 격리 만들기 · 커넥터 · 지출 기록은 가짜로 바꾸고, 폴더를 정하는 코드(leanRepoOf · leanDirFor)는 진짜를 쓴다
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
  const cwd = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-runner-lean-')))
  const config = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-runner-config-'))
  afterAll(() => { vi.unstubAllEnvs(); for (const d of [cwd, config]) fs.rmSync(d, { recursive: true, force: true }) })
  beforeEach(() => {
    vi.stubEnv('RW_CONFIG_DIR', config) // 이 컴퓨터의 진짜 설정 폴더에 적지 않게
 seen.env = undefined; seen.leanDir = undefined; seen.boxed = true })
  const run = async (over: object) => {
    const start = claudeAgentRunner(() => new McpServer({ name: 'fake', version: '0' }))
    for await (const _ of start({ prompt: 'hi', mode: 'ask', model: 'opus', effort: 'medium', cwd, extraDirs: [], brief: '', write: 'notes', canUseTool: async () => ({ allow: true }), signal: new AbortController().signal, ...over })) { /* 끝까지 */ }
    expect(seen.env).toBeDefined()
  }

  it('쓰는 연구 대화: 같은 폴더를 격리와 RW_LEAN_DIR로 넘긴다', async () => {
    await run({})
    expect(path.basename(seen.leanDir!)).toContain(path.basename(cwd))
    expect(seen.env!.RW_LEAN_DIR).toBe(seen.leanDir)
    expect(seen.env!.MATHLIB_CACHE_DIR).toBe(path.join(seen.leanDir!, 'mathlib-cache'))
  })

  it('worktree 에서 연 대화는 본 폴더의 대화와 같은 폴더를 받는다', async () => {
    const main = path.join(cwd, 'main'), wt = path.join(cwd, 'wt')
    fs.mkdirSync(main)
    const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: main, stdio: 'pipe' })
    git('init', '-q'); git('commit', '-q', '--allow-empty', '-m', 'x'); git('worktree', 'add', '-q', '--detach', wt)
    await run({ cwd: main })
    const first = seen.leanDir
    await run({ cwd: wt })
    expect(first).toBeDefined()
    expect(seen.leanDir).toBe(first)
  })

  it('처음 연 뒤에는 .git 을 보고 다른 저장소로 옮기지 않는다: 나중에 다른 저장소의 worktree 처럼 꾸며도 폴더가 바뀌지 않는다', async () => {
    const mine = path.join(cwd, 'mine'), other = path.join(cwd, 'other'), g = path.join(other, '.git', 'worktrees', 'a')
    fs.mkdirSync(mine); fs.mkdirSync(g, { recursive: true })
    await run({ cwd: mine })
    const first = seen.leanDir
    fs.writeFileSync(path.join(g, 'gitdir'), `${path.join(mine, '.git')}\n`)
    fs.writeFileSync(path.join(mine, '.git'), `gitdir: ${g}\n`)
    await run({ cwd: mine })
    expect(first).toBeDefined()
    expect(seen.leanDir).toBe(first)
  })

  it('worktree 를 지운 자리에 다른 저장소를 두면, 격리와 RW_LEAN_DIR 모두 앞 저장소의 폴더가 아니다', async () => {
    const main = path.join(cwd, 'a'), wt = path.join(cwd, 'a-wt')
    fs.mkdirSync(main)
    const git = (at: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: at, stdio: 'pipe' })
    git(main, 'init', '-q'); git(main, 'commit', '-q', '--allow-empty', '-m', 'x'); git(main, 'worktree', 'add', '-q', '--detach', wt)
    await run({ cwd: wt })
    const first = seen.leanDir
    fs.rmSync(wt, { recursive: true }); fs.mkdirSync(wt); git(wt, 'init', '-q')
    await run({ cwd: wt })
    expect(first).toBeDefined()
    expect(seen.leanDir).toBeDefined()
    expect(seen.leanDir).not.toBe(first)
    expect(seen.env!.RW_LEAN_DIR).toBe(seen.leanDir)
  })

  it.each([['읽기 전용', { write: 'read' }], ['중앙', { central: true }], ['앱 고치기', { appChat: 'c1' }]])('%s 대화에는 주지 않는다', async (_name, over) => {
    await run(over)
    expect(seen.leanDir).toBeUndefined()
    expect(seen.env).not.toHaveProperty('RW_LEAN_DIR')
  })

  it('격리가 걸리지 않으면 RW_LEAN_DIR을 주지 않는다', async () => {
    seen.boxed = false
    await run({})
    expect(seen.env).not.toHaveProperty('RW_LEAN_DIR')
  })
})
