// Claude 로그인 만료 (12/20 피드백 「실패 표시」): 원문 대신 무엇이 · 어느 계정 · 무엇을 할지를 보인다. SDK · 격리 · 커넥터는 가짜
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sdk = vi.hoisted(() => ({ messages: [] as unknown[], end: undefined as Error | undefined, env: undefined as NodeJS.ProcessEnv | undefined }))
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: (o: { options?: { env?: NodeJS.ProcessEnv } }) => (sdk.env = o.options?.env, {
    async *[Symbol.asyncIterator]() { for (const m of sdk.messages) yield m; if (sdk.end) throw sdk.end },
    setMaxThinkingTokens: async () => undefined,
    close: () => undefined,
  }),
}))
vi.mock('./agentSandbox.js', () => ({ readRules: () => [], sandboxForRun: async () => undefined }))
vi.mock('./agentExtras.js', () => ({ userConnectors: () => ({}), skillsPluginDir: () => null }))
vi.mock('./agentSpend.js', async (real) => ({ ...await real<typeof import('./agentSpend.js')>(), noteClaudeSpend: () => undefined }))

const { claudeAgentRunner } = await import('./agentRunner.js')
const { ClaudeAccounts } = await import('./claudeAccounts.js')
const { setClaudeBaseDir } = await import('./ask.js')
const { isLoginExpired, isLoginNotice, loginNotice, setLoginBook } = await import('./claudeLogin.js')

const RAW = 'Failed to authenticate: this login reached its time limit and cannot be renewed. Run `claude auth login` to sign in again.'
const failed = [
  { type: 'assistant', error: 'authentication_failed', parent_tool_use_id: null, message: { content: [{ type: 'text', text: RAW }] } },
  { type: 'result', subtype: 'success', is_error: true, result: RAW },
]
const runner = () => claudeAgentRunner(() => new McpServer({ name: 'fake', version: '0' }))
async function runIn(env: Record<string, string>) {
  const out = []
  for await (const e of runner()({ prompt: 'hi', mode: 'ask', model: 'opus', effort: 'medium', cwd: os.tmpdir(), extraDirs: [], brief: '', write: 'read', canUseTool: async () => ({ allow: true }), signal: new AbortController().signal, env })) out.push(e)
  return out
}

let tmp = ''
let accounts: InstanceType<typeof ClaudeAccounts>
let id = ''
let bin = ''
const row = () => accounts.state().accounts.find((a) => a.id === id)!
const settled = () => vi.waitFor(() => expect(accounts.signingNow()).toBe(false))
beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-login-'))
  bin = '/usr/bin/true'
  accounts = new ClaudeAccounts(path.join(tmp, 'config'), { cli: () => bin, home: path.join(tmp, 'home') })
  setLoginBook(accounts)
  id = accounts.add('연구').accounts[1]!.id
  await settled()
  fs.writeFileSync(path.join(accounts.dirOf(id)!, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'p@example.com' } }))
})
afterEach(() => { setLoginBook(undefined); sdk.messages = []; sdk.end = undefined; fs.rmSync(tmp, { recursive: true, force: true }) })

describe('Claude 로그인 만료', () => {
  it('대화에 원문 대신 계정 이름과 할 일을 한 번만 보인다 (답 글 · 실패 결과 · 종료 오류로 세 번 오는 같은 글)', async () => {
    sdk.messages = failed
    sdk.end = new Error(`Claude Code returned an error result: ${RAW}`)
    const out = await runIn(accounts.env(id))
    expect(JSON.stringify(out)).not.toContain('Failed to authenticate')
    expect(out.filter((e) => e.type === 'text')).toEqual([])
    expect(out.filter((e) => e.type === 'result')).toEqual([expect.objectContaining({ ok: false, error: expect.stringMatching(/^「연구」 계정의 Claude 로그인이 만료되어[\s\S]*「로그인」을 눌러/) })])
  })
  it('결과 없이 바로 끝나면 그 종료 오류를 안내로 바꾼다. 기기 기본 로그인은 터미널에서', async () => {
    sdk.end = new Error(`Claude Code process exited with code 1\n${RAW}`)
    await expect(runIn({})).rejects.toThrow(/^기기 기본 로그인의 Claude 로그인이 만료되어[\s\S]*claude auth login/)
    await expect(runner().side!({ prompt: 'q', cwd: os.tmpdir() })).rejects.toThrow(/로그인이 만료되어/)
  })
  it('앱이 바꾼 안내 글도 로그인 오류로 알아보고, 로그인 얘기가 든 다른 글은 아니다 (저절로 다른 계정으로 잇기, agentNextChats.ts)', () => {
    for (const dir of [undefined, accounts.dirOf(id)]) for (const chat of [false, true]) expect(isLoginNotice(loginNotice(RAW, dir, chat)!)).toBe(true)
    expect(isLoginNotice('Claude could not answer: the Claude sign-in of the account "x" expired. Press Sign in')).toBe(true)
    for (const e of ['서비스의 로그인이 만료되면 401을 준다', 'HTTP 401', 'unauthorized']) expect(isLoginNotice(e), e).toBe(false)
  })
  it('만료된 계정은 표에 「로그인」이 보이게 로그인 안 됨이 되고(앱을 다시 켜도), 답이 오거나 다시 로그인하면 풀린다', async () => {
    expect(row().login).toBe(true)
    sdk.messages = failed
    await runIn(accounts.env(id))
    expect(row()).toMatchObject({ login: false, email: 'p@example.com' })
    expect(new ClaudeAccounts(path.join(tmp, 'config'), { cli: () => bin, home: path.join(tmp, 'home') }).state().accounts[1]!.login).toBe(false)
    sdk.messages = [{ type: 'result', subtype: 'success', is_error: false, result: 'ok' }]
    await runIn(accounts.env(id))
    expect(row().login).toBe(true)
    // 로그인하지 못하고 닫히면 까닭을 보이고 만료로 남는다. 이메일이 남아 있어도 로그인된 것으로 보지 않는다
    accounts.expired(accounts.dirOf(id))
    bin = '/usr/bin/false'
    accounts.login(id)
    await settled()
    expect(row()).toMatchObject({ login: false, signing: { error: expect.any(String) } })
    bin = '/usr/bin/true'
    accounts.login(id)
    await vi.waitFor(() => expect(row().login).toBe(true))
  })
  // 12/27 피드백 「이 컴퓨터」: 기본 폴더로 못 박거나 빈 값을 넘기면 Claude Code가 로그인을 다른 곳에서 찾는다
  it('더한 계정이 기본이어도 「이 컴퓨터」 대화는 CLAUDE_CONFIG_DIR 없이 띄우고, 만료를 기본 계정의 것으로 적지 않는다', async () => {
    // 서버가 받은 폴더가 있으면 그것이 이 컴퓨터 계정이라 그대로 넘어간다: 없는 환경으로 본다
    vi.stubEnv('CLAUDE_CONFIG_DIR', undefined)
    try {
      accounts.setRole('base', id)
      setClaudeBaseDir(() => accounts.dirOf(accounts.base()))
      sdk.messages = failed
      const out = await runIn(accounts.env(undefined))
      expect(sdk.env).toBeDefined()
      expect(sdk.env).not.toHaveProperty('CLAUDE_CONFIG_DIR')
      expect(out.at(-1)).toMatchObject({ ok: false, error: expect.stringMatching(/^기기 기본 로그인의/) })
      expect(row().login).toBe(true)
      await runIn(accounts.env(id))
      expect(sdk.env?.CLAUDE_CONFIG_DIR).toBe(accounts.dirOf(id))
    } finally { setClaudeBaseDir(() => undefined); vi.unstubAllEnvs() }
  })
  it('로그인과 상관없는 오류는 그대로 둔다', async () => {
    for (const e of ['Not logged in · Please run /login', 'Failed to authenticate: OAuth session expired and could not be refreshed', 'Please run /login · API Error: 401 x', RAW]) expect(isLoginExpired(e), e).toBe(true)
    for (const e of ['Failed to authenticate. API Error: 403 forbidden', 'Your organization has disabled Claude subscription access for Claude Code', 'Invalid API key · Fix external API key', 'Claude Code process exited with code 1', 'Network error']) expect(isLoginExpired(e), e).toBe(false)
    // 에이전트가 로그인 얘기를 쓴 답은 가리지 않는다
    sdk.messages = [{ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'Please run /login' }] } }, { type: 'result', subtype: 'success', is_error: true, result: 'Network error' }]
    expect(await runIn(accounts.env(id))).toEqual([{ type: 'text', text: 'Please run /login' }, expect.objectContaining({ ok: false, error: 'Network error' })])
    expect(row().login).toBe(true)
  })
})
