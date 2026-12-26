// 다른 계정으로 옮기는 것은 중앙 대화가 정하고 (명세 137 PR 2, 12/25 사용자 「넘기는 것은 중앙이 하고」), 중앙이 막혔을 때만 앱이 직접 옮긴다 (12/26 사용자). 진짜 계정은 쓰지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { saveClaudeLimits, setLimitsFile, type ExtraUsage } from './agentLimits.js'
import { MOVE_ASKS, UNKNOWN_MS } from './agentNextChats.js'
import { ClaudeAccounts } from './claudeAccounts.js'
import { keyOfAccount, NextAccounts } from './nextAccounts.js'

const HOUR = 3_600_000, LIMIT = "You've hit your 5-hour limit · resets in 2h"
const SUB = { oauthAccount: { emailAddress: 'a@example.com', organizationType: 'claude_max', billingType: 'stripe_subscription' } }

describe('중앙이 계정을 옮긴다', () => {
  let dir: string, seen: RunInput[], answer: (i: RunInput) => string | undefined, book: ClaudeAccounts, next: NextAccounts, own: string, two: string, chats: CentralChats
  const made: CentralChats[] = []
  const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: `s${seen.length}` }
    const error = answer(input)
    if (error) { yield { type: 'result', ok: false, error }; return }
    yield { type: 'text', text: '알겠습니다' }
    yield { type: 'result', ok: true }
  }
  const extra = (at: string, on: ExtraUsage) => saveClaudeLimits(at, { at: new Date().toISOString(), extra: on })
  const make = () => {
    const c = new CentralChats({ dir: path.join(dir, 'chats'), runner, limit: 8, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS, accounts: { claude: book }, next })
    c.wakeMs = 5; made.push(c)
    return c
  }
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-move-')); seen = []; answer = () => undefined; setLimitsFile(path.join(dir, 'limits.json'))
    for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CONFIG_DIR', 'OPENAI_API_KEY', 'CODEX_API_KEY']) vi.stubEnv(k, undefined)
    const home = path.join(dir, 'home'); fs.mkdirSync(home); fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify(SUB)); extra(path.join(home, '.claude'), 'off')
    book = new ClaudeAccounts(path.join(dir, 'config'), { cli: () => '/usr/bin/true', home })
    // 중앙은 일하는 계정(기본)과 다른 계정에 둔다
    own = third('중앙용'); book.setRole('central', own)
    two = book.add('둘').accounts.at(-1)!.id; fs.writeFileSync(path.join(book.dirOf(two)!, '.claude.json'), JSON.stringify(SUB)); extra(book.dirOf(two)!, 'off')
    book.setRole('base', 'default')
    next = new NextAccounts(path.join(dir, 'next.json'), { claude: book }); next.set([{ kind: 'claude', id: two, upTo: 80 }])
    chats = make()
  })
  afterEach(() => { vi.unstubAllEnvs(); for (const c of made.splice(0)) c.stopAll(); setLimitsFile(undefined); fs.rmSync(dir, { recursive: true, force: true }) })

  const idle = (id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  const wait = (id: string) => chats.get(id).jobs?.find((j) => j.id.startsWith('limit-'))
  const central = async () => { const id = chats.talk('안녕').id; await idle(id); return id }
  /** 프로젝트 대화 하나가 한도에 걸린다 */
  const limited = async (error = LIMIT) => { answer = (i) => (i.central ? undefined : error); const id = chats.create({ rid: 'p', text: '계산' }).id; await vi.waitFor(() => expect(wait(id)?.title).toBeTruthy()); await vi.waitFor(() => expect(chats.get(id).state).toBe('error')); answer = () => undefined; return id }
  const asked = () => seen.filter((s) => s.central && s.prompt.includes('chat_move'))

  it('앱은 스스로 옮기지 않고 중앙에 옮길 수 있는 계정을 알린다. 중앙이 고르면 같은 대화를 그 계정으로 잇는다', async () => {
    await central()
    const id = await limited()
    await vi.waitFor(() => expect(asked()).toHaveLength(1))
    expect(asked()[0]!.prompt).toContain(`${two} · 둘`)
    expect(wait(id)).toMatchObject({ state: 'running', title: expect.stringContaining('중앙이 다른 계정으로 옮기기를 기다림') })
    expect(chats.get(id)).toMatchObject({ state: 'error' })
    expect(chats.moveChat(id)).toEqual({ title: '계산', account: '둘' })
    await idle(id)
    expect(chats.get(id)).toMatchObject({ account: two, accountBy: 'kind' })
    expect(seen.at(-1)!.env?.CLAUDE_CONFIG_DIR).toBe(book.dirOf(two))
    expect(() => chats.moveChat(id)).toThrow(/기다리는 대화가 아닙니다/)
  })

  const third = (name = '셋') => { const id = book.add(name).accounts.at(-1)!.id; fs.writeFileSync(path.join(book.dirOf(id)!, '.claude.json'), JSON.stringify(SUB)); extra(book.dirOf(id)!, 'off'); return id }

  it('중앙이 없으면 중앙을 열어 알린다', async () => {
    await limited()
    await vi.waitFor(() => expect(asked()).toHaveLength(1))
    expect(chats.centralState().id).toBeTruthy()
  })

  it('중앙이 답하지 않으면 앱이 대신 옮기지 않고, 세 번까지 묻고, 지금 계정이 풀리면 그 계정으로 잇는다', async () => {
    await central()
    const id = await limited(), t = Date.now()
    for (let n = 1; n <= 3; n++) { await vi.waitFor(() => expect(asked()).toHaveLength(Math.min(n, MOVE_ASKS))); await idle(chats.centralState().id!); chats.tickLimits(t + n * (UNKNOWN_MS + 1000)) }
    expect(chats.get(id).state).toBe('error')
    expect(wait(id)!.summary).toContain('중앙이 계정을 옮기지 않아')
    chats.tickLimits(t + 2 * HOUR + 60_000)
    await idle(id)
    expect(chats.get(id).account ?? 'default').toBe('default')
    expect(asked()).toHaveLength(MOVE_ASKS)
  })

  /** 기본 계정에서만 한도에 걸리는 대화: 다른 계정으로 옮기면 이어 간다 */
  const hit = () => { answer = (i) => (i.central || i.env?.CLAUDE_CONFIG_DIR ? undefined : LIMIT); return chats.create({ rid: 'p', text: '계산' }).id }

  describe('중앙이 막히면 앱이 직접 옮긴다 (12/26)', () => {
    const full = (id: string) => saveClaudeLimits(book.dirOf(id)!, { at: new Date().toISOString(), week: { used: 100, resetsAt: new Date(Date.now() + 5 * HOUR).toISOString() }, extra: 'off' })
    const moved = (id: string, to: string) => vi.waitFor(() => expect(chats.get(id)).toMatchObject({ state: 'idle', account: to, accountBy: 'kind' }))
    const notes = (id: string) => chats.get(id).items.filter((x) => x.kind === 'user' && x.auto && x.text.includes('다른 계정으로 바꿨습니다'))

    it('중앙의 계정이 한도에 걸렸으면 중앙에 묻지 않고 정한 차례의 첫 계정으로 한 번 옮긴다', async () => {
      next.set([{ kind: 'claude', id: two, upTo: 80 }, { kind: 'claude', id: third(), upTo: 80 }])
      await central(); full(own)
      const id = hit()
      await moved(id, two)
      expect(asked()).toHaveLength(0)
      expect(notes(id)).toHaveLength(1)
      expect(() => chats.moveChat(id)).toThrow(/기다리는 대화가 아닙니다/)
      expect(notes(id)).toHaveLength(1)
    })

    it('중앙의 계정이 로그아웃됐거나, 돈이 들 수 있어 중앙을 깨우지 않으면 앱이 옮긴다', async () => {
      await central()
      const cfg = path.join(book.dirOf(own)!, '.claude.json')
      fs.writeFileSync(cfg, '{}')
      await moved(hit(), two)
      fs.writeFileSync(cfg, JSON.stringify(SUB)); extra(book.dirOf(own)!, 'on')
      const id = hit()
      await vi.waitFor(() => expect(wait(id)?.state).toBe('running'))
      chats.tickLimits(Date.now() + 2 * 60_000)
      await moved(id, two)
      expect(asked()).toHaveLength(0)
    })

    it('부탁받은 중앙이 오류로 멈췄으면 다음에 볼 때 앱이 옮긴다', async () => {
      await central()
      const id = chats.create({ rid: 'p', text: '계산' }).id
      answer = (i) => (i.central ? 'API Error: 500' : i.env?.CLAUDE_CONFIG_DIR ? undefined : LIMIT)
      await vi.waitFor(() => expect(chats.get(chats.centralState().id!).state).toBe('error'))
      expect(asked()).toHaveLength(1)
      expect(chats.get(id).state).toBe('error')
      chats.tickLimits(Date.now() + UNKNOWN_MS + 1000)
      await moved(id, two)
      expect(asked()).toHaveLength(1)
    })

    it('중앙의 추가 사용량이 오래된 것뿐이면 새로 읽고, 꺼져 있으면 전처럼 중앙이 옮긴다', async () => {
      await central()
      saveClaudeLimits(book.dirOf(own)!, { at: new Date(Date.now() - 11 * 60_000).toISOString(), extra: 'off' })
      const id = await limited()
      expect(chats.get(id).state).toBe('error')
      extra(book.dirOf(own)!, 'off')
      chats.tickLimits(Date.now() + 3 * 60_000)
      await vi.waitFor(() => expect(asked()).toHaveLength(1))
      expect(chats.get(id).state).toBe('error')
    })

    it('돈이 들게 된 계정으로는 옮기지 않고, 정한 계정이 없으면 지금처럼 기다린다', async () => {
      await central(); full(own); extra(book.dirOf(two)!, 'on')
      const id = await limited()
      expect(wait(id)!.summary).toMatch(/둘로 옮기지 않음: 추가 사용량/)
      next.set([])
      const b = await limited()
      chats.tickLimits(Date.now() + 3 * 60_000)
      for (const x of [id, b]) { expect(chats.get(x).state).toBe('error'); expect(wait(x)!.state).toBe('running') }
      expect(notes(id)).toHaveLength(0)
    })

    it('사용자가 멈춘 대화 · 보관한 대화 · 카드의 답을 기다리는 대화는 옮기지 않는다', async () => {
      next.set([])
      await central(); full(own)
      const stopped = await limited(), archived = await limited(), card = await limited(), plain = await limited()
      chats.stop(stopped, 'user'); chats.archive(archived, true)
      Reflect.get(chats, 'chats').get(card).items.push({ kind: 'ask', at: new Date().toISOString(), id: 'm', tool: 'mockup', summary: 'x', mockup: { files: ['a.html'] } })
      next.set([{ kind: 'claude', id: two, upTo: 80 }])
      for (let n = 1; n <= 4; n++) chats.tickLimits(Date.now() + 2 * HOUR - n * 60_000)
      const t = Date.now() + 2 * HOUR + 60_000
      next.markFull({ kind: 'claude', id: 'default' }, t + HOUR)
      for (let n = 0; n < 4; n++) { chats.tickLimits(t + n * 61_000); await new Promise((r) => setTimeout(r, 20)) }
      await moved(plain, two)
      for (const id of [stopped, archived, card]) { expect(notes(id)).toHaveLength(0); expect(chats.get(id).account ?? 'default').toBe('default') }
    })

    it('중앙 자신도 목록의 계정으로 옮기고, 그 계정까지 막히면 사용자가 정한 중앙의 계정으로 먼저 돌아간다', async () => {
      const c = await central()
      answer = (i) => (i.env?.CLAUDE_CONFIG_DIR === book.dirOf(own) ? LIMIT : undefined)
      chats.send(c, { text: '정리해 줘' })
      await moved(c, two)
      expect(notes(c)).toHaveLength(1)
      next.set([{ kind: 'claude', id: two, upTo: 80 }, { kind: 'claude', id: third(), upTo: 80 }])
      const t = Date.now() + 2 * HOUR + 60_000
      vi.useFakeTimers({ toFake: ['Date'], now: t })
      try {
        for (const id of [own, two, next.list()[1]!.id]) extra(book.dirOf(id)!, 'off')
        answer = (i) => (i.env?.CLAUDE_CONFIG_DIR === book.dirOf(two) ? LIMIT : undefined)
        chats.send(c, { text: '하나 더' })
        await moved(c, own)
      } finally { vi.useRealTimers() }
    })

    it('중앙은 두 번 옮겨진 뒤에도 「중앙이 쓸 계정」이 풀리면 그 계정으로 먼저 돌아간다', async () => {
      const last = third(); next.set([{ kind: 'claude', id: two, upTo: 80 }, { kind: 'claude', id: last, upTo: 80 }])
      const c = await central(), only = (id: string) => { answer = (i) => (i.env?.CLAUDE_CONFIG_DIR === book.dirOf(id) ? LIMIT : undefined) }
      only(own); chats.send(c, { text: '하나' }); await moved(c, two)
      only(two); chats.send(c, { text: '둘' }); await moved(c, last)
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2 * HOUR + 60_000 })
      try {
        for (const id of [own, two, last]) extra(book.dirOf(id)!, 'off')
        only(last); chats.send(c, { text: '셋' })
        await moved(c, own)
      } finally { vi.useRealTimers() }
    })

    it('앱이 직접 옮길 때는 목록에 없는 앞 계정으로 되돌리지 않고 기다린다. 중앙이 풀리면 중앙은 그 계정을 고를 수 있다', async () => {
      await central(); full(own)
      const id = hit(); await moved(id, two)
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2 * HOUR + 60_000 })
      try {
        for (const at of [path.join(dir, 'home', '.claude'), book.dirOf(two)!]) extra(at, 'off')
        full(own)
        answer = (i) => (i.env?.CLAUDE_CONFIG_DIR === book.dirOf(two) ? LIMIT : undefined)
        chats.send(id, { text: '하나 더' })
        await vi.waitFor(() => expect(wait(id)?.title).toContain('남은 한도를 다시 봄'))
        expect(chats.get(id)).toMatchObject({ state: 'error', account: two })
        expect(asked()).toHaveLength(0)
        saveClaudeLimits(book.dirOf(own)!, { at: new Date().toISOString(), week: { used: 1, resetsAt: new Date(Date.now() + 5 * HOUR).toISOString() }, extra: 'off' })
        chats.tickLimits(Date.now() + UNKNOWN_MS + 1000)
        await vi.waitFor(() => expect(asked()).toHaveLength(1))
        chats.moveChat(id, 'default')
        await vi.waitFor(() => expect(chats.get(id)).toMatchObject({ state: 'idle' }))
        expect(chats.get(id).account ?? 'default').toBe('default')
      } finally { vi.useRealTimers() }
    })

    const old = (at: string) => saveClaudeLimits(at, { at: new Date(Date.now() - 11 * 60_000).toISOString(), extra: 'off' })
    const limitOf = (id: string) => Reflect.get(chats, 'chats').get(id).jobs.find((j: { limit?: object }) => j.limit).limit

    it('대화의 계정을 새로 읽는 중이었어도 중앙의 계정은 따로 읽어 본 뒤에 정한다', async () => {
      await central()
      old(book.dirOf(own)!); old(book.dirOf(two)!)
      const id = await limited()
      expect(limitOf(id)).toMatchObject({ asked: true })
      extra(book.dirOf(two)!, 'off')
      const t = Date.now() + 2 * 60_000
      chats.tickLimits(t)
      expect(chats.get(id).state).toBe('error')
      expect(limitOf(id)).toMatchObject({ central: true })
      extra(book.dirOf(own)!, 'off')
      chats.tickLimits(t + 2 * 60_000)
      await vi.waitFor(() => expect(asked()).toHaveLength(1))
      expect(chats.get(id).state).toBe('error')
    })

    it('중앙의 계정을 새로 읽는 동안에도 중앙이 고른 계정을 잊지 않는다', async () => {
      const last = third(); next.set([{ kind: 'claude', id: two, upTo: 80 }, { kind: 'claude', id: last, upTo: 80 }])
      await central()
      const id = await limited()
      await vi.waitFor(() => expect(asked()).toHaveLength(1)); await idle(chats.centralState().id!)
      // 고른 계정이 잠깐 돈이 들 수 있게 보이고, 중앙의 값도 오래됐다
      const key = keyOfAccount({ kind: 'claude', id: last }); limitOf(id).to = key; limitOf(id).at = new Date().toISOString()
      extra(book.dirOf(last)!, 'on'); old(book.dirOf(own)!)
      const t = Date.now()
      chats.tickLimits(t)
      expect(limitOf(id)).toMatchObject({ central: true, to: key })
      extra(book.dirOf(last)!, 'off')
      chats.tickLimits(t + 2 * 60_000)
      await moved(id, last)
      expect(asked()).toHaveLength(1)
    })

    it('중앙이 쓸 계정을 바꾸면 옮긴 중앙도 그 계정을 따른다. 돈이 들 수 있는 계정으로는 중앙도 옮기지 않는다', async () => {
      const c = await central()
      answer = (i) => (i.env?.CLAUDE_CONFIG_DIR === book.dirOf(own) ? LIMIT : undefined)
      extra(book.dirOf(two)!, 'on')
      chats.send(c, { text: '정리해 줘' })
      await vi.waitFor(() => expect(wait(c)?.summary).toMatch(/둘로 옮기지 않음: 추가 사용량/))
      expect(chats.get(c)).toMatchObject({ state: 'error', account: own })
      extra(book.dirOf(two)!, 'off')
      chats.send(c, { text: '다시' })
      await moved(c, two)
      const other = third(); book.setRole('central', other); chats.syncAccounts()
      expect(chats.get(c).account).toBe(other)
    })
  })

  it('돈이 들게 된 계정으로는 중앙이 골라도 옮기지 않는다', async () => {
    await central()
    const id = await limited()
    await vi.waitFor(() => expect(asked()).toHaveLength(1))
    extra(book.dirOf(two)!, 'on')
    expect(() => chats.moveChat(id, two)).toThrow(/옮기지 않음: 추가 사용량이 켜져/)
  })

  it('중앙이 고른 뒤에 그 계정이 돈이 들게 되면 옮기지 않고 이유를 보이며, 다시 묻지 않는다 (L5)', async () => {
    next.set([{ kind: 'claude', id: two, upTo: 80 }, { kind: 'claude', id: third(), upTo: 80 }])
    await central()
    const id = await limited(), t = Date.now()
    await vi.waitFor(() => expect(asked()).toHaveLength(1))
    chats.moveChat(id, two)
    extra(book.dirOf(two)!, 'on')
    await vi.waitFor(() => expect(wait(id)!.summary).toMatch(/고른 계정\(둘\)으로 옮기지 않음: 추가 사용량/))
    await idle(chats.centralState().id!)
    chats.tickLimits(t + UNKNOWN_MS + 5000)
    await new Promise((r) => setTimeout(r, 30))
    expect(asked()).toHaveLength(1)
    expect(chats.get(id)).toMatchObject({ state: 'error' })
  })

  it('옮길 계정이 모두 돈이 들 수 있으면 그 이유를 이어 가기 줄에 보인다 (L5)', async () => {
    await central()
    extra(book.dirOf(two)!, 'on')
    const id = await limited()
    expect(wait(id)!.summary).toMatch(/둘로 옮기지 않음: 추가 사용량/)
    expect(asked()).toHaveLength(0)
  })

  it('사용자는 돈이 들 수 있는 계정도 중앙에 고를 수 있고, 화면에 이유를 준다. 앱은 그 중앙에 부탁하지 않고 직접 옮긴다', async () => {
    extra(book.dirOf(two)!, 'on')
    const s = book.setRole('central', two)
    expect(s.roles.central).toBe(two)
    expect(s.accounts.find((a) => a.id === two)!.cost).toContain('추가 사용량')
    expect(s.accounts.find((a) => a.id === own)!.cost).toBeUndefined()
    next.set([{ kind: 'claude', id: own, upTo: 80 }])
    const id = hit()
    await vi.waitFor(() => expect(chats.get(id)).toMatchObject({ state: 'idle', account: own }))
    expect(asked()).toHaveLength(0)
  })

  it('Codex 계정은 격리를 확인하기 전이라 목록에 넣지 못한다', () => {
    expect(() => next.set([{ kind: 'codex', id: 'default', upTo: 80 }])).toThrow(/Claude 계정끼리만/)
  })
})
