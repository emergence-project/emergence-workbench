// 맡긴 명세가 쓰는 대화의 일 (명세 137 PR 2): 조각을 열고, 지금을 읽고, 검토의 결과를 받고, 모두 멈춘다. 흐름은 entrust.test.ts, 고르기는 entrustPick.test.ts
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import Fastify from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent } from './agentChats.js'
import type { SendBody } from './agentChatsBase.js'
import type { AppDocsReader } from './appDocs.js'
import { sampleAppWork, type AppWork } from './appWorktree.js'
import { saveClaudeLimits, setLimitsFile, type ExtraUsage, type Limits } from './agentLimits.js'
import { ClaudeAccounts } from './claudeAccounts.js'
import { NextAccounts } from './nextAccounts.js'
import { mainCi, registerEntrust } from './routes/entrust.js'
import type { RouteContext } from './routes/context.js'

const SPEC = '.agents/specs/5-s.md'
let dir: string, chats: CentralChats, turns: string[], answers: string[], risky: boolean | Error, hold: Promise<void> | undefined
const flow: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
  turns.push(JSON.stringify(input))
  yield { type: 'session', id: 's' }
  await hold
  yield { type: 'text', text: '한 줄 답' }; yield { type: 'result', ok: true }
}
const runner: AgentRunner = Object.assign((...a: Parameters<AgentRunner>) => flow(...a), { side: async () => answers.shift() ?? '[]' })

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-entrust-')); turns = []; answers = []; risky = false; hold = undefined
  const base = sampleAppWork(path.join(dir, 'work'))
  const app: AppWork = {
    ...base,
    async open(id, o, use) { const at = await base.prepare(id); o.claim!.title('# 5 보기\n'); return use({ dir: at.dir, branch: at.branch, pr: { number: 41, url: 'https://x/pull/41' } }) },
    openPrs: async () => [],
    diff: async () => [{ file: 'src/a.ts', added: 1, removed: 0, state: 'M', patch: '+1' }] as unknown as Awaited<ReturnType<NonNullable<AppWork['diff']>>>,
    risk: async () => { if (risky instanceof Error) throw risky; return risky ? { number: 41, head: 'h', files: ['src/a.ts'] } : undefined },
  }
  chats = new CentralChats({ dir: path.join(dir, 'chats'), runner, limit: 8, app, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS })
})
afterEach(() => { chats.stopAll(); fs.rmSync(dir, { recursive: true, force: true }) })
const open = async () => (await chats.entrust.open({ spec: SPEC, unit: 'PR 1' }, '맡아 주세요', 'default', 'r1')).chat
const state = (id: string, s: string) => vi.waitFor(async () => expect((await chats.entrust.look(id)).state).toBe(s))

describe('조각의 대화', () => {
  it('새 대화로 열고, 같은 조각은 그 대화를 준다. 끝난 차례는 쉬는 것이고 앱의 말은 사용자의 말로 세지 않는다', async () => {
    const id = await open()
    expect(await chats.entrust.open({ spec: SPEC, unit: 'PR 1' }, 'x', 'default', 'r2')).toEqual({ chat: id, opened: false })
    // 이번 실행이 만든 대화만 제 것으로 본다
    const u = { spec: SPEC, unit: 'PR 1' }
    expect([chats.entrust.mine(u, 'r1'), chats.entrust.mine(u, 'r2'), chats.entrust.mine({ ...u, unit: 'PR 2' }, 'r1')]).toEqual([id, undefined, undefined])
    await state(id, 'idle')
    expect(await chats.entrust.look(id)).toMatchObject({ pr: 41, last: '한 줄 답' })
    chats.entrust.say(id, '이어서', 'PROMPT')
    await state(id, 'idle')
    expect(turns.at(-1)).toContain('PROMPT')
    expect(chats.get(id).items.filter((x) => x.kind === 'user').at(-1)).toMatchObject({ text: '이어서', auto: true })
    expect((await chats.entrust.look('20260101-00000000')).state).toBe('gone')
  })

  it('모두 멈추면 도는 차례를 사용자가 멈춘 것으로 끝낸다. 보관한 대화도 사용자의 것이다', async () => {
    let free = () => {}
    hold = new Promise((r) => { free = r })
    const id = await open()
    await state(id, 'live')
    chats.entrust.quiet(id, 'user'); free()
    await state(id, 'user')
    expect(chats.stoppedByUser(id)).toBe(true)
    expect(await chats.entrust.look(id)).not.toHaveProperty('away')
    chats.archive(id, true)
    expect(await chats.entrust.look(id)).toMatchObject({ state: 'user', away: 'archived' })
  })

  it('사용자가 직접 친 말로 연 차례를 알린다 (L4)', async () => {
    const id = await open()
    await state(id, 'idle')
    let free = () => {}
    hold = new Promise((r) => { free = r })
    chats.entrust.say(id, '이어서', 'P'); await state(id, 'live')
    expect(await chats.entrust.look(id)).not.toHaveProperty('byUser')
    free(); await state(id, 'idle')
    hold = new Promise((r) => { free = r })
    chats.send(id, { text: '이것도 봐 줘', typed: true } as SendBody); await state(id, 'live')
    expect(await chats.entrust.look(id)).toMatchObject({ byUser: true })
    free()
  })

  it('고위험인지 읽는다. 읽지 못하면 아니라고 하지 않는다', async () => {
    const id = await open()
    expect(await chats.entrust.risk(id)).toBe('no')
    risky = true
    expect(await chats.entrust.risk(id)).toBe('yes')
    risky = new Error('gh')
    expect(await chats.entrust.risk(id)).toBe('unread')
  })

  it('독립 검토의 결과는 중앙을 깨우지 않고 받는다: 지적 없음 · 실패', async () => {
    const id = await open(), wakes = vi.spyOn(chats as unknown as { note(): void }, 'note')
    await state(id, 'idle')
    await chats.entrust.review(id)
    await vi.waitFor(() => expect(chats.entrust.reviewed(id)).toEqual({ running: false, found: [] }))
    runner.side = async () => { throw new Error('모델 오류') }
    try {
      await chats.entrust.review(id)
      await vi.waitFor(() => expect(chats.entrust.reviewed(id)).toMatchObject({ running: false, error: '모델 오류' }))
    } finally { runner.side = async () => answers.shift() ?? '[]' }
    expect(wakes).not.toHaveBeenCalled()
  })

  it('중앙이 검토 중에 보류를 풀어도 끝난 것으로 보지 않는다 (L3)', async () => {
    const id = await open()
    await state(id, 'idle')
    let done = (_: string) => {}
    runner.side = () => new Promise((r) => { done = r })
    try {
      await chats.entrust.review(id)
      chats.hold(id, false)
      expect(chats.entrust.reviewed(id)).toMatchObject({ running: true })
      done('[]')
      await vi.waitFor(() => expect(chats.entrust.reviewed(id)).toEqual({ running: false, found: [] }))
    } finally { runner.side = async () => answers.shift() ?? '[]' }
  })
})

describe('계정 (H1 · H2 · M2)', () => {
  const SUB = { oauthAccount: { emailAddress: 'a@example.com', organizationType: 'claude_max', billingType: 'stripe_subscription' } }
  let book: ClaudeAccounts, next: NextAccounts, two: string, many: CentralChats, reads: number, answer: () => Limits | undefined
  const extra = (at: string, on: ExtraUsage, used = 10, ago = 0) => saveClaudeLimits(at, { at: new Date(Date.now() - ago).toISOString(), week: { used }, extra: on })
  const home = () => path.join(dir, 'home', '.claude')
  beforeEach(() => {
    setLimitsFile(path.join(dir, 'limits.json')); reads = 0; answer = () => undefined
    for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CONFIG_DIR']) vi.stubEnv(k, undefined)
    fs.mkdirSync(path.join(dir, 'home')); fs.writeFileSync(path.join(dir, 'home', '.claude.json'), JSON.stringify(SUB))
    book = new ClaudeAccounts(path.join(dir, 'config'), { cli: () => '/usr/bin/true', home: path.join(dir, 'home') })
    two = book.add('둘').accounts.at(-1)!.id; fs.writeFileSync(path.join(book.dirOf(two)!, '.claude.json'), JSON.stringify(SUB))
    book.setRole('app', 'default')
    next = new NextAccounts(path.join(dir, 'next.json'), { claude: book })
    const asks: AgentRunner = Object.assign((...a: Parameters<AgentRunner>) => flow(...a), { usage: async () => { reads++; return answer() } })
    many = new CentralChats({ dir: path.join(dir, 'many'), runner: asks, limit: 8, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS, accounts: { claude: book }, next })
  })
  afterEach(() => { many.stopAll(); vi.unstubAllEnvs(); setLimitsFile(undefined) })

  it('시작한 직후 추가 사용량을 모르면 열지 않고, 도는 동안 새로 읽어 연다', async () => {
    extra(home(), 'off', 10, 11 * 60_000)
    expect(many.entrust.account()).toMatchObject({ why: expect.stringContaining('확인하지 못') })
    expect(many.entrust.paid()).toMatchObject({ asking: true })
    expect(reads).toBe(0)
    answer = () => ({ at: new Date().toISOString(), week: { used: 10 }, extra: 'off' })
    many.entrust.refresh()
    await vi.waitFor(() => expect(many.entrust.account()).toEqual({ id: 'default' }))
    expect(many.entrust.paid()).toBeUndefined()
  })

  it('읽지 못한 계정은 다시 읽되 부를 때마다 읽지는 않는다', async () => {
    for (let i = 0; i < 5; i++) { many.entrust.refresh(); await new Promise((r) => setTimeout(r, 5)) }
    expect(reads).toBe(2) // 계정 둘을 한 번씩
  })

  it('정한 값까지 썼거나 돈이 들 수 있는 계정은 건너뛴다. 목록에 없는 계정의 값은 옮길 때와 같다', () => {
    extra(home(), 'off', 85); extra(book.dirOf(two)!, 'off', 10)
    expect(many.entrust.account()).toEqual({ id: 'default' }) // 이어서 할 계정을 정하지 않았으면 끝까지
    next.set([{ kind: 'claude', id: two, upTo: 80 }])
    expect(many.entrust.account()).toEqual({ id: two })
    extra(book.dirOf(two)!, 'on')
    expect(many.entrust.account()).toMatchObject({ why: expect.stringMatching(/80%까지 썼거나.*추가 사용량이 켜져/) })
  })

  it('독립 검토는 대화의 계정이 아니라 기본 계정의 돈을 본다: 추가 사용량 · 환경의 API 키 · 바꾼 기본 계정', () => {
    extra(home(), 'off'); extra(book.dirOf(two)!, 'on')
    expect(many.entrust.paid()).toBeUndefined()
    book.setRole('base', two)
    expect(many.entrust.paid()).toMatchObject({ why: expect.stringContaining('추가 사용량') })
    book.setRole('base', 'default'); vi.stubEnv('ANTHROPIC_API_KEY', 'x')
    expect(many.entrust.paid()).toMatchObject({ why: expect.stringContaining('API') })
  })
})

describe('화면의 길', () => {
  it('main의 검사는 취소된 것을 건너뛰고 마지막으로 끝난 것을 본다 (C6)', async () => {
    const of = (...c: string[]) => mainCi(async () => JSON.stringify(c.map((conclusion) => ({ conclusion }))), dir)
    expect(await of('cancelled', 'success', 'failure')).toBe('ok')
    expect(await of('failure', 'success')).toBe('fail')
    expect(await of()).toBe('unknown')
  })

  it('에이전트는 고르거나 시작하거나 멈추지 못한다', async () => {
    const app = Fastify(), docs = { facts: async () => null, file: async () => null } as unknown as AppDocsReader
    app.setErrorHandler((e: Error & { status?: number }, _q, r) => { void r.status(e.status ?? 500).send({ error: e.message }) })
    registerEntrust(app, { opts: { configDir: dir }, agentChats: chats } as unknown as RouteContext, { docs, list: async () => { throw new Error('쓰지 않음') }, root: dir, gh: async () => '[]', refresh: async () => {} })
    const call = (method: 'PUT' | 'POST', url: string, payload: object, headers: Record<string, string>) => app.inject({ method, url, payload, headers }).then((r) => r.statusCode)
    for (const headers of [{}, { 'x-rw-screen': '1', 'x-rw-agent': 'a' }] as Record<string, string>[]) {
      expect(await call('PUT', '/api/entrust', { list: [] }, headers)).toBe(403)
      for (const act of ['start', 'stop', 'read']) expect(await call('POST', '/api/entrust/act', { act }, headers)).toBe(403)
    }
    expect((await app.inject('/api/entrust')).json()).toEqual({ list: [], run: null, report: null, stopHour: 8 })
    expect((await app.inject('/api/entrust/unread')).json()).toEqual({ at: null })
    await app.close()
  })
})
