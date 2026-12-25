// 다른 계정으로 옮기는 것은 중앙 대화가 정한다 (명세 137 PR 2, 12/25 사용자 「넘기는 것은 중앙이 하고」). 진짜 계정은 쓰지 않는다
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
import { NextAccounts } from './nextAccounts.js'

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
    book.setRole('project', 'default')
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

  it('중앙도 한도에 걸렸으면 깨우지 않고, 중앙이 다시 이어 간 뒤에 알린다. 중앙 자신은 다른 계정으로 옮기지 않는다', async () => {
    const c = await central()
    answer = () => LIMIT
    chats.send(c, { text: '정리해 줘' })
    await vi.waitFor(() => expect(wait(c)?.state).toBe('running'))
    expect(() => chats.moveChat(c)).toThrow(/옮길 수 있는 계정이 아닙니다/)
    book.setRole('project', third())
    await limited("You've hit your 5-hour limit · resets in 4h")
    await new Promise((r) => setTimeout(r, 40))
    expect(asked()).toHaveLength(0)
    expect(wait(c)!.state).toBe('running')
    chats.tickLimits(Date.now() + 2 * HOUR + 1000)
    await vi.waitFor(() => expect(asked()).toHaveLength(1))
    expect(chats.get(c).account).toBe(own)
  })

  it('중앙이 쓰는 계정이 돈이 들 수 있으면 중앙을 깨우지 않고 이유를 보인다', async () => {
    await central()
    extra(book.dirOf(own)!, 'on')
    const id = await limited()
    await vi.waitFor(() => expect(wait(id)!.summary).toContain('중앙에 알리지 못해 옮기지 않음'))
    expect(asked()).toHaveLength(0)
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

  it('중앙이 쓰는 계정에 자리가 없으면 묻지 않고 이유를 보인다 (M4)', async () => {
    await central()
    saveClaudeLimits(book.dirOf(own)!, { at: new Date().toISOString(), week: { used: 100 }, extra: 'off' })
    const id = await limited()
    await vi.waitFor(() => expect(wait(id)!.summary).toContain('중앙이 쓰는 계정도 한도에'))
    expect(asked()).toHaveLength(0)
  })

  it('사용자는 돈이 들 수 있는 계정도 중앙에 고를 수 있고, 화면에 이유를 준다. 앱은 그 중앙에 옮기기를 부탁하지 않는다', async () => {
    extra(book.dirOf(two)!, 'on')
    const s = book.setRole('central', two)
    expect(s.roles.central).toBe(two)
    expect(s.accounts.find((a) => a.id === two)!.cost).toContain('추가 사용량')
    expect(s.accounts.find((a) => a.id === own)!.cost).toBeUndefined()
    next.set([{ kind: 'claude', id: own, upTo: 80 }])
    const id = await limited()
    await vi.waitFor(() => expect(wait(id)!.summary).toContain('중앙에 알리지 못해 옮기지 않음'))
    expect(asked()).toHaveLength(0)
  })

  it('Codex 계정은 격리를 확인하기 전이라 목록에 넣지 못한다', () => {
    expect(() => next.set([{ kind: 'codex', id: 'default', upTo: 80 }])).toThrow(/Claude 계정끼리만/)
  })
})
