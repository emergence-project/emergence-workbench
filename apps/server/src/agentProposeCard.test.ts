// 검토나 토론을 제안하는 카드 (명세 168 C8): 누르기 전에는 아무도 부르지 않고, 답한 뒤에는 같은 일로 다시 제안하지 못한다. 진짜 에이전트는 쓰지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { ChatItem } from '@rw/core/contract/agentChats'
import type { ProposeAskBody, ProposeCard } from '@rw/core/contract/proposeCard'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RunEvent, RunInput } from './agentChats.js'
import { ProposeCardChats } from './agentProposeCard.js'
import { buildApp } from './app.js'
import { createMcpServer } from './mcp.js'
import { passedPassword } from './testPassword.js'

const dirs: string[] = []
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-propose-')); dirs.push(d); return d }

/** calls = 부른 다른 에이전트, turns = 대화의 에이전트가 받은 말. 'fix'로 시작하는 말이면 노트를 고친다 */
async function open(more: { agent?: 'claude-code' | 'codex'; rid?: string; room?: boolean; noReview?: boolean; geminiKey?: boolean } = {}) {
  const dir = tmp(), calls: string[] = [], turns: string[] = []
  const fake = async function* (input: RunInput): AsyncGenerator<RunEvent> {
    turns.push(input.prompt)
    yield { type: 'session', id: 's' }
    if (/(^|\n)fix/.test(input.prompt)) {
      const edit = { project: 'p1', file: 'workbench/notes/a/note.md', edits: [{ old: 'a', new: 'b', reason: 'r' }] }
      yield { type: 'tool', tool: 'mcp__workbench__note_edit', input: edit }
      await input.canUseTool('mcp__workbench__note_edit', edit)
    }
    yield { type: 'text', text: '했습니다' }
    yield { type: 'result', ok: true }
  }
  const says = (who: string) => async () => { calls.push(who); return '판정: 맞음 — 됨' }
  const runner = Object.assign(fake, { side: says('claude') })
  const other = (who: string) => async function* (): AsyncGenerator<RunEvent> { calls.push(who); yield { type: 'text', text: '판정: 맞음 — 됨' }; yield { type: 'result', ok: true } }
  const chats = new ProposeCardChats({
    dir: path.join(dir, 'chats'), runner, limit: 4, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {},
    ...(!more.noReview && { review: says('codex') }), others: { gemini: other('gemini'), codex: runner }, groupRoom: () => more.room !== false,
    ...(more.geminiKey !== undefined && { geminiForNew: () => more.geminiKey! }),
  })
  const c = chats.create({ rid: more.rid ?? 'p1', text: '첫 일', ...(more.agent && { agent: more.agent }) })
  const idle = (id = c.id) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  await idle()
  const cards = () => chats.get(c.id).items.filter((x: ChatItem): x is ProposeCard => x.kind === 'propose')
  const say = async (text: string) => { const m = { text, typed: true as const }; chats.send(c.id, m); await idle() }
  const propose = (b: Partial<ProposeAskBody> = {}) => chats.proposeAsk(c.id, { what: 'review', why: '경우를 새로 나누었습니다', ...b })
  const answer = (a: 'start' | 'refuse') => chats.proposeAnswer(c.id, { card: cards().at(-1)!.id, answer: a })
  const of = <K extends ChatItem['kind']>(kind: K) => chats.get(c.id).items.filter((x): x is Extract<ChatItem, { kind: K }> => x.kind === kind)
  return { chats, id: c.id, calls, turns, cards, say, propose, answer, idle, of }
}

describe('검토 · 토론 제안 카드', () => {
  it('C8 제안은 카드만 연다. 누르면 그 검토자에게 검토를 맡기고, 그 대화의 에이전트는 깨어나지 않는다', async () => {
    const o = await open()
    expect(o.propose({ by: ['Codex', '@gemini', 'claude'] }).card).toBeTruthy()
    expect(o.cards()).toMatchObject([{ what: 'review', by: ['codex', 'gemini'], why: '경우를 새로 나누었습니다' }]) // 일한 에이전트(Claude)는 뺀다
    expect(o.chats.list().find((r) => r.id === o.id)?.waiting).toMatchObject({ kind: 'question', text: expect.stringContaining('검토할까요?') })
    await new Promise((r) => setTimeout(r, 30))
    expect(o.calls).toEqual([])
    expect(o.of('review')).toEqual([])
    o.answer('start')
    await vi.waitFor(() => expect(o.of('review').map((r) => [r.by, r.text])).toEqual([['codex', '판정: 맞음 — 됨'], ['gemini', '판정: 맞음 — 됨']]))
    expect(o.cards()[0]?.answer).toBe('started')
    expect(o.turns).toHaveLength(1)
    expect(() => o.answer('start')).toThrow(/이미 답했거나/)
  })

  it('C8 토론은 누를 때 열리고, 부른 대화에 줄이 남는다. 사용자가 쓰지 않은 말풍선은 없다', async () => {
    const o = await open()
    expect(o.propose({ what: 'debate' }).say).toContain('needs question')
    expect(o.propose({ what: 'debate', question: '맞나?', by: ['codex'] }).say).toContain('two to 4 participants')
    o.propose({ what: 'debate', question: '맞나?', by: ['codex', 'gemini'] })
    expect(o.of('debate')).toEqual([])
    o.answer('start')
    const line = o.of('debate')[0]!
    expect(line).toMatchObject({ q: '맞나?', by: 'user' })
    expect(line.said).toBeUndefined()
    await o.idle(line.chat)
    expect(o.chats.get(line.chat).debate).toMatchObject({ from: { id: o.id }, seats: [{ agent: 'codex' }, { agent: 'gemini' }] })
    expect(o.turns).toHaveLength(1)
  })

  it('C8 「하지 않기」 뒤에는 같은 일로 다시 제안하지 못한다. 거절은 다음 말 앞에 한 번만 붙는다', async () => {
    const o = await open()
    await o.say('fix a')
    o.propose()
    o.answer('refuse')
    expect(o.calls).toEqual([])
    expect(o.propose({ why: '다른 까닭' })).toEqual({ say: expect.stringMatching(/^Not proposed: the user already answered/) })
    await o.say('계속')
    expect(o.turns.at(-1)).toContain('chose not to run the review you proposed')
    expect(o.propose({ what: 'debate', question: '맞나?', by: ['codex', 'gemini'] }).card).toBeTruthy() // 사용자가 말한 뒤에는 다른 종류를 물을 수 있다
    expect(o.propose().card).toBeUndefined() // 새 말만으로는 새 일이 아니다: 고친 곳이 그대로다
    await o.say('더')
    expect(o.turns.at(-1)).not.toContain('chose not to run')
    await o.say('fix b')
    expect(o.propose().card).toBeTruthy()
    // 토론: 사용자의 새 말과 다른 물음
    o.propose({ what: 'debate', question: '맞나?', by: ['codex', 'gemini'] })
    o.answer('refuse')
    expect(o.propose({ what: 'debate', question: '다른 물음?', by: ['codex', 'gemini'] }).card).toBeUndefined()
    await o.say('계속')
    expect(o.propose({ what: 'debate', question: '맞나 ?', by: ['codex', 'gemini'] }).card).toBeUndefined()
    expect(o.propose({ what: 'debate', question: '다른 물음?', by: ['codex', 'gemini'] }).card).toBeTruthy()
  })

  it('C8 검토를 거절한 일을 바로 토론으로 바꾸어 묻지 못한다. 앱이나 다른 대화가 전한 말은 사용자의 새 말이 아니다', async () => {
    const o = await open(), debate = () => o.propose({ what: 'debate', question: '맞나?', by: ['codex', 'gemini'] })
    o.propose()
    o.answer('refuse')
    expect(debate().card).toBeUndefined()
    for (const more of [{ relayed: true }, { app: true, typed: true }] as const) {
      const m = { text: '이어서', ...more }
      o.chats.send(o.id, m)
      await o.idle()
      expect([o.propose().card, debate().card]).toEqual([undefined, undefined])
    }
    await o.say('다른 것도 봐 줘')
    expect(o.propose().card).toBeTruthy()
  })

  it('시작한 검토는 새로 고친 곳이나 사용자의 새 말이 있으면 다시 제안한다', async () => {
    const o = await open()
    await o.say('fix a')
    o.propose({ by: ['codex'] })
    o.answer('start')
    expect(o.propose().card).toBeUndefined()
    await o.say('새 판정')
    expect(o.propose().card).toBeTruthy()
  })

  it('답을 기다리는 카드는 하나다. 새 제안이 앞 카드를 닫는다', async () => {
    const o = await open()
    o.propose(); o.propose({ why: '둘째' })
    expect(o.cards().map((x) => x.answer)).toEqual(['withdrawn', undefined])
    expect(o.chats.get(o.id).items.filter((x) => x.kind === 'propose' && !x.answer)).toHaveLength(1)
  })

  it('API 키 없는 Gemini CLI에는 새 검토도 토론도 제안하지 않고, 다른 에이전트로 바꾸지 않는다 (12/30)', async () => {
    const o = await open({ geminiKey: false })
    for (const b of [{ by: ['gemini'] }, { what: 'debate', question: '맞나?', by: ['codex', 'gemini'] }] as const) expect(o.propose({ ...b, by: [...b.by] })).toMatchObject({ say: expect.stringContaining('Gemini API key') })
    expect(o.cards()).toEqual([])
    const keyed = await open({ geminiKey: true })
    expect(keyed.propose({ by: ['gemini'] }).card).toBeTruthy()
  })

  it('토론이 꺼진 앱에서도 제안한 검토는 끝까지 된다 (C12)', async () => {
    const o = await open({ room: false })
    o.propose(); o.answer('start')
    await vi.waitFor(() => expect(o.of('review').map((r) => r.text)).toEqual(['판정: 맞음 — 됨']))
  })

  it('토론이 꺼진 앱에서는 토론을 제안하지 못하고 검토는 된다 (C12). 없는 에이전트와 보관한 대화는 까닭을 알린다', async () => {
    const o = await open({ room: false })
    expect(o.propose({ what: 'debate', question: '맞나?' }).say).toContain('debates are off')
    expect(o.propose({ by: ['없는이'] }).say).toContain('there is no agent')
    expect(o.propose({ by: ['Antigravity'] }).say).toContain('there is no agent') // 더하지 않은 에이전트를 Gemini로 바꾸어 부르지 않는다
    expect(o.propose({ by: ['claude'] }).card).toBeUndefined()
    expect(o.propose().card).toBeTruthy()
    o.chats.archive(o.id, true)
    expect(() => o.answer('start')).toThrow(/보관한 대화/)
    expect(() => o.propose()).toThrow(/제안할 수 없습니다/)
    expect(o.calls).toEqual([])
  })

  it('시작하지 못하면 까닭을 알리고 카드는 열려 있다', async () => {
    const o = await open()
    o.propose({ by: ['codex'] })
    delete o.chats['deps'].review
    expect(() => o.answer('start')).toThrow()
    expect(o.cards()[0]?.answer).toBeUndefined()
  })

  it('답은 사용자의 화면에서만 받는다. 도구는 카드만 열고, 토론이 꺼져 있으면 토론을 적지 않는다', async () => {
    const dir = tmp(), config = path.join(dir, 'config')
    const app = buildApp({ configDir: config, appPassword: passedPassword(config) })
    try {
      for (const headers of [{}, { 'x-rw-agent': 'claude-code' }, { 'x-rw-screen': '1', 'x-rw-agent': 'claude-code' }]) expect((await app.inject({ method: 'POST', url: '/api/agent-chats/none/review-card', headers, payload: { card: 'k', answer: 'start' } })).statusCode).toBe(403)
    } finally { await app.close() }
    const tool = async (groupRoom: boolean) => {
      const [a, b] = InMemoryTransport.createLinkedPair(), seen: string[] = []
      const fetch = async (u: string | URL | Request) => { seen.push(new URL(String(u)).pathname); return new Response(JSON.stringify({ card: 'k', say: 'Proposed' }), { status: 200, headers: { 'content-type': 'application/json' } }) }
      await createMcpServer({ baseUrl: 'http://127.0.0.1:9', chat: 'c-1', groupRoom, fetch: fetch as typeof globalThis.fetch }).connect(a)
      const client = new Client({ name: 't', version: '0' })
      await client.connect(b)
      const def = (await client.listTools()).tools.find((x) => x.name === 'review_propose')
      await client.callTool({ name: 'review_propose', arguments: { what: 'review', why: 'w' } })
      return { def: JSON.stringify(def), seen }
    }
    expect((await tool(true)).def).toContain('debate')
    const off = await tool(false)
    expect(off.def).not.toMatch(/debat/i)
    expect(off.seen).toEqual(['/api/agent-chats/c-1/review-ask'])
  })
})
