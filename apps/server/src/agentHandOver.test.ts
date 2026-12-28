// 다른 에이전트로 넘기기 (명세 137 PR 1, C13). 진짜 계정은 쓰지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { autoOf, DEFAULT_AGENT_SETTINGS, normalizeAgentSettings, type AgentSettings } from '@rw/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput, ToolDecision } from './agentChats.js'
import type { SendBody, Stored } from './agentChatsBase.js'
import { saveClaudeLimits, setLimitsFile } from './agentLimits.js'
import { setAppBox } from './appBox.js'
import { sampleAppWork, type AppWork } from './appWorktree.js'
import { ClaudeAccounts } from './claudeAccounts.js'
import { inGitBox, useGitBox } from './gitBox.js'
import { NextAccounts } from './nextAccounts.js'

const HOUR = 3_600_000
const LIMIT = "You've hit your 5-hour limit · resets in 2h"
const jwt = (claims: object) => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`
/** Codex의 상한 (처음 값은 묻기). 「편집 자동」보다 좁으면 넘기지 않는다 */
const codexLimit = (trust: string): AgentSettings => normalizeAgentSettings({ per: { codex: { trust }, gemini: { trust } } })

/** 앱이 계정 옮기기를 물으면 바로 옮기는 중앙 (PR 2: 옮기는 것은 중앙이 정한다. 묻는 길은 agentMove.test.ts) */
class Agreeing extends CentralChats {
  protected override askMove(c: { id: string }, _to: unknown, at: number): void { queueMicrotask(() => { try { this.moveChat(c.id, undefined, at) } catch { /* 옮길 수 없으면 기다린다 */ } }) }
}

describe('다른 에이전트로 넘기기 (C13)', () => {
  let dir: string, claude: RunInput[], codex: RunInput[], onClaude: (i: RunInput) => string | undefined, onCodex: (i: RunInput) => Promise<string | void>, disposed: string[], notified: { id: string; here: boolean }[]
  const made: CentralChats[] = [], origins: { id: string; a: object }[] = []
  const runner = (seen: RunInput[], on: (i: RunInput) => Promise<string | void>): AgentRunner => async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `${seen === claude ? 'c' : 'x'}${seen.length}` }
    const error = await on(input)
    if (error) { yield { type: 'result', ok: false, error }; return }
    yield { type: 'text', text: '한 것: 판정 함수\n남은 것: 시험' }
    yield { type: 'result', ok: true }
    // 진짜 실행기처럼 닫을 때까지 열려 있다
    for await (const m of input.inbox!) { seen.push({ ...input, prompt: m.prompt }); yield { type: 'text', text: '이어서 함' }; yield { type: 'result', ok: true } }
  }
  const make = (o: { app?: Partial<AppWork>; settings?: AgentSettings } = {}) => {
    const home = path.join(dir, 'home'), config = path.join(dir, 'config'), opts = { cli: () => '/usr/bin/true', home }
    const accounts = { claude: new ClaudeAccounts(config, opts), codex: new ClaudeAccounts(config, { ...opts, kind: 'codex' as const }) }
    const next = new NextAccounts(path.join(dir, 'next.json'), accounts, { codex: true })
    const app: AppWork = { ...sampleAppWork(path.join(config, 'agent-worktrees')), dispose: async (d) => { disposed.push(d) }, ...o.app }
    const chats = new Agreeing({ dir: path.join(dir, 'chats'), runner: runner(claude, async (i) => onClaude(i)), others: { codex: runner(codex, (i) => onCodex(i)) }, limit: 8, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: (c) => { notified.push({ id: c.id, here: !!stored(chats, c.id) }) }, settings: () => o.settings ?? codexLimit('auto'), accounts, next, app, originAnswer: (rec, _by, seen, a) => { origins.push({ id: rec.id, a }); return seen } })
    made.push(chats)
    return { chats, next }
  }
  const stored = (chats: CentralChats, id: string): Stored => Reflect.get(chats, 'chats').get(id)
  const all = (chats: CentralChats): Stored[] => [...Reflect.get(chats, 'chats').values()]
  const wait = (c: Stored) => c.jobs?.find((j) => j.limit && j.state === 'running')
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-hand-')); claude = []; codex = []; disposed = []; notified = []; onClaude = () => undefined; onCodex = async () => {}
    const home = path.join(dir, 'home'); fs.mkdirSync(path.join(home, '.codex'), { recursive: true })
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'a@example.com', organizationType: 'claude_max', billingType: 'stripe_subscription' } }))
    fs.writeFileSync(path.join(home, '.codex', 'auth.json'), JSON.stringify({ auth_mode: 'chatgpt', tokens: { id_token: jwt({ email: 'b@example.com', 'https://api.openai.com/auth': { chatgpt_plan_type: 'plus' } }) } }))
    const day = path.join(home, '.codex', 'sessions', '2026', '12', '25'); fs.mkdirSync(day, { recursive: true })
    fs.writeFileSync(path.join(day, 'rollout-1.jsonl'), `${JSON.stringify({ timestamp: new Date().toISOString(), payload: { type: 'token_count', rate_limits: { primary: null, credits: { has_credits: false, unlimited: false, balance: null } } } })}\n`)
    setLimitsFile(path.join(dir, 'limits.json'))
    saveClaudeLimits(path.join(home, '.claude'), { at: new Date().toISOString(), extra: 'off' })
    // 중앙은 일하는 계정과 다른 계정에 둔다 (사용자가 고른 것): 같으면 함께 한도에 걸려 옮기지 못한다
    const book = new ClaudeAccounts(path.join(dir, 'config'), { cli: () => '/usr/bin/true', home }), ultra = book.add('중앙').accounts.at(-1)!.id, central = book.dirOf(ultra)!; book.setRole('central', ultra)
    fs.copyFileSync(path.join(home, '.claude.json'), path.join(central, '.claude.json')); saveClaudeLimits(central, { at: new Date().toISOString(), extra: 'off' })
    for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CONFIG_DIR', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_HOME']) vi.stubEnv(k, undefined)
  })
  afterEach(() => { vi.unstubAllEnvs(); setAppBox(false); useGitBox(undefined); for (const c of made.splice(0)) c.stopAll(); setLimitsFile(undefined); fs.rmSync(dir, { recursive: true, force: true }) })

  const CODEX = [{ kind: 'codex' as const, id: 'default', upTo: 80 }]
  /** 맡긴 일 하나가 파일을 고치다 한도에 걸린다 */
  const limited = async (chats: CentralChats, more: { taken?: boolean; more?: Partial<Stored> } = {}) => {
    onClaude = (i) => { fs.writeFileSync(path.join(i.cwd, 'half.txt'), '반쯤'); return LIMIT }
    const id = chats.create({ rid: '_app', text: '판정 함수를 고치고 시험을 붙여 줘', title: '판정 고치기' }).id, c = stored(chats, id)
    if (more.taken !== false) c.taken = true
    Object.assign(c, { pr: { number: 7, url: 'https://github.com/o/r/pull/7' }, changed: ['src/judge.ts'], todos: [{ text: '시험 붙이기', state: 'pending' }], ...more.more })
    await vi.waitFor(() => expect(c.state === 'error' || !!c.handedTo).toBe(true))
    onClaude = () => undefined
    return c
  }
  const heir = async (chats: CentralChats, c: Stored) => {
    await vi.waitFor(() => expect(c.handedTo).toBeTruthy())
    const r = stored(chats, c.handedTo!.id)
    await vi.waitFor(() => expect(['idle', 'error']).toContain(r.state))
    return r
  }

  it('같은 작업 폴더 · 브랜치 · PR에서 잇고, 마지막 지시 · 한 것 · 남은 것 · 바뀐 파일을 넘긴다', async () => {
    const { chats, next } = make(); next.set(CODEX)
    const c = await limited(chats), cwd = claude[0]!.cwd, branch = stored(chats, c.id).branch ?? undefined
    const r = await heir(chats, c)
    expect(codex).toHaveLength(1)
    expect(codex[0]!.cwd).toBe(cwd)
    expect(fs.readFileSync(path.join(codex[0]!.cwd, 'half.txt'), 'utf8')).toBe('반쯤')
    expect(r).toMatchObject({ agent: 'codex', title: '판정 고치기', taken: true, pr: { number: 7 }, worktree: cwd, handedFrom: c.id })
    expect(stored(chats, r.id).madeBy).toEqual([stored(chats, c.id).model, expect.stringMatching(/^codex:/)]) // 검토 모델을 고를 때 앞 대화의 모델도 만든 모델이다
    expect(branch).toBeUndefined() // 앞 대화는 폴더 · 브랜치 · PR을 놓는다
    expect([c.worktree, c.pr, c.taken]).toEqual([undefined, undefined, undefined])
    for (const s of ['판정 함수를 고치고 시험을 붙여 줘', 'src/judge.ts', '시험 붙이기', 'git status', '#7']) expect(codex[0]!.prompt).toContain(s)
    expect(chats.get(c.id)).toMatchObject({ state: 'idle', handedTo: r.id })
    expect(chats.get(c.id).items.at(-1)).toMatchObject({ kind: 'talk', what: 'open', to: { id: r.id } })
    expect(r.items.find((x) => x.kind === 'user')).toMatchObject({ auto: true })
  })

  it('앞 대화가 읽지 못한 기록 글은 넘기면 까닭을 한 번 적고 지운다. 이은 대화의 답은 기록에 적지 않는다 (12/28)', async () => {
    const { chats, next } = make(); next.set(CODEX)
    const c = await limited(chats, { more: { pending: [{ prompt: '기록에 단 글', apart: true }], originAsks: [{ rid: 'p', target: 'project', id: 'm-1', prompt: '기록에 단 글', seen: 0 }] } })
    await heir(chats, c)
    expect(origins).toEqual([{ id: 'm-1', a: { why: 'stopped' } }])
    expect([c.originAsks, c.pending]).toEqual([undefined, undefined])
    expect(codex[0]!.prompt).toContain('기록에 단 글')
  })

  it('앞 대화는 한도가 풀려도, 앱이 다시 켜져도 같은 일을 다시 하지 않는다', async () => {
    const { chats, next } = make(); next.set(CODEX)
    const c = await limited(chats), r = await heir(chats, c)
    expect(wait(c)).toBeUndefined()
    chats.tickLimits(Date.now() + 3 * HOUR)
    expect(() => chats.send(c.id, { text: '보고해 줘' })).toThrow(/판정 고치기/)
    chats.stopAll()
    const again = make().chats
    again.resumeRestarted(); again.tickLimits(Date.now() + 9 * HOUR)
    expect(claude).toHaveLength(1)
    expect(codex).toHaveLength(1)
    expect(stored(again, r.id).worktree).toBe(r.worktree)
    expect(all(again)).toHaveLength(2)
  })

  it('넘기는 도중에 꺼지면 다시 켠 뒤 한 번만 넘긴다. 두 대화가 같은 폴더를 갖지 않는다', async () => {
    const { chats, next } = make(); next.set(CODEX)
    const c = await limited(chats), r = await heir(chats, c)
    chats.stopAll()
    // 넘길 준비를 적은 뒤, 첫 말을 보내기 전에 꺼진 모습
    const file = path.join(dir, 'chats', `${r.id}.json`), x = JSON.parse(fs.readFileSync(file, 'utf8'))
    fs.writeFileSync(file, JSON.stringify({ ...x, items: [], state: 'idle', handing: {}, sessionId: undefined }))
    const again = make().chats
    again.resumeRestarted()
    await vi.waitFor(() => expect(codex).toHaveLength(2))
    const holders = all(again).filter((o) => o.worktree)
    expect(holders).toHaveLength(1)
    expect(codex[1]!.cwd).toBe(codex[0]!.cwd)
    expect(claude).toHaveLength(1)
    expect(disposed).toEqual([])
  })

  // Codex가 작업 폴더 안에서 하는 일은 자기 샌드박스가 정하고 앱의 판정을 거치지 않는다: 여기서는 앱이 적는 칸만 잰다
  it('이은 대화의 권한 칸(mode · auto)은 앞 대화와 Codex 설정 가운데 좁은 쪽이고, 늘 허락은 옮기지 않는다', async () => {
    const { chats, next } = make(); next.set(CODEX)
    const c = await limited(chats, { more: { mode: 'edit', modeBy: 'pick', auto: { read: true, run: false, web: false }, alwaysKeys: [{ key: 'run:curl', label: 'curl' }], riskOk: 'abc', closeOk: [{ number: 3, head: 'abc' }] } })
    const r = await heir(chats, c)
    expect(r.mode).toBe('edit')
    expect(autoOf(r)).toMatchObject({ run: false, web: false })
    expect([r.alwaysKeys, r.riskOk, c.riskOk, r.closeOk, c.closeOk]).toEqual([undefined, undefined, undefined, undefined, undefined])
    const own = { folders: [{ path: '/far', access: 'read' as const }], sites: ['example.org'] }
    const m = make(); m.next.set(CODEX)
    const w = await limited(m.chats, { more: { own, refused: [{ want: 'read', place: '/no' }], items: [{ kind: 'env', at: '', id: 'k', want: 'read', place: '/far/b', why: 'x' }, { kind: 'account', at: '', id: 'm', why: 'x', from: { id: 'default', name: 'a' }, to: { id: 'b', name: 'b', cost: 'c' } }] } }), to = await heir(m.chats, w)
    // 「이 대화만」 허락한 것은 옮기지 않고 거절은 옮긴다. 답하지 않은 폴더 카드는 닫는다 (명세 138)
    expect(to.own).toBeUndefined(); expect(to.refused).toEqual([{ want: 'read', place: '/no' }]); for (const k of ['env', 'account']) expect(w.items.find((x) => x.kind === k), k).toMatchObject({ answer: 'withdrawn' })
    const strict = make({ settings: codexLimit('edit') }); strict.next.set(CODEX)
    const d = await limited(strict.chats), s = await heir(strict.chats, d)
    expect(d.mode).toBe('auto')
    expect(s.mode).toBe('edit')
  })

  it('앞 대화나 Codex의 상한이 「편집 자동」보다 좁으면 Codex로 넘기지 않고 이유를 보인다', async () => {
    for (const [settings, mode, why] of [[DEFAULT_AGENT_SETTINGS, 'auto', '격리가 없는 대화의 권한'], [codexLimit('auto'), 'ask', '이 대화의 권한'], [codexLimit('auto'), 'plan', '이 대화의 권한']] as const) {
      const { chats, next } = make({ settings }); next.set(CODEX)
      const c = await limited(chats, { more: { mode, modeBy: 'pick' } })
      expect(c.handedTo).toBeUndefined()
      expect(wait(c)!.summary).toContain(why)
      expect(chats.get(c.id).jobs!.find((j) => j.id.startsWith('limit-'))!.summary).toContain('Codex로 넘기지 않음')
      chats.tickLimits(Date.now() + 5 * 60_000)
      expect(codex).toHaveLength(0)
    }
  })

  it('크레딧을 확인하지 못해 Codex로 넘기지 않을 때도 이유를 보인다', async () => {
    const { chats, next } = make(); next.set(CODEX)
    fs.rmSync(path.join(dir, 'home', '.codex', 'sessions'), { recursive: true })
    const c = await limited(chats)
    chats.tickLimits(Date.now() + 3 * 60_000)
    expect(wait(c)!.summary).toContain('크레딧이 없는지 확인하지 못')
    expect(codex).toHaveLength(0)
  })

  it('이은 대화의 계정은 직접 고른 것으로 굳지 않는다', async () => {
    const { chats, next } = make(); next.set(CODEX)
    expect((await heir(chats, await limited(chats))).accountBy).toBe('kind')
  })

  it('이은 대화가 다른 오류로 멈추면 앞 에이전트의 한도가 풀릴 때 돌려주고, 되풀이 수에 센다', async () => {
    const { chats, next } = make(); next.set(CODEX)
    onCodex = async () => 'stream disconnected before completion'
    const c = await limited(chats), r = await heir(chats, c)
    expect(wait(r)).toBeTruthy()
    expect(r.stuck?.n).toBe(1)
    chats.tickLimits(Date.now() + HOUR)
    expect([claude.length, codex.length]).toEqual([1, 1])
    await vi.waitFor(() => { chats.tickLimits(Date.now() + 2 * HOUR + 60_000); expect(claude).toHaveLength(2) })
    expect(claude[1]!.cwd).toBe(codex[0]!.cwd)
    expect(claude[1]!.prompt).toContain('stopped with an error')
    expect(c.worktree).toBe(codex[0]!.cwd)
    // 사용자가 이은 대화에 직접 친 말이 오류로 멈춘 것은 사용자 차례다
    const two = make(); two.next.set(CODEX)
    const d = await limited(two.chats); onCodex = async () => {}
    const s = await heir(two.chats, d); await vi.waitFor(() => expect(s.state).not.toBe('running'))
    if (wait(s)) s.jobs = s.jobs!.map((j) => ({ ...j, state: 'stopped' as const }))
    onCodex = async () => 'stream disconnected before completion'
    two.chats.send(s.id, { text: '이건?', typed: true } as SendBody)
    await vi.waitFor(() => expect(s.state).toBe('error'))
    expect(wait(s)).toBeUndefined()
  })

  it('중앙이 막히면 앱이 목록의 Codex로 직접 넘기고, 오류로 멈춘 일은 앞 에이전트의 계정이 목록에 있을 때만 직접 돌려준다', async () => {
    const book = new ClaudeAccounts(path.join(dir, 'config'), { cli: () => '/usr/bin/true', home: path.join(dir, 'home') }), central = book.dirOf(book.forRole('central')!)!
    saveClaudeLimits(central, { at: new Date().toISOString(), week: { used: 100, resetsAt: new Date(Date.now() + 9 * HOUR).toISOString() }, extra: 'off' })
    const asks = vi.spyOn(Agreeing.prototype as unknown as { askMove: () => void }, 'askMove')
    for (const listed of [true, false]) {
      claude = []; codex = []
      const { chats, next } = make(); next.set(listed ? [...CODEX, { kind: 'claude', id: 'default', upTo: 80 }] : CODEX)
      onCodex = async () => 'stream disconnected before completion'
      const c = await limited(chats), r = await heir(chats, c)
      expect([codex.length, r.giveBack]).toEqual([1, true])
      for (let n = 0; n < 4; n++) { chats.tickLimits(Date.now() + 2 * HOUR + (n + 1) * 60_000); await new Promise((f) => setTimeout(f, 20)) }
      if (listed) { await vi.waitFor(() => expect(claude).toHaveLength(2)); expect(claude[1]!.cwd).toBe(codex[0]!.cwd) }
      else { expect(claude).toHaveLength(1); expect(wait(r)).toBeTruthy(); expect(r.worktree).toBeTruthy() }
    }
    expect(asks).not.toHaveBeenCalled()
    asks.mockRestore()
  })

  // 세션이 없는 대화는 저절로 이어 가지 않는다 (agentChatsBase.ts): 「이어 하기」나 다음 말에 붙는다
  it.each([['세션이 없어 「이어 하기」를 누르면', false], ['세션이 있어 저절로 이어 가면', true]])('넘긴 첫 차례가 끝나기 전에 앱이 꺼진 뒤 %s 넘겨받은 내용을 다시 붙인다', async (_, session) => {
    const { chats, next } = make(); next.set(CODEX)
    onCodex = () => new Promise<void>(() => {})
    const c = await limited(chats)
    await vi.waitFor(() => expect(codex).toHaveLength(1))
    const id = c.handedTo!.id, file = path.join(dir, 'chats', `${id}.json`)
    chats.stopAll()
    if (!session) fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), sessionId: undefined }))
    onCodex = async () => {}
    const again = make().chats
    again.resumeRestarted()
    if (!session) again.resume(id, true)
    await vi.waitFor(() => expect(codex).toHaveLength(2))
    for (const s of ['판정 함수를 고치고 시험을 붙여 줘', 'git status', '#7', `on branch ${stored(again, id).branch}`]) expect(codex[1]!.prompt).toContain(s)
    await vi.waitFor(() => expect(stored(again, id).state).toBe('idle'))
    expect(stored(again, id).handedStory).toBeUndefined()
  })

  it('사용자가 직접 연 대화 · 읽기만 대화는 다른 에이전트로 넘기지 않고 기다린다', async () => {
    const { chats, next } = make(); next.set(CODEX)
    for (const c of [await limited(chats, { taken: false }), await limited(chats, { more: { write: 'read' } })]) {
      expect(wait(c)).toBeTruthy()
      expect(c.handedTo).toBeUndefined()
    }
    expect(codex).toHaveLength(0)
  })

  it.runIf(process.platform === 'darwin' && process.env.SANDBOX_RUNTIME !== '1')('격리에 든 작업 폴더는 격리가 없는 Codex에 넘기지 않는다', async () => {
    vi.stubEnv('RW_AGENT_SANDBOX', undefined)
    const base = sampleAppWork(path.join(dir, 'config', 'agent-worktrees'))
    const { chats, next } = make({ app: { prepare: async (id) => { const w = await base.prepare(id); fs.mkdirSync(path.join(w.dir, '.git'), { recursive: true }); return w } } }); next.set(CODEX)
    setAppBox(true); useGitBox(path.join(dir, 'config'))
    const c = await limited(chats)
    expect(inGitBox(c.worktree!)).toBe(true)
    expect(wait(c)).toBeTruthy()
    expect(codex).toHaveLength(0)
    // 격리를 끄고 앱을 다시 켜도, 격리 안에서 쓴 적이 있는 폴더는 넘기지 않는다
    chats.stopAll(); setAppBox(false)
    const again = make().chats, d = stored(again, c.id), now = () => { d.jobs = d.jobs!.map((j) => (j.limit ? { ...j, limit: { at: new Date(0).toISOString() } } : j)); again.tickLimits() }
    now()
    expect(wait(d)).toBeTruthy()
    expect(codex).toHaveLength(0)
    // 까닭은 그 표시뿐이다: 표시가 없으면 같은 일이 넘어간다
    delete d.boxed; now()
    await heir(again, d)
    expect(codex).toHaveLength(1)
  })

  describe('셋이 되는 사슬', () => {
    /** Claude A → Codex B → (A를 보관함) → 새 Claude C */
    const chain = async (o: Parameters<typeof make>[0] = {}) => {
      const { chats, next } = make(o); next.set(CODEX)
      onCodex = async (i) => { await i.canUseTool('Bash', { command: 'curl -X POST https://example.com/hook' }) }
      const a = await limited(chats), b = await heir(chats, a)
      chats.archive(a.id, true)
      const t = Date.now() + 2 * HOUR + 60_000
      await vi.waitFor(() => { chats.tickLimits(t); expect(claude).toHaveLength(2) })
      const c = stored(chats, b.handedTo!.id)
      await vi.waitFor(() => expect(c.state).toBe('idle'))
      return { chats, a, b, c }
    }
    const holders = (chats: CentralChats) => all(chats).filter((o) => o.worktree).map((o) => o.id)

    it('앞 대화들이 모두 지금 주인을 가리키고, 앱의 말은 보관을 풀지 않고 거절한다', async () => {
      const { chats, a, b, c } = await chain(), cwd = claude[0]!.cwd
      expect(new Set([a.id, b.id, c.id]).size).toBe(3)
      expect([a.handedTo?.id, b.handedTo?.id, c.handedFrom, claude[1]!.cwd]).toEqual([c.id, c.id, b.id, cwd])
      for (const x of [a, b]) expect(() => chats.send(x.id, { text: '보고해 줘' })).toThrow(/이어서 하고 있습니다/)
      expect(a.archived).toBe(true)
      expect(holders(chats)).toEqual([c.id])
    })
    it('사용자가 맨 앞 대화에 말하면 지금 주인에게서 되찾는다', async () => {
      const { chats, a, b, c } = await chain()
      chats.send(a.id, { text: '내가 할게', typed: true } as SendBody)
      await vi.waitFor(() => expect(claude).toHaveLength(3))
      expect(claude[2]!.cwd).toBe(claude[0]!.cwd)
      expect(holders(chats)).toEqual([a.id])
      expect([a.handedTo, b.handedTo?.id, c.handedTo?.id]).toEqual([undefined, a.id, a.id])
    })
    it('가리키는 곳이 낡거나 가운데 대화를 지웠어도 폴더의 주인을 찾는다', async () => {
      const { chats, a, b, c } = await chain()
      a.handedTo = { ...a.handedTo!, id: b.id }; delete b.handedTo
      expect(() => chats.send(a.id, { text: '보고해 줘' })).toThrow(/이어서 하고 있습니다/)
      chats.remove(b.id)
      expect(() => chats.send(a.id, { text: '보고해 줘' })).toThrow(/이어서 하고 있습니다/)
      expect([holders(chats), claude.length, disposed]).toEqual([[c.id], 2, []])
    })
    it('마지막 대화를 지우면 남은 앞 대화가 일을 갖고 나머지는 그 대화를 가리킨다', async () => {
      const { chats, a, b, c } = await chain()
      chats.remove(c.id)
      expect([holders(chats), a.handedTo?.id, b.handedTo, b.handedFrom, disposed]).toEqual([[b.id], b.id, undefined, a.id, []])
      chats.remove(b.id)
      expect([holders(chats), a.handedTo, disposed]).toEqual([[a.id], undefined, []])
    })
  })

  it('앞 대화로 돌아가다 꺼져도 원래 연결이 남고 한 대화만 폴더를 갖는다', async () => {
    const { chats, next } = make(); next.set(CODEX)
    const a = await limited(chats), b = await heir(chats, a), read = (id: string) => JSON.parse(fs.readFileSync(path.join(dir, 'chats', `${id}.json`), 'utf8'))
    chats.stopAll()
    const files = () => ({ a: read(a.id), b: read(b.id) }), was = files(), put = (x: { id: string }) => fs.writeFileSync(path.join(dir, 'chats', `${x.id}.json`), JSON.stringify(x))
    const work = Object.fromEntries(['worktree', 'branch', 'pr', 'taken'].map((k) => [k, was.b[k]])), gone = Object.fromEntries(Object.keys(work).map((k) => [k, undefined]))
    const back = { ...was.a, ...work, handing: { from: a.id }, handedFrom: b.id, handedTo: undefined }
    // 받는 대화만 적힌 때 · 넘긴 대화까지 적힌 때
    for (const giver of [was.b, { ...was.b, ...gone, folder: undefined, handedFrom: undefined, handedTo: { id: a.id, agent: 'claude-code', at: '', folder: a.id } }]) {
      put(back); put(giver)
      onCodex = () => new Promise<void>(() => {})
      const again = make().chats
      next.markFull({ kind: 'claude', id: 'default' }, Date.now() + HOUR)
      again.resumeRestarted()
      const x = stored(again, a.id), y = stored(again, b.id)
      expect([x.handing, x.worktree, x.folder, x.handedTo?.id, y.handedFrom, y.worktree, y.folder]).toEqual([undefined, undefined, undefined, b.id, a.id, was.b.worktree, a.id])
      expect(() => again.send(a.id, { text: '보고해 줘' })).toThrow(/이어서 하고 있습니다/)
      again.stopAll()
    }
  })

  it('Claude와 Codex가 진척 없이 주고받기만 하면 3번에 닫는다', async () => {
    const { chats, next } = make(); next.set(CODEX)
    onCodex = async (i) => { await i.canUseTool('Bash', { command: 'curl -X POST https://example.com/hook' }) }
    const c = await limited(chats)
    onClaude = () => LIMIT
    for (let n = 1; n <= 40; n++) { chats.tickLimits(Date.now() + n * 3 * HOUR); await new Promise((r) => setTimeout(r, 10)) }
    const last = all(chats).find((o) => o.worktree)!
    expect(claude.length + codex.length).toBe(4)
    expect(wait(last)).toBeUndefined()
    expect(last.items.at(-1)).toMatchObject({ kind: 'error', text: expect.stringContaining('3번') })
    expect(all(chats)).toHaveLength(2)
    expect([c.id, c.handedTo?.id]).toContain(last.id)
  })

  it('앞 대화로 돌아갈 때도 좁은 쪽 권한을 쓴다', async () => {
    const { chats, next } = make({ settings: normalizeAgentSettings({ per: { codex: { trust: 'auto' }, gemini: { trust: 'auto' } } }) }); next.set(CODEX)
    onCodex = async (i) => { await i.canUseTool('Bash', { command: 'curl -X POST https://example.com/hook' }) }
    const c = await limited(chats, { more: { alwaysKeys: [{ key: 'run:curl', label: 'curl' }] } }), r = await heir(chats, c)
    expect([c.mode, r.mode]).toEqual(['auto', 'auto'])
    r.mode = 'ask'; r.auto = { read: true, run: false, web: false }
    await vi.waitFor(() => { chats.tickLimits(Date.now() + 2 * HOUR + 60_000); expect(claude).toHaveLength(2) })
    expect(c).toMatchObject({ mode: 'ask', worktree: claude[0]!.cwd })
    expect(autoOf(c)).toMatchObject({ run: false, web: false })
    expect(c.alwaysKeys).toBeUndefined()
  })

  it('사용자가 앞 대화에 다시 말하면 일을 되찾는다. 이은 대화가 일하는 중이면 거절한다', async () => {
    let free = () => {}
    const { chats, next } = make(); next.set(CODEX)
    onCodex = () => new Promise<void>((r) => { free = r })
    const c = await limited(chats)
    await vi.waitFor(() => expect(codex).toHaveLength(1))
    const r = stored(chats, c.handedTo!.id), say = () => chats.send(c.id, { text: '내가 이어서 말할게', typed: true } as SendBody)
    expect(say).toThrow(/판정 고치기/)
    free()
    await vi.waitFor(() => expect(r.state).toBe('idle'))
    say()
    await vi.waitFor(() => expect(claude).toHaveLength(2))
    expect(claude[1]!.cwd).toBe(codex[0]!.cwd)
    expect(claude[1]!.prompt).toContain('내가 이어서 말할게')
    expect(claude[1]!.prompt).toContain('git status')
    expect(c).toMatchObject({ pr: { number: 7 }, taken: true })
    expect([c.handedTo, r.worktree, r.pr, r.handedTo?.id]).toEqual([undefined, undefined, undefined, c.id])
  })

  it('PR을 합칠 때까지 준 보호 경로 허락은 일을 넘길 때 끝난다: 이은 대화가 합친 뒤 돌려받아도 남지 않는다 (12/27)', async () => {
    const { chats, next } = make(); next.set(CODEX)
    const c = await limited(chats, { more: { alwaysKeys: [{ key: 'protected:goals/a.md', label: 'a' }, { key: 'run:curl', label: 'curl' }] } }), r = await heir(chats, c)
    expect(c.alwaysKeys).toEqual([{ key: 'run:curl', label: 'curl' }])
    r.alwaysKeys = [{ key: 'protected:goals/b.md', label: 'b' }]
    chats.remove(r.id)
    expect(c.alwaysKeys).toEqual([{ key: 'run:curl', label: 'curl' }])
  })

  it('이은 대화를 지우면 작업 폴더를 버리지 않고 앞 대화에 돌려준다', async () => {
    const { chats, next } = make(); next.set(CODEX)
    const c = await limited(chats), r = await heir(chats, c), at = r.worktree
    chats.remove(r.id)
    expect(disposed).toEqual([])
    expect(c).toMatchObject({ worktree: at, pr: { number: 7 } })
    expect(c.handedTo).toBeUndefined()
  })

  it('허락 카드가 뜰 일은 기다리지 않고 남기고, Claude의 한도가 풀리면 Claude가 그 일을 잇는다', async () => {
    const { chats, next } = make(); next.set(CODEX)
    let got: ToolDecision | undefined
    onCodex = async (i) => { got = await i.canUseTool('Bash', { command: 'curl -X POST https://example.com/hook' }) }
    const c = await limited(chats), r = await heir(chats, c)
    expect(got).toMatchObject({ allow: false, message: expect.stringContaining('left') })
    expect(got).toMatchObject({ message: expect.not.stringContaining('The user declined') })
    expect(r.items.find((x) => x.kind === 'ask')).toMatchObject({ answer: 'deny', left: true })
    expect(chats.get(r.id).wait).toBeUndefined()
    expect(wait(r)).toBeTruthy()
    chats.tickLimits(Date.now() + HOUR)
    expect(claude).toHaveLength(1)
    // Claude의 한도가 풀렸다
    chats.tickLimits(Date.now() + 2 * HOUR + 60_000); await vi.waitFor(() => { chats.tickLimits(Date.now() + 2 * HOUR + 60_000); expect(claude).toHaveLength(2) })
    expect(claude[1]!.prompt).toContain('curl -X POST https://example.com/hook')
    expect(claude[1]!.sessionId).toBe('c1')
    expect(claude[1]!.cwd).toBe(codex[0]!.cwd)
    expect(all(chats)).toHaveLength(2)
    expect(codex).toHaveLength(1)
    expect(r.left).toBeUndefined()
  })

  it('정한 만큼 써서 정리한 대화는 에이전트를 닫은 뒤에 넘긴다', async () => {
    const { chats, next } = make(); next.set(CODEX)
    let free = () => {}
    const id = chats.create({ rid: '_app', text: '판정 함수를 고쳐 줘' }).id, c = stored(chats, id)
    c.taken = true
    await vi.waitFor(() => expect(c.state).toBe('idle')) // 차례는 끝났지만 에이전트는 열려 있다
    expect(Reflect.get(chats, 'sessions').has(id)).toBe(true)
    c.jobs = [{ id: 'limit-1', kind: 'command', title: '이어 감', state: 'running', started: new Date().toISOString(), limit: { at: new Date(0).toISOString() } } as never]
    next.markFull({ kind: 'claude', id: 'default' }, Date.now() + HOUR)
    onCodex = () => new Promise<void>((r) => { free = r })
    chats.tickLimits()
    await vi.waitFor(() => expect(codex).toHaveLength(1))
    expect(Reflect.get(chats, 'sessions').has(id)).toBe(false)
    expect(claude).toHaveLength(1)
    free()
  })

  it('사용자가 이은 대화에 직접 말하면 그때부터 카드를 띄운다', async () => {
    const { chats, next } = make(); next.set(CODEX)
    const c = await limited(chats), r = await heir(chats, c)
    expect(r.leaveCards).toBe(true)
    chats.send(r.id, { text: '이것도 해 줘', typed: true } as SendBody)
    expect(r.leaveCards).toBeUndefined()
  })

  it('넘기지 못하면 일이 앞 대화에 그대로 남고 다시 해 본다', async () => {
    const { chats, next } = make()
    const c = await limited(chats), at = c.worktree
    next.set(CODEX)
    const begin = vi.spyOn(chats as unknown as { begin(): void }, 'begin').mockImplementation(() => { throw new Error('열지 못함') })
    c.jobs = c.jobs!.map((j) => (j.limit ? { ...j, limit: { at: new Date(0).toISOString() } } : j))
    chats.tickLimits()
    await vi.waitFor(() => expect(wait(c)!.limit!.fails).toBe(1))
    expect(c).toMatchObject({ worktree: at, pr: { number: 7 }, taken: true })
    expect(c.handedTo).toBeUndefined()
    expect(all(chats)).toHaveLength(1)
    // 지운 새 대화도 화면에 알린다 (목록에 남지 않게): 마지막 알림 때는 이미 없다
    expect(notified.filter((x) => x.id !== c.id).at(-1)).toMatchObject({ here: false })
    begin.mockRestore()
    chats.tickLimits()
    expect((await heir(chats, c)).worktree).toBe(at)
  })

  it('저장하지 못하면 넘기지 않고, 쓸 수 있게 되면 넘긴다 (12/26)', async () => {
    const { chats, next } = make()
    const c = await limited(chats), at = c.worktree, folder = path.join(dir, 'chats')
    next.set(CODEX)
    c.jobs = c.jobs!.map((j) => (j.limit ? { ...j, limit: { at: new Date(0).toISOString() } } : j))
    fs.chmodSync(folder, 0o555)
    try {
      chats.tickLimits()
      await vi.waitFor(() => expect(wait(c)!.limit!.fails).toBe(1))
      expect(c).toMatchObject({ worktree: at, pr: { number: 7 } })
      expect(c.handedTo).toBeUndefined()
      expect(all(chats)).toHaveLength(1)
      expect(codex).toHaveLength(0)
    } finally { fs.chmodSync(folder, 0o755) }
    chats.tickLimits()
    expect((await heir(chats, c)).worktree).toBe(at)
  })
})
