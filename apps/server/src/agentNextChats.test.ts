// 한도 뒤에 이어 가기와 다른 계정으로 잇기 (명세 137 PR 1, C1 · C2 · C3 · C12 · C16). 진짜 계정은 쓰지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import type { ChatItem } from '@rw/core/contract/agentChats'
import Fastify from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { saveClaudeLimits, setLimitsFile } from './agentLimits.js'
import { NEXT_GAP_MS, UNKNOWN_MS } from './agentNextChats.js'
import type { SendBody } from './agentChatsBase.js'
import type { StoredJob } from './agentJobs.js'
import { ClaudeAccounts } from './claudeAccounts.js'
import { NextAccounts } from './nextAccounts.js'
import { registerNextAccounts } from './routes/nextAccounts.js'
import { sampleAppWork, type AppWork } from './appWorktree.js'

const MIN = 60_000, HOUR = 60 * MIN
const LIMIT = "You've hit your 5-hour limit · resets in 2h"
const SUB = { oauthAccount: { emailAddress: 'a@example.com', organizationType: 'claude_max', billingType: 'stripe_subscription' } }

describe('한도 뒤에 이어 가기', () => {
  let dir: string, seen: RunInput[], answer: (i: RunInput) => string | undefined, hold: Map<string, () => void>
  const made: CentralChats[] = []
  // answer가 글을 주면 그 오류로 끝난다. 지시에 [hold]가 있으면 풀 때까지 돈다
  const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    const error = answer(input)
    if (error) { yield { type: 'result', ok: false, error }; return }
    yield { type: 'text', text: '일하는 중' }
    if (input.prompt.includes('[hold]') && !input.prompt.includes('사용량 한도')) {
      await new Promise<void>((r) => { hold.set(input.chat!, r); input.signal.addEventListener('abort', () => r()) })
      const more = input.inbox?.drain() ?? []
      for (const m of more) seen.push({ ...input, prompt: m.prompt })
      yield { type: 'text', text: '한 것: 하나\n남은 것: 둘' }
    }
    yield { type: 'result', ok: true }
  }
  const accounts = () => {
    const home = path.join(dir, 'home'); fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify(SUB))
    const book = new ClaudeAccounts(path.join(dir, 'config'), { cli: () => '/usr/bin/true', home })
    return book
  }
  const add = (book: ClaudeAccounts, name: string, cfg: object = SUB) => { const id = book.add(name).accounts.at(-1)!.id; fs.writeFileSync(path.join(book.dirOf(id)!, '.claude.json'), JSON.stringify(cfg)); return id }
  const make = (o: { book?: ClaudeAccounts; next?: NextAccounts; app?: AppWork } = {}) => {
    const chats = new CentralChats({ dir: path.join(dir, 'chats'), runner, limit: 8, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS, ...(o.book && { accounts: { claude: o.book } }), ...(o.next && { next: o.next }), ...(o.app && { app: o.app }) })
    made.push(chats)
    return chats
  }
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-next-')); seen = []; answer = () => undefined; hold = new Map(); setLimitsFile(path.join(dir, 'limits.json')); for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CONFIG_DIR', 'OPENAI_API_KEY', 'CODEX_API_KEY']) vi.stubEnv(k, undefined) })
  afterEach(() => { vi.unstubAllEnvs(); for (const r of hold.values()) r(); for (const c of made.splice(0)) c.stopAll(); setLimitsFile(undefined); fs.rmSync(dir, { recursive: true, force: true }) })
  const state = (chats: CentralChats, id: string, s: string) => vi.waitFor(() => expect(chats.get(id).state).toBe(s))
  const wait = (chats: CentralChats, id: string) => chats.get(id).jobs?.find((j) => j.id.startsWith('limit-'))
  const open = (chats: CentralChats, text = '계산을 해 줘') => chats.create({ rid: 'p', text }).id
  const limitedChat = async (chats: CentralChats, text?: string) => { answer = () => LIMIT; const id = open(chats, text); await state(chats, id, 'error'); answer = () => undefined; return id }
  const again = () => seen.filter((s) => s.prompt.includes('사용량 한도'))

  it('풀리는 때에 저절로 이어 가고 마지막 지시를 함께 넘긴다. 그 전에는 보내지 않는다 (C1)', async () => {
    const chats = make(), id = await limitedChat(chats)
    expect(wait(chats, id)).toMatchObject({ state: 'running', stoppable: true, title: expect.stringMatching(/에 저절로 이어 감$/) })
    chats.tickLimits(Date.now() + 119 * MIN)
    expect(again()).toHaveLength(0)
    chats.tickLimits(Date.now() + 2 * HOUR + 1000)
    await state(chats, id, 'idle')
    expect(again()).toHaveLength(1)
    expect(again()[0]!.prompt).toContain('멈춘 차례의 마지막 지시:\n> 계산을 해 줘')
    const last = chats.get(id).items.filter((x): x is Extract<ChatItem, { kind: 'user' }> => x.kind === 'user').at(-1)!
    expect(last).toMatchObject({ auto: true, resumed: true })
    expect(last.point).toBeUndefined()
    expect(wait(chats, id)!.state).toBe('done')
  })

  it('그사이 앱이 다시 켜져도 한 번만 잇는다 (C1)', async () => {
    const chats = make(), id = await limitedChat(chats)
    chats.stopAll()
    const two = make()
    expect(wait(two, id)!.state).toBe('running')
    two.resumeRestarted()
    expect(again()).toHaveLength(0)
    two.tickLimits(Date.now() + 3 * HOUR); two.tickLimits(Date.now() + 4 * HOUR)
    await state(two, id, 'idle')
    two.stopAll()
    const three = make()
    three.resumeRestarted(); three.tickLimits(Date.now() + 9 * HOUR)
    expect(again()).toHaveLength(1)
  })

  it('보관 · 새 말 · 줄의 ×는 이어 가기를 지우고, 카드를 기다리면 잇지 않고, 에이전트의 확인 예약은 그대로 둔다 (C2)', async () => {
    const chats = make(), archived = await limitedChat(chats), said = await limitedChat(chats), closed = await limitedChat(chats), card = await limitedChat(chats)
    chats.setAlarm(closed, { minutes: 60, check: '로그' })
    chats.archive(archived, true)
    chats.send(said, { text: '새 말', typed: true } as SendBody)
    await chats.stopJob(closed, wait(chats, closed)!.id)
    const c = Reflect.get(chats, 'chats').get(card)
    c.items.push({ kind: 'ask', at: new Date().toISOString(), id: 'm', tool: 'mockup', summary: 'x', mockup: { files: ['a.html'] } })
    await state(chats, said, 'idle')
    for (const id of [archived, said, closed]) expect(wait(chats, id)!.state).toBe('stopped')
    expect(chats.get(closed).jobs!.find((j) => j.id.startsWith('alarm-'))!.state).toBe('running')
    chats.tickLimits(Date.now() + 3 * HOUR); chats.tickLimits(Date.now() + 4 * HOUR)
    expect(again()).toHaveLength(0)
    expect(wait(chats, card)!.state).toBe('running')
  })

  it('사용자가 멈춘 대화와 돈의 한도로 멈춘 대화는 이어 가지 않는다 (C2 · C12)', async () => {
    const chats = make()
    for (const e of ["You've hit your monthly spend limit · resets Jan 1", 'You have reached your specified API usage limits. You will regain access on 2027-01-01', 'Your credit balance is too low to access the Anthropic API']) {
      answer = () => e
      const id = open(chats); await state(chats, id, 'error')
      expect(wait(chats, id), e).toBeUndefined()
    }
    answer = () => undefined
    const id = open(chats, '[hold]')
    await vi.waitFor(() => expect(hold.has(id)).toBe(true))
    chats.stop(id, 'user')
    await state(chats, id, 'stopped')
    expect(wait(chats, id)).toBeUndefined()
  })

  it('한도가 풀리면 계정마다 하나를 먼저 잇고, 다시 걸리면 나머지를 보내지 않는다. 잘 돌면 1분마다 하나씩 (C3)', async () => {
    const chats = make(), ids = [await limitedChat(chats), await limitedChat(chats), await limitedChat(chats)], t0 = Date.now() + 2 * HOUR + 1000
    answer = () => "You've hit your 5-hour limit · resets in 5h"
    chats.tickLimits(t0)
    expect(again()).toHaveLength(1)
    await state(chats, ids[0]!, 'error')
    chats.tickLimits(t0 + 2 * MIN)
    expect(again()).toHaveLength(1)
    for (const id of ids) expect(wait(chats, id)!.state).toBe('running')
    answer = () => undefined
    const t1 = Date.now() + 5 * HOUR + 1000
    chats.tickLimits(t1); chats.tickLimits(t1 + 1000)
    expect(again()).toHaveLength(2)
    await vi.waitFor(() => expect(seen.length).toBe(5))
    await vi.waitFor(() => expect(ids.filter((id) => chats.get(id).state === 'idle')).toHaveLength(1))
    for (const [i, n] of [[1, 3], [2, 4]] as const) {
      chats.tickLimits(t1 + i * (NEXT_GAP_MS + 1000))
      expect(again()).toHaveLength(n)
      await vi.waitFor(() => expect(ids.filter((id) => chats.get(id).state === 'idle')).toHaveLength(n - 1))
    }
  })

  it('때를 모르면 30분 뒤에 다시 보고, 5시간과 이번 주가 모두 찼으면 늦은 쪽을 기다린다', async () => {
    const book = accounts(), chats = make({ book })
    answer = () => "You've hit your usage limit"
    const a = open(chats); await state(chats, a, 'error')
    const at = (id: string) => Date.parse((Reflect.get(chats, 'chats').get(id).jobs as StoredJob[]).find((j) => j.limit)!.limit!.at)
    expect(Math.abs(at(a) - Date.now() - UNKNOWN_MS)).toBeLessThan(5000)
    const week = new Date(Date.now() + 50 * HOUR).toISOString()
    saveClaudeLimits(path.join(dir, 'home/.claude'), { five: { used: 100, resetsAt: new Date(Date.now() + HOUR).toISOString() }, week: { used: 100, resetsAt: week }, at: new Date().toISOString() })
    const b = await limitedChat(chats)
    expect(new Date(at(b)).toISOString()).toBe(week)
  })

  it('한도에 걸리면 목록의 다음 Claude 계정이 같은 대화를 바로 잇는다. 돈을 내게 된 계정은 건너뛴다 (C12)', async () => {
    const book = accounts(), paid = add(book, '둘'), ok = add(book, '셋'), next = new NextAccounts(path.join(dir, 'next.json'), { claude: book }), chats = make({ book, next })
    book.setRole('project', 'default')
    next.set([{ kind: 'claude', id: paid, upTo: 80 }, { kind: 'claude', id: ok, upTo: 80 }])
    fs.writeFileSync(path.join(book.dirOf(paid)!, '.claude.json'), JSON.stringify({ oauthAccount: { ...SUB.oauthAccount, hasExtraUsageEnabled: true } }))
    answer = (i) => (i.env?.CLAUDE_CONFIG_DIR ? undefined : LIMIT)
    const id = open(chats)
    await state(chats, id, 'idle')
    expect(chats.get(id)).toMatchObject({ account: ok, accountBy: 'pick' })
    expect(seen.map((s) => s.env?.CLAUDE_CONFIG_DIR)).toEqual([undefined, book.dirOf(ok)])
    // 그 계정까지 막히면 기다린다
    answer = () => LIMIT
    chats.send(id, { text: '더' })
    await state(chats, id, 'error')
    expect(wait(chats, id)).toMatchObject({ state: 'running', title: expect.stringMatching(/에 저절로 이어 감$/) })
    expect(seen).toHaveLength(3)
  })

  it('쓴 만큼 돈을 내는 계정과 종류를 모르는 계정은 목록에 넣지 못한다 (C12)', () => {
    const book = accounts(), next = new NextAccounts(path.join(dir, 'next.json'), { claude: book })
    const bad = [add(book, '콘솔', { oauthAccount: { emailAddress: 'c@example.com', billingType: 'prepaid' } }), add(book, '모름', { oauthAccount: { emailAddress: 'd@example.com' } }), add(book, '추가', { oauthAccount: { ...SUB.oauthAccount, hasExtraUsageEnabled: true } }), add(book, '로그아웃', {})]
    for (const id of bad) {
      expect(() => next.set([{ kind: 'claude', id, upTo: 80 }])).toThrow()
      expect(next.state().choices.find((c) => c.id === id)!.why).toBeTruthy()
    }
    const ok = add(book, '구독')
    expect(next.set([{ kind: 'claude', id: ok, upTo: 90 }]).list).toEqual([expect.objectContaining({ id: ok, upTo: 90 })])
    expect(new NextAccounts(path.join(dir, 'next.json'), { claude: book }).list()).toEqual([{ kind: 'claude', id: ok, upTo: 90 }])
    vi.stubEnv('ANTHROPIC_API_KEY', 'x')
    expect(next.why({ kind: 'claude', id: ok })).toContain('API')
  })

  describe('정한 만큼 쓰면 옮기기 (C16)', () => {
    const setup = () => {
      const book = accounts(), two = add(book, '둘'), next = new NextAccounts(path.join(dir, 'next.json'), { claude: book })
      for (const r of ['central', 'feedback', 'app'] as const) book.setRole(r, 'default')
      next.set([{ kind: 'claude', id: two, upTo: 80 }])
      return { book, two, chats: make({ book, next, app: sampleAppWork(path.join(dir, 'work')) }) }
    }
    const use = (used: number) => saveClaudeLimits(path.join(dir, 'home/.claude'), { five: { used, resetsAt: new Date(Date.now() + HOUR).toISOString() }, at: new Date().toISOString() })
    const task = async (chats: CentralChats, taken: boolean) => {
      const id = chats.create({ rid: '_app', text: '일 [hold]' }).id
      if (taken) Reflect.get(chats, 'chats').get(id).taken = true
      await vi.waitFor(() => expect(hold.has(id)).toBe(true))
      return id
    }
    it('맡긴 일은 하던 차례에서 올리고 정리한 뒤 다음 계정이 잇는다. 부탁은 한 번만', async () => {
      const { two, chats } = setup(), id = await task(chats, true)
      use(79); chats.tickLimits()
      expect(chats.get(id).items.filter((x) => x.kind === 'user')).toHaveLength(1)
      use(81); chats.tickLimits(); chats.tickLimits()
      expect(chats.get(id).items.filter((x) => x.kind === 'user')).toHaveLength(2)
      expect(chats.get(id).account).toBeUndefined()
      hold.get(id)!()
      await vi.waitFor(() => expect(chats.get(id)).toMatchObject({ state: 'idle', account: two }))
      expect(seen[1]!.prompt).toContain('app_submit')
      expect(seen.at(-1)!.prompt).toContain('다른 계정으로 바꿨습니다')
      expect(seen.at(-1)!.cwd).toBe(seen[0]!.cwd)
    })
    it('사용자가 직접 연 대화는 정한 값으로 옮기지 않는다', async () => {
      const { chats } = setup(), id = await task(chats, false)
      use(95); chats.tickLimits()
      expect(chats.get(id).items.filter((x) => x.kind === 'user')).toHaveLength(1)
    })
    it('정리하기 전에 한도에 걸려 멈추면 고친 파일을 그대로 두고 다음 계정이 같은 폴더에서 잇는다', async () => {
      const { two, chats } = setup()
      answer = (i) => { if (i.env?.CLAUDE_CONFIG_DIR) return undefined; fs.writeFileSync(path.join(i.cwd, 'half.txt'), '반쯤'); return LIMIT }
      const id = chats.create({ rid: '_app', text: '일' }).id
      await vi.waitFor(() => expect(chats.get(id)).toMatchObject({ state: 'idle', account: two }))
      expect(seen[1]!.cwd).toBe(seen[0]!.cwd)
      expect(fs.readFileSync(path.join(seen[1]!.cwd, 'half.txt'), 'utf8')).toBe('반쯤')
    })
  })
})

describe('이어서 할 계정 라우트', () => {
  it('차례와 값을 읽고 바꾼다. 콘솔 계정과 에이전트의 요청은 거절한다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-next-route-')), app = Fastify()
    try {
      app.setErrorHandler((e: Error & { status?: number }, _q, r) => r.status(e.status ?? 500).send({ error: e.message }))
      const book = new ClaudeAccounts(dir, { cli: () => '/usr/bin/true', home: dir }), console_ = book.add('콘솔', 'console').accounts.at(-1)!.id
      registerNextAccounts(app, new NextAccounts(path.join(dir, 'next.json'), { claude: book }, { sample: true }), { remote: () => null, fetch })
      const put = (list: unknown, headers = {}) => app.inject({ method: 'PUT', url: '/api/next-accounts', payload: { list }, headers })
      expect((await app.inject('/api/next-accounts')).json()).toMatchObject({ list: [], choices: [{ id: 'default' }, { id: console_, why: expect.stringContaining('콘솔') }] })
      expect((await put([{ kind: 'claude', id: 'default', upTo: 90 }])).json()).toMatchObject({ list: [{ id: 'default', upTo: 90, used: 62 }] })
      expect((await put([{ kind: 'claude', id: console_, upTo: 80 }])).statusCode).toBe(409)
      expect((await put([{ kind: 'gemini', id: 'default', upTo: 80 }])).statusCode).toBe(400)
      expect((await put([], { 'x-rw-agent': '1' })).statusCode).toBe(403)
    } finally { await app.close(); fs.rmSync(dir, { recursive: true, force: true }) }
  })
})
