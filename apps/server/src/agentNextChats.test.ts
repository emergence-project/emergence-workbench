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
import { EXTRA_FRESH_MS, noteClaudeLimit, saveClaudeLimits, setLimitsFile, type ExtraUsage } from './agentLimits.js'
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

/** 앱이 계정 옮기기를 물으면 바로 옮기는 중앙 (PR 2: 옮기는 것은 중앙이 정한다. 묻는 길은 agentMove.test.ts) */
class Agreeing extends CentralChats {
  protected override askMove(c: { id: string }, _to: unknown, at: number): void { queueMicrotask(() => { try { this.moveChat(c.id, undefined, at) } catch { /* 옮길 수 없으면 기다린다 */ } }) }
}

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
    extra(path.join(home, '.claude'), 'off')
    return book
  }
  /** 추가 사용량을 물어본 답 (agentLimits.ts) */
  const extra = (at: string, on: ExtraUsage, when = Date.now()) => saveClaudeLimits(at, { at: new Date(when).toISOString(), extra: on })
  const add = (book: ClaudeAccounts, name: string, cfg: object = SUB) => { const id = book.add(name).accounts.at(-1)!.id, at = book.dirOf(id)!; fs.writeFileSync(path.join(at, '.claude.json'), JSON.stringify(cfg)); extra(at, 'off'); return id }
  const make = (o: { book?: ClaudeAccounts; next?: NextAccounts; app?: AppWork } = {}) => {
    const chats = new Agreeing({ dir: path.join(dir, 'chats'), runner, limit: 8, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS, accounts: { claude: o.book ?? accounts() }, ...(o.next && { next: o.next }), ...(o.app && { app: o.app }) })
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

  it('때를 모르면 말을 보내지 않고 남은 한도만 다시 본다. 한도가 남은 것을 새로 읽은 뒤에만 잇는다', async () => {
    const book = accounts(), next = () => new NextAccounts(path.join(dir, 'next.json'), { claude: book }), chats = make({ book, next: next() }), home = path.join(dir, 'home/.claude')
    answer = () => "You've hit your usage limit"
    const id = open(chats); await state(chats, id, 'error')
    answer = () => undefined
    expect(wait(chats, id)!.title).toMatch(/에 남은 한도를 다시 봄$/)
    for (const h of [1, 5, 30]) chats.tickLimits(Date.now() + h * HOUR)
    expect(again()).toHaveLength(0)
    // 앱을 다시 켜도 그대로다
    chats.stopAll()
    const two = make({ book, next: next() }); two.resumeRestarted(); two.tickLimits(Date.now() + 31 * HOUR)
    expect(again()).toHaveLength(0)
    saveClaudeLimits(home, { five: { used: 100 }, at: new Date(Date.now() + 1000).toISOString(), extra: 'off' })
    two.tickLimits(Date.now() + 32 * HOUR)
    expect(again()).toHaveLength(0)
    saveClaudeLimits(home, { five: { used: 10 }, at: new Date(Date.now() + 2000).toISOString(), extra: 'off' })
    two.tickLimits(Date.now() + 33 * HOUR)
    await state(two, id, 'idle')
    expect(again()).toHaveLength(1)
  })

  it('때를 모르고 막힌 계정은 다른 대화가 받은 한 창짜리 사용량으로 풀리지 않는다', async () => {
    const chats = make(), home = path.join(dir, 'home/.claude')
    answer = () => "You've hit your usage limit"
    const id = open(chats); await state(chats, id, 'error')
    answer = () => undefined
    await new Promise((r) => setTimeout(r, 5))
    noteClaudeLimit(home, { rateLimitType: 'seven_day', utilization: 0.41 })
    chats.tickLimits(Date.now() + HOUR)
    expect(again()).toHaveLength(0)
    expect(wait(chats, id)!.state).toBe('running')
  })

  it('저절로 이은 차례가 로그인과 상관없는 401 글로 멈추면 다른 계정으로 옮기지 않는다', async () => {
    const book = accounts(), two = add(book, '둘'), next = new NextAccounts(path.join(dir, 'next.json'), { claude: book }), chats = make({ book, next })
    book.setRole('project', 'default')
    const id = await limitedChat(chats)
    next.set([{ kind: 'claude', id: two, upTo: 80 }]); next.markFull({ kind: 'claude', id: two }, Date.now() + 3 * HOUR)
    answer = () => 'tool failed: HTTP 401 unauthorized from https://example.com'
    chats.tickLimits(Date.now() + 2 * HOUR + MIN)
    await vi.waitFor(() => expect(seen).toHaveLength(2)); await state(chats, id, 'error')
    expect(wait(chats, id)!.state).toBe('done')
  })

  describe('진척 없이 다시 걸리기', () => {
    /** n번째로 이어 준 뒤 다시 한도에 걸리게 한다 */
    const hit = async (chats: CentralChats, id: string, n: number) => { chats.tickLimits(Date.now() + 3 * HOUR + n * 10 * MIN); await vi.waitFor(() => expect(chats.get(id).state).toBe('error')) }
    it('잇달아 3번이면 닫고 사용자 차례로 남긴다. 사용자가 말하면 다시 센다', async () => {
      const chats = make(), id = await limitedChat(chats)
      answer = () => LIMIT
      for (const n of [1, 2]) { await hit(chats, id, n); expect(wait(chats, id)!.state).toBe('running') }
      await hit(chats, id, 3)
      expect(seen).toHaveLength(4)
      expect(wait(chats, id)).toMatchObject({ state: 'failed', summary: expect.stringContaining('3번') })
      expect(chats.get(id).items.at(-1)).toMatchObject({ kind: 'error', text: expect.stringContaining('3번') })
      chats.tickLimits(Date.now() + 9 * HOUR); chats.stopAll()
      const two = make(); two.resumeRestarted(); two.tickLimits(Date.now() + 9 * HOUR)
      expect(seen).toHaveLength(4)
      two.send(id, { text: '계속', typed: true } as SendBody)
      await state(two, id, 'error')
      expect(wait(two, id)!.state).toBe('running')
    })
    it('고친 파일이나 새 커밋이 있으면 세지 않는다', async () => {
      const work = sampleAppWork(path.join(dir, 'work')); let head = 0
      const chats = make({ app: { ...work, snapshot: async () => ({ tree: 't', head: String(head) }) } })
      answer = () => LIMIT
      const id = chats.create({ rid: '_app', text: '일' }).id, c = Reflect.get(chats, 'chats').get(id); await state(chats, id, 'error')
      answer = () => { head++; return LIMIT }
      for (const n of [1, 2, 3, 4]) await hit(chats, id, n)
      expect(wait(chats, id)!.state).toBe('running')
      answer = () => { c.items.push({ kind: 'edit', at: '', file: 'a.ts', parts: [], added: 1, removed: 0 }); return LIMIT }
      for (const n of [5, 6, 7, 8]) await hit(chats, id, n)
      expect(wait(chats, id)!.state).toBe('running')
      answer = () => LIMIT
      for (const n of [9, 10, 11]) await hit(chats, id, n)
      expect(wait(chats, id)!.state).toBe('failed')
    })
  })

  it('넘기기 바로 앞에도 추가 사용량을 본다: 답이 오래됐으면 새로 읽은 뒤에, 켜졌으면 넘기지 않는다 (C12)', async () => {
    const book = accounts(), two = add(book, '둘'), next = new NextAccounts(path.join(dir, 'next.json'), { claude: book }), chats = make({ book, next }), at = book.dirOf(two)!
    book.setRole('central', two); book.setRole('feedback', two)
    book.setRole('project', 'default')
    next.set([{ kind: 'claude', id: two, upTo: 80 }])
    extra(at, 'off', Date.now() - EXTRA_FRESH_MS - MIN)
    expect(next.state().list[0]!.why).toContain('확인하지 못')
    answer = (i) => (i.env?.CLAUDE_CONFIG_DIR ? undefined : LIMIT)
    const id = open(chats); await state(chats, id, 'error')
    expect(wait(chats, id)!.title).toMatch(/에 남은 한도를 다시 봄$/)
    extra(at, 'on')
    chats.tickLimits(Date.now() + 3 * MIN)
    expect(seen).toHaveLength(1)
    const id2 = open(chats); extra(at, 'off', Date.now() - EXTRA_FRESH_MS - MIN); await state(chats, id2, 'error')
    extra(at, 'off')
    chats.tickLimits(Date.now() + 3 * MIN)
    await state(chats, id2, 'idle')
    expect(chats.get(id2).account).toBe(two)
  })

  it('지금 계정의 종류를 모르거나 추가 사용량이 켜져 있으면 저절로 잇지 않고 그 이유를 보인다 (C12)', async () => {
    const book = accounts(), home = path.join(dir, 'home')
    for (const [cfg, on, why] of [[{ oauthAccount: { emailAddress: 'a@example.com' } }, 'off', '구독 계정인지'], [SUB, 'on', '추가 사용량이 켜져']] as const) {
      const chats = make({ book })
      fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify(cfg)); extra(path.join(home, '.claude'), on)
      const id = await limitedChat(chats)
      expect(wait(chats, id)).toMatchObject({ state: 'failed', summary: expect.stringContaining(why) })
      chats.tickLimits(Date.now() + 9 * HOUR)
      expect(again()).toHaveLength(0)
    }
  })

  describe('지금 계정의 추가 사용량을 모를 때 (C12)', () => {
    const OLD = () => Date.now() - EXTRA_FRESH_MS - MIN
    /** 답을 모르는 채로 한도에 걸린 대화 */
    const unsure = async () => { const book = accounts(), home = path.join(dir, 'home/.claude'); extra(home, 'off', OLD()); const chats = make({ book }), id = await limitedChat(chats); return { chats, id, home, book } }
    it('바로 닫지 않고 사용량을 한 번 새로 읽는다. 꺼져 있으면 풀릴 때 잇는다', async () => {
      const { chats, id, home } = await unsure()
      expect(wait(chats, id)).toMatchObject({ state: 'running', title: expect.stringMatching(/에 남은 한도를 다시 봄$/) })
      extra(home, 'off')
      chats.tickLimits(Date.now() + 3 * MIN)
      expect(wait(chats, id)).toMatchObject({ state: 'running', title: expect.stringMatching(/에 저절로 이어 감$/) })
      expect(again()).toHaveLength(0)
      chats.tickLimits(Date.now() + 2 * HOUR + MIN)
      await state(chats, id, 'idle')
      expect(again()).toHaveLength(1)
    })
    it('새로 읽어도 모르거나 켜져 있으면 멈추고 이유를 보인다. 사용자가 보낸 말은 간다', async () => {
      for (const on of [undefined, 'on', 'none'] as const) {
        const { chats, id, home } = await unsure()
        if (on) extra(home, on)
        chats.tickLimits(Date.now() + 3 * MIN)
        expect(wait(chats, id)).toMatchObject({ state: 'failed', summary: expect.stringContaining('추가 사용량') })
        chats.tickLimits(Date.now() + 9 * HOUR)
        expect(again()).toHaveLength(0)
        chats.send(id, { text: '계속', typed: true } as SendBody)
        await state(chats, id, 'idle')
        saveClaudeLimits(home, { at: new Date().toISOString(), extra: 'off' })
      }
    })
    it('기다리는 사이 답이 오래됐으면 이어 가기 앞에 다시 읽고, 그래도 모르면 멈춘다', async () => {
      const chats = make(), id = await limitedChat(chats), home = path.join(dir, 'home/.claude'), t = Date.now() + 2 * HOUR + MIN
      extra(home, 'off', OLD())
      chats.tickLimits(t)
      expect(wait(chats, id)!.state).toBe('running')
      chats.tickLimits(t + 3 * MIN)
      expect(wait(chats, id)!.state).toBe('failed')
      expect(again()).toHaveLength(0)
    })
    it('10분보다 오래된 답이면 잇기 앞에 새로 읽는다', async () => {
      const chats = make(), id = await limitedChat(chats), home = path.join(dir, 'home/.claude'), t = Date.now() + 2 * HOUR + MIN
      extra(home, 'off', Date.now() - 11 * MIN)
      chats.tickLimits(t)
      expect(again()).toHaveLength(0)
      extra(home, 'off')
      chats.tickLimits(t + 3 * MIN)
      await state(chats, id, 'idle')
      expect(again()).toHaveLength(1)
    })
    it('앞에 읽지 못해 미뤄 둔 계정도 곧바로 한 번 읽는다', async () => {
      const book = accounts(), home = path.join(dir, 'home/.claude'), read = vi.fn(async () => undefined)
      extra(home, 'off', OLD())
      vi.spyOn(book, 'state').mockReturnValue({ ...book.state(), accounts: book.state().accounts.map((a) => ({ ...a, login: true })) })
      book.refreshLimits(read); await vi.waitFor(() => expect(Reflect.get(book, 'refreshing')).toBeUndefined())
      book.refreshLimits(read); expect(read).toHaveBeenCalledTimes(1)
      const chats = make({ book }); await limitedChat(chats)
      book.refreshLimits(read)
      expect(read).toHaveBeenCalledTimes(2)
    })
  })

  it('옮긴 계정의 로그인이 풀려 있으면 그다음 계정으로 가고, 없으면 앞 계정이 풀릴 때까지 기다린다', async () => {
    const book = accounts(), out = add(book, '둘'), ok = add(book, '셋'), next = new NextAccounts(path.join(dir, 'next.json'), { claude: book }), chats = make({ book, next })
    book.setRole('project', 'default'); extra(path.join(dir, 'home/.claude'), 'off'); book.setRole('central', add(book, '중앙용'))
    let home = LIMIT as string | undefined
    answer = (i) => (i.env?.CLAUDE_CONFIG_DIR === book.dirOf(out) ? 'Not logged in · Please run /login' : i.env?.CLAUDE_CONFIG_DIR ? undefined : home)
    next.set([{ kind: 'claude', id: out, upTo: 80 }])
    const a = open(chats)
    await vi.waitFor(() => expect(seen).toHaveLength(2)); await state(chats, a, 'error')
    expect(wait(chats, a)!.state).toBe('running')
    next.set([{ kind: 'claude', id: out, upTo: 80 }, { kind: 'claude', id: ok, upTo: 80 }])
    const b = open(chats)
    await vi.waitFor(() => expect(chats.get(b)).toMatchObject({ state: 'idle', account: ok }))
    // 갈 계정이 없으면 목록에 없어도 앞 계정이 풀릴 때 돌아간다
    next.set([{ kind: 'claude', id: out, upTo: 80 }])
    home = undefined
    chats.tickLimits(Date.now() + 2 * HOUR + MIN)
    await state(chats, a, 'idle')
    expect(chats.get(a).account).toBeUndefined() // 이 컴퓨터
  })

  it('사용자가 보낸 말이 로그인 오류로 멈추면 저절로 옮기지 않는다', async () => {
    const chats = make()
    answer = () => 'Not logged in · Please run /login'
    const id = open(chats); await state(chats, id, 'error')
    expect(wait(chats, id)).toBeUndefined()
  })

  it('한도에 걸리면 목록의 다음 Claude 계정이 같은 대화를 바로 잇는다. 돈을 내게 된 계정은 건너뛴다 (C12)', async () => {
    const book = accounts(), paid = add(book, '둘'), ok = add(book, '셋'), next = new NextAccounts(path.join(dir, 'next.json'), { claude: book }), chats = make({ book, next })
    book.setRole('project', 'default'); book.setRole('central', add(book, '중앙용')); extra(path.join(dir, 'home/.claude'), 'off')
    next.set([{ kind: 'claude', id: paid, upTo: 80 },{ kind: 'claude', id: ok, upTo: 80 }])
    fs.writeFileSync(path.join(book.dirOf(paid)!, '.claude.json'), JSON.stringify({ oauthAccount: { ...SUB.oauthAccount, hasExtraUsageEnabled: true } }))
    answer = (i) => (i.env?.CLAUDE_CONFIG_DIR ? undefined : LIMIT)
    const id = open(chats)
    await state(chats, id, 'idle')
    // 앱이 옮긴 것은 직접 고른 것이 아니다. 앞 계정에 자리가 생겨도 그대로 있는다
    expect(chats.get(id)).toMatchObject({ account: ok, accountBy: 'kind' })
    chats.syncAccounts(); expect(chats.get(id).account).toBe(ok)
    expect(seen.map((s) => s.env?.CLAUDE_CONFIG_DIR)).toEqual([undefined, book.dirOf(ok)])
    // 그 계정까지 막히면 기다린다
    answer = () => LIMIT
    chats.send(id, { text: '더' })
    await state(chats, id, 'error')
    expect(wait(chats, id)).toMatchObject({ state: 'running', title: expect.stringMatching(/에 저절로 이어 감$/) })
    expect(seen).toHaveLength(3)
  })

  it('앱이 옮긴 대화도 종류별 계정을 바꾸면 따라간다. 직접 고른 대화는 옮긴 뒤에도 직접 고른 것이다', async () => {
    const book = accounts(), two = add(book, '둘'), three = add(book, '셋'), next = new NextAccounts(path.join(dir, 'next.json'), { claude: book }), chats = make({ book, next })
    book.setRole('central', two); book.setRole('feedback', two)
    book.setRole('project', 'default')
    next.set([{ kind: 'claude', id: two, upTo: 80 }])
    answer = (i) => (i.env?.CLAUDE_CONFIG_DIR === book.dirOf(two) ? undefined : LIMIT)
    const id = open(chats), picked = chats.create({ rid: 'p', text: '골라서', account: 'default' }).id
    for (const x of [id, picked]) await vi.waitFor(() => { chats.tickLimits(Date.now() + 5 * MIN); expect(chats.get(x)).toMatchObject({ state: 'idle', account: two }) })
    book.setRole('project', three); chats.syncAccounts()
    expect(chats.get(id)).toMatchObject({ account: three, accountBy: 'kind' })
    expect(chats.get(picked)).toMatchObject({ account: two, accountBy: 'pick' })
    // 옮긴 계정으로 바꿨다가 되돌려도 따른다
    book.setRole('project', two); chats.syncAccounts(); book.setRole('project', 'default'); chats.syncAccounts()
    expect(chats.get(id).account).toBeUndefined()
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
      for (const r of ['feedback', 'app'] as const) book.setRole(r, 'default')
      book.setRole('central', add(book, '중앙용'))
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
    it('맡긴 일이라도 사용자가 직접 친 말로 연 차례에는 정리를 부탁하지 않는다. 앱의 말로 연 다음 차례에는 부탁한다', async () => {
      const { chats } = setup(), id = await task(chats, true), said = () => chats.get(id).items.filter((x) => x.kind === 'user').length
      const next = async (m: object) => { hold.get(id)!(); await state(chats, id, 'idle'); hold.delete(id); chats.send(id, m as SendBody); await vi.waitFor(() => expect(hold.has(id)).toBe(true)) }
      await next({ text: '이건 왜 그래? [hold]', typed: true })
      use(95); chats.tickLimits()
      expect(said()).toBe(2)
      await next({ text: 'CI가 실패했습니다 [hold]' })
      chats.tickLimits()
      expect(said()).toBe(4)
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
      const put = (list: unknown, headers: Record<string, string> = { 'x-rw-screen': '1' }) => app.inject({ method: 'PUT', url: '/api/next-accounts', payload: { list }, headers })
      expect((await app.inject('/api/next-accounts')).json()).toMatchObject({ list: [], choices: [{ id: 'default' }, { id: console_, why: expect.stringContaining('콘솔') }] })
      expect((await put([{ kind: 'claude', id: 'default', upTo: 90 }])).json()).toMatchObject({ list: [{ id: 'default', upTo: 90, used: 62 }] })
      expect((await put([{ kind: 'claude', id: console_, upTo: 80 }])).statusCode).toBe(409)
      expect((await put([{ kind: 'gemini', id: 'default', upTo: 80 }])).statusCode).toBe(400)
      expect((await put([], { 'x-rw-agent': '1' })).statusCode).toBe(403)
    } finally { await app.close(); fs.rmSync(dir, { recursive: true, force: true }) }
  })
})
