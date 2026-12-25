// Claude가 쓰고 Codex가 검토 (11/9): 검토 카드 · 저절로 검토 · 검토에 넘기는 글 · 로그인한 계정
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_AGENT_SETTINGS, normalizeAgentSettings, type AgentSettings } from '@rw/core'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { AgentChats, type AgentRunner, type RunEvent } from './agentChats.js'
import { claudeAccount, claudeLogin, codexAccount, jwtClaims } from './agentAccounts.js'
import { reviewPrompt } from './agentPrompts.js'

const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
  yield { type: 'session', id: 's1' }
  if (input.prompt.startsWith('fix')) {
    const edit = { project: 'p', file: 'workbench/notes/a/note.md', edits: [{ old: 'R(θ)', new: 'R(-θ)', reason: '부호' }] }
    yield { type: 'tool', tool: 'mcp__workbench__edit_note', input: edit }
    await input.canUseTool('mcp__workbench__edit_note', edit)
  }
  yield { type: 'text', text: '고쳤습니다' }
  yield { type: 'result', ok: true }
}

function setup(review: AgentSettings['review'], ask: (o: { prompt: string; cwd: string }) => Promise<string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-review-'))
  const settings = { ...DEFAULT_AGENT_SETTINGS, review }
  const chats = new AgentChats({ dir, runner, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => settings, review: ask })
  return { dir, chats }
}

describe('Codex 검토', () => {
  it('누르면 검토 카드가 붙고, 읽는 동안 또 누르면 막는다', async () => {
    let done: ((v: string) => void) | undefined
    const ask = vi.fn((_o: { prompt: string; cwd: string }) => new Promise<string>((r) => { done = r }))
    const { dir, chats } = setup('off', ask)
    const c = chats.create({ rid: 'p', text: '설명해 줘' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(chats.get(c.id).items.some((i) => i.kind === 'review')).toBe(false) // 끔이면 저절로 붙지 않는다
    chats.review(c.id)
    expect(() => chats.review(c.id)).toThrow(/이미 검토/)
    expect(ask.mock.calls[0]![0].prompt).toContain('First request: 설명해 줘')
    done!('고칠 것: 식 (3.2)의 부호 (note.md 88행)\n볼 것: 각주 번호')
    await vi.waitFor(() => expect(chats.get(c.id).items.at(-1)).toMatchObject({ kind: 'review', by: 'codex', edits: 0, text: expect.stringContaining('고칠 것') }))
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('여러 에이전트 동시 검토: 고른 에이전트마다 카드가 따로 붙고, 각자 같은 글만 읽는다 (11/23)', async () => {
    let done: ((v: string) => void) | undefined
    const ask = vi.fn((_o: { prompt: string; cwd: string }) => new Promise<string>((r) => { done = r }))
    const seen: { prompt: string; write: string }[] = []
    const gemini: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
      seen.push({ prompt: input.prompt, write: input.write })
      yield { type: 'text', text: '볼 것: 그림 3의 축 이름' }
      yield { type: 'result', ok: true }
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-review-'))
    const chats = new AgentChats({ dir, runner, others: { gemini }, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS, review: ask })
    const c = chats.create({ rid: 'p', text: '설명해 줘' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    chats.review(c.id, false, ['codex', 'gemini'])
    await vi.waitFor(() => expect(chats.get(c.id).items.find((i) => i.kind === 'review' && i.by === 'gemini')).toMatchObject({ text: '볼 것: 그림 3의 축 이름' }))
    expect(seen).toEqual([{ prompt: ask.mock.calls[0]![0].prompt, write: 'read' }]) // 같은 글, 읽기만
    expect(() => chats.review(c.id, false, ['codex'])).toThrow(/이미 검토/) // Codex는 아직 읽는 중
    chats.review(c.id, false, ['codex', 'gemini']) // 읽는 중인 Codex는 건너뛰고 Gemini만 다시
    expect(ask).toHaveBeenCalledTimes(1)
    done!('고칠 것 없음')
    await vi.waitFor(() => expect(chats.get(c.id).items.filter((i) => i.kind === 'review' && i.text !== undefined)).toHaveLength(3))
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('저절로 검토: 파일을 고친 차례가 끝날 때만, 실패는 카드의 오류로', async () => {
    const ask = vi.fn(async () => { throw new Error('Codex 로그인이 풀렸습니다') })
    const { dir, chats } = setup('edits', ask)
    const c = chats.create({ rid: 'p', text: 'fix 부호' })
    await vi.waitFor(() => expect(chats.get(c.id).items.at(-1)).toMatchObject({ kind: 'review', auto: true, edits: 1, error: 'Codex 로그인이 풀렸습니다' }))
    expect(ask).toHaveBeenCalledTimes(1)
    chats.send(c.id, { text: '고마워' })
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
    expect(ask).toHaveBeenCalledTimes(1) // 고치지 않은 차례는 건너뛴다
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('저절로 검토의 검토자는 하는 일이 검토 · 둘 다인 에이전트, 없으면 검토 카드 없이 사용자 차례로 (12/1)', async () => {
    const ask = vi.fn(async () => '고칠 것 없음')
    const gemini: AgentRunner = async function* (): AsyncIterable<RunEvent> { yield { type: 'text', text: '볼 것: 축' }; yield { type: 'result', ok: true } }
    const run = async (per: Partial<AgentSettings['per']>) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-review-'))
      const settings = { ...DEFAULT_AGENT_SETTINGS, review: 'edits' as const, per: { ...DEFAULT_AGENT_SETTINGS.per, ...per } }
      const chats = new AgentChats({ dir, runner, others: { gemini }, limit: 2, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => settings, review: ask })
      const c = chats.create({ rid: 'p', text: 'fix 부호' })
      await vi.waitFor(() => expect(chats.get(c.id).state).toBe('idle'))
      await vi.waitFor(() => expect(chats.get(c.id).items.filter((i) => i.kind === 'review').every((i) => i.kind === 'review' && (i.text !== undefined || i.error))).toBe(true))
      const by = chats.get(c.id).items.flatMap((i) => (i.kind === 'review' ? [i.by] : []))
      chats.stopAll()
      fs.rmSync(dir, { recursive: true, force: true })
      return by
    }
    expect(await run({ codex: { trust: 'ask', role: 'write' }, gemini: { trust: 'ask', role: 'both' } })).toEqual(['gemini'])
    expect(await run({ codex: { trust: 'ask', role: 'review' }, gemini: { trust: 'ask', role: 'write' } })).toEqual(['codex'])
    expect(await run({ codex: { trust: 'ask', role: 'write' }, gemini: { trust: 'ask', role: 'write' } })).toEqual([])
  })

  it('검토에 넘기는 글: 지난 검토 뒤에 고친 곳만, 요청 첫째 · 마지막과 마지막 답', () => {
    const edit = (old: string): ChatItem => ({ kind: 'edit', at: '', file: 'n.md', parts: [{ old, new: `${old}!` }], added: 1, removed: 1 })
    const items: ChatItem[] = [
      { kind: 'user', at: '', text: '첫 요청' }, edit('a'), { kind: 'text', at: '', text: '답 1' },
      { kind: 'review', at: '', by: 'codex', edits: 1, text: '고칠 것 없음' },
      { kind: 'user', at: '', text: '둘째 요청' }, edit('b'), { kind: 'text', at: '', text: '답 2' },
    ]
    const { prompt, edits } = reviewPrompt({ title: 'T', items })
    expect(edits).toBe(1)
    expect(prompt).toContain('+ b!')
    expect(prompt).not.toContain('+ a!')
    expect(prompt).toContain('Latest request: 둘째 요청')
    expect(prompt).toContain("Claude's latest answer: 답 2")
  })
})

describe('에이전트마다 설정', () => {
  it('계획은 Claude만, 검토는 Codex · Gemini (11/23), auto: null은 기본값으로', () => {
    const s = normalizeAgentSettings({ per: { codex: { trust: 'plan', role: 'review', auto: { read: true, run: true, web: false } }, gemini: { role: 'review' }, 'claude-code': { role: 'review', trust: 'plan' } }, review: 'edits' })
    expect(s.per.codex).toEqual({ trust: 'ask', role: 'review', auto: { read: true, run: true, web: false } })
    expect(s.per.gemini.role).toBe('review')
    expect(normalizeAgentSettings({}).per.gemini.role).toBe('both')
    expect(s.per['claude-code']).toEqual({ trust: 'plan', role: 'write' })
    expect(s.review).toBe('edits')
    expect(normalizeAgentSettings({ per: { codex: { auto: null } } }, s).per.codex).toEqual({ trust: 'ask', role: 'review' })
    expect(normalizeAgentSettings({ review: 'x' }, s).review).toBe('edits')
  })
})

describe('로그인한 계정', () => {
  it('Claude는 .claude.json과 자격 파일에서, Codex는 id_token에서 이메일과 요금제만', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-acct-'))
    const saved = { c: process.env.CLAUDE_CONFIG_DIR, x: process.env.CODEX_HOME }
    delete process.env.CLAUDE_CONFIG_DIR; delete process.env.CODEX_HOME
    expect(claudeAccount(home)).toEqual({})
    expect(codexAccount(home)).toEqual({})
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'me@example.com' } }))
    fs.mkdirSync(path.join(home, '.claude'))
    fs.writeFileSync(path.join(home, '.claude', '.credentials.json'), JSON.stringify({ claudeAiOauth: { subscriptionType: 'max', accessToken: 'secret' } }))
    expect(claudeAccount(home)).toEqual({ email: 'me@example.com', plan: 'Max' })
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
    const token = `${b64({ alg: 'none' })}.${b64({ email: 'other@example.com', 'https://api.openai.com/auth': { chatgpt_plan_type: 'plus' } })}.sig`
    fs.mkdirSync(path.join(home, '.codex'))
    fs.writeFileSync(path.join(home, '.codex', 'auth.json'), JSON.stringify({ tokens: { id_token: token } }))
    expect(codexAccount(home)).toEqual({ email: 'other@example.com', plan: 'Plus' })
    expect(jwtClaims('not-a-jwt')).toEqual({})
    if (saved.c !== undefined) process.env.CLAUDE_CONFIG_DIR = saved.c
    if (saved.x !== undefined) process.env.CODEX_HOME = saved.x
    fs.rmSync(home, { recursive: true, force: true })
  })
  it('Claude 로그인: 로그인한 계정이 있으면 true, 어디에도 없으면 false, 앱이 볼 수 없는 방식(환경 · 설정의 열쇠)이면 모름 (명세 85)', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-claude-login-'))
    expect(claudeLogin([false, true], { home, env: {} })).toEqual({ login: true })
    expect(claudeLogin([false], { home, env: {} })).toEqual({ login: false })
    expect(claudeLogin([false], { home, env: { CLAUDE_CODE_OAUTH_TOKEN: 'x' } })).toEqual({})
    expect(claudeLogin([false], { home, env: { CLAUDE_CODE_USE_BEDROCK: '1' } })).toEqual({})
    fs.mkdirSync(path.join(home, '.claude'))
    fs.writeFileSync(path.join(home, '.claude/settings.json'), JSON.stringify({ env: { FOO: '1' } }))
    expect(claudeLogin([false], { home, env: {} })).toEqual({ login: false })
    fs.writeFileSync(path.join(home, '.claude/settings.json'), JSON.stringify({ apiKeyHelper: '/bin/key' }))
    expect(claudeLogin([false], { home, env: {} })).toEqual({})
    fs.writeFileSync(path.join(home, '.claude/settings.json'), JSON.stringify({ env: { CLAUDE_CODE_USE_VERTEX: '1' } }))
    expect(claudeLogin([false], { home, env: {} })).toEqual({})
  })
})
