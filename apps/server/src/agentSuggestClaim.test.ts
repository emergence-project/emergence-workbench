// 맡을 시간 (12/8 · 12/9 사용자 결정 #928): 제안을 만든 대화가 정한 시간(30분, 시험에서는 opinionClaimMs) 안에 의견을 맡지(읽지) 않으면
// 그 대화에서 의견을 거두고 한 줄을 남긴 뒤 이 컴퓨터의 한 번짜리 실행이 맡는다. 거두지 못하면 한 번짜리 실행을 시작하지 않는다.
// 에이전트는 가짜 실행기다: 앱 MCP의 edit_note가 하듯 그 대화 id를 붙여 쓰기 API를 부른다. 실제 모델은 돌리지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunEvent, RunInput, Turn } from './agentChats.js'
import { OPINION_QUIET_MS } from './agentSuggestChat.js'
import { buildApp } from './app.js'
import { hashOf } from './fsutil.js'
import { fixture } from './testkit.js'

// 문단은 모두 사람이 쓴 것으로 둔다: 에이전트 쓰기가 모두 제안이 된다
vi.mock('./agentSuggest.js', async (orig) => ({ ...(await orig<typeof import('./agentSuggest.js')>()), humanBlocks: async () => new Set(['Alpha.', 'Beta.', 'Gamma.', 'Delta.', 'Epsilon.']) }))

const CLAIM_MS = 1500
const NOTE_LINE = '정한 시간(30분) 안에 맡지 않아 이 의견을 거뒀습니다'

describe('맡을 시간이 지나면 의견을 거두고 한 번짜리 실행이 맡는다', () => {
  let tmp: string
  let repo: string
  let app: ReturnType<typeof buildApp>
  const RID = 'sample-research'
  const noteFile = 'workbench/notes/talk/note.md'
  const target = { kind: 'note', rid: RID, file: noteFile }
  const NOTE = '# Talk\n\nAlpha.\n\nBeta.\n\nGamma.\n\nDelta.\n\nEpsilon.\n'
  const noteText = () => fs.readFileSync(path.join(repo, noteFile), 'utf8')
  type Held = { id: string; before: string; after: string; title: string; at: string; chat?: string; revising?: boolean; reviseError?: string; reviseUntil?: string; reviseReleased?: boolean }
  type Item = { kind: string; text?: string; queued?: boolean }
  const held = async () => (await app.inject({ method: 'GET', url: `/api/agent-edits?scope=${RID}` })).json().suggestions as Held[]
  const one = async (before: string) => (await held()).find((x) => x.before === before)!
  const opinion = (id: string, text: string) => app.inject({ method: 'POST', url: '/api/agent-edits/suggestions/opinion', payload: { id, text } })
  const chatOf = async (id: string) => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat as { state: string; items: Item[] }
  const say = (id: string, text: string) => app.inject({ method: 'POST', url: `/api/agent-chats/${id}/messages`, payload: { text } })
  const settings = (id: string, payload: Record<string, unknown>) => app.inject({ method: 'POST', url: `/api/agent-chats/${id}/settings`, payload })
  const write = (chat: string, old: string, next: string) =>
    app.inject({ method: 'POST', url: '/api/agent-edits/write', payload: { target, baseHash: hashOf(noteText()), agent: 'codex', chat, edits: [{ old, new: next, reason: 'r' }] } })
  const seen: string[] = []
  /** 붙잡힌 차례를 푼다 (대화마다) */
  const holds = new Map<string, () => void>()
  /** 실행기가 inbox에서 가져갔지만 에이전트가 아직 읽지 않은 지시 (SDK의 unread). showUnread가 거짓이면 읽은 것으로 알린다 */
  const pulled = new Map<string, Turn[]>()
  let showUnread = true
  /** 「길게」면 풀 때까지(또는 멈출 때까지) 붙잡는다. 「do: 문단 => 새 글」이면 그 문단을 고친다 */
  async function* turn(input: RunInput, prompt: string): AsyncGenerator<RunEvent> {
    seen.push(prompt)
    if (prompt.includes('길게')) await new Promise<void>((r) => { holds.set(input.chat!, r); input.signal.addEventListener('abort', () => r()) })
    if (input.signal.aborted) return
    const m = /do: (.+?) => (.+)/.exec(prompt)
    if (m) await write(input.chat!, m[1]!, m[2]!)
    yield { type: 'text', text: '네.' }
    yield { type: 'result', ok: true }
  }
  /** 「쥐기」 차례면 그동안 inbox에 온 지시를 가져가기만 하고 읽지 않은 채 멈출 때까지 붙잡는다 (SDK가 가져갔지만 읽지 않은 지시) */
  const runner: AgentRunner = async function* (input) {
    const mine: Turn[] = []
    pulled.set(input.chat!, mine)
    input.control?.({ interrupt: async () => false, unread: () => (showUnread ? [...mine] : []) })
    const it = input.inbox![Symbol.asyncIterator]()
    for (let prompt: string | undefined = input.prompt; prompt !== undefined;) {
      if (prompt.includes('쥐기')) {
        seen.push(prompt)
        void (async () => { for (;;) { const x = await it.next(); if (x.done) return; mine.push(x.value) } })()
        await new Promise<void>((r) => input.signal.addEventListener('abort', () => r()))
        return
      }
      yield* turn(input, prompt)
      const x = await it.next()
      prompt = x.done ? undefined : x.value.prompt
    }
  }
  const ask = vi.fn(async () => '')
  const open = async (text: string) => {
    const id = (await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: RID, text, write: 'notes' } })).json().chat.id as string
    await vi.waitFor(async () => expect((await chatOf(id)).state).toBe('idle'))
    // 노트를 고치는 대화: 사용자가 「노트 쓰기 허용」을 켰다 (명세 112)
    await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/note-tools`, payload: { on: true } })
    return id
  }
  /** 대화가 쉬는 동안 그 문단의 제안을 만든다 */
  const suggest = async (chat: string, before: string, after: string) => {
    expect((await write(chat, before, after)).json()).toMatchObject({ ok: true, suggested: 1 })
    return one(before)
  }
  const lapsed = (before: string, after: string) => vi.waitFor(async () => expect((await one(before)).after).toBe(after), { timeout: 8000, interval: 50 })
  const quiet = () => new Promise((r) => setTimeout(r, OPINION_QUIET_MS + 300))

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-suggest-claim-'))
    repo = path.join(tmp, RID)
    fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
    fs.mkdirSync(path.join(repo, 'workbench/notes/talk'), { recursive: true })
    fs.writeFileSync(path.join(repo, noteFile), NOTE)
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    app = buildApp({ configDir: path.join(tmp, 'config'), ask, agentRunner: runner, agentCommits: false, opinionClaimMs: CLAIM_MS })
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
  })
  afterAll(async () => {
    for (const r of holds.values()) r()
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('다음 차례를 기다리는 의견은 그것만 거두고, 함께 기다리던 다른 지시는 남는다 (#928 지적 7 · 3)', async () => {
    const chat = await open('그냥 있어 주세요')
    const s = await suggest(chat, 'Alpha.', 'Alpha, from a busy chat.')
    // 일하는 중에 설정이 바뀌어 다음 지시는 다음 차례를 기다린다
    expect((await say(chat, '길게 생각해 주세요')).statusCode).toBe(200)
    await vi.waitFor(() => expect(holds.has(chat)).toBe(true))
    expect((await settings(chat, { effort: 'max' })).statusCode).toBe(200)
    expect((await say(chat, '앞에 보낸 말')).statusCode).toBe(200)
    ask.mockResolvedValueOnce('```before\nAlpha.\n```\n```after\nAlpha, after the claim lapsed.\n```')
    const res = await opinion(s.id, '늦게 맡으면 풀어요')
    expect(res.json().suggestion).toMatchObject({ revising: true, reviseChat: { id: chat } })
    expect(res.json().suggestion.reviseUntil).toBeTruthy()
    expect((await say(chat, '뒤에 보낸 말')).statusCode).toBe(200)
    // 지적 3: 보낸 뒤 제안의 제목이 바뀌어도(다시 그린 의견 줄이 달라져도) 보낸 그대로 찾는다
    const dir = path.join(tmp, 'config', 'agent-edits')
    const file = path.join(dir, fs.readdirSync(dir).find((f) => f.startsWith('edits-'))!)
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('"title": "Talk"', '"title": "Talk, renamed"').replaceAll('"title":"Talk"', '"title":"Talk, renamed"'))
    await lapsed('Alpha.', 'Alpha, after the claim lapsed.')
    expect(ask).toHaveBeenCalledTimes(1)
    const c = await chatOf(chat)
    // 의견 줄만 빠지고 거둔 까닭이 한 줄 남는다. 앞뒤에 보낸 말은 그대로 다음 차례를 기다린다
    expect(c.items.some((x) => x.kind === 'user' && x.text?.includes('늦게 맡으면'))).toBe(false)
    expect(c.items.filter((x) => x.kind === 'user' && x.queued).map((x) => x.text)).toEqual(['앞에 보낸 말', '뒤에 보낸 말'])
    expect(c.items.some((x) => x.kind === 'text' && x.text?.includes(NOTE_LINE))).toBe(true)
    holds.get(chat)!()
    await vi.waitFor(async () => expect((await chatOf(chat)).state).toBe('idle'))
    // 다음 차례는 남은 두 말만 읽었다: 같은 제안을 대화와 한 번짜리 실행이 함께 고치지 않는다
    expect(seen.at(-1)).toContain('앞에 보낸 말')
    expect(seen.at(-1)).toContain('뒤에 보낸 말')
    expect(seen.some((p) => p.includes('늦게 맡으면'))).toBe(false)
    await quiet()
    expect(await one('Alpha.')).toMatchObject({ after: 'Alpha, after the claim lapsed.' })
    expect((await one('Alpha.')).reviseError).toBeUndefined()
  })

  it('자리를 기다리는(queued) 대화의 차례에 실린 의견도 거두고, 그 대화는 그 의견을 읽지 않는다 (#928 지적 1)', async () => {
    const busy = await open('그냥 있어 주세요')
    const chat = await open('그냥 있어 주세요')
    const s = await suggest(chat, 'Beta.', 'Beta, from a waiting chat.')
    expect((await app.inject({ method: 'PUT', url: '/api/settings/agents', payload: { limits: { chats: 1 } } })).statusCode).toBe(200)
    try {
      expect((await say(busy, '길게 생각해 주세요')).statusCode).toBe(200)
      await vi.waitFor(() => expect(holds.has(busy)).toBe(true))
      // 설정이 바뀐 쉬는 대화: 에이전트를 다시 열어야 해서 차례가 자리를 기다린다
      expect((await settings(chat, { effort: 'max' })).statusCode).toBe(200)
      const calls = ask.mock.calls.length
      ask.mockResolvedValueOnce('```before\nBeta.\n```\n```after\nBeta, by the one-shot.\n```')
      const res = await opinion(s.id, '줄 서서 기다리면 풀어요')
      expect(res.json().suggestion.reviseUntil).toBeTruthy()
      await vi.waitFor(async () => expect((await chatOf(chat)).state).toBe('queued'))
      await lapsed('Beta.', 'Beta, by the one-shot.')
      expect(ask.mock.calls.length).toBe(calls + 1)
      const c = await chatOf(chat)
      expect(c.state).toBe('idle')
      expect(c.items.some((x) => x.kind === 'user' && x.text?.includes('줄 서서'))).toBe(false)
      expect(c.items.some((x) => x.kind === 'text' && x.text?.includes(NOTE_LINE))).toBe(true)
      holds.get(busy)!()
      await vi.waitFor(async () => expect((await chatOf(busy)).state).toBe('idle'))
      await quiet()
      expect(seen.some((p) => p.includes('줄 서서'))).toBe(false)
      expect((await chatOf(chat)).state).toBe('idle')
    } finally {
      await app.inject({ method: 'PUT', url: '/api/settings/agents', payload: { limits: { chats: null } } })
    }
  })

  it('맡은 의견이 읽히지 않고 다음 차례로 돌아오면 맡음을 거두고 다시 시간을 건다 (#928 지적 2)', async () => {
    const chat = await open('그냥 있어 주세요')
    const s = await suggest(chat, 'Gamma.', 'Gamma, from a holding chat.')
    // 실행기가 일하는 중에 넘긴 지시를 가져가지만 아직 읽지 않는다. 처음에는 읽은 것으로 알린다(옛 실행기처럼): 의견을 맡은 것으로 본다
    showUnread = false
    expect((await say(chat, '쥐기')).statusCode).toBe(200)
    await vi.waitFor(() => expect(seen.at(-1)).toBe('쥐기'))
    const calls = ask.mock.calls.length
    ask.mockResolvedValueOnce('```before\nGamma.\n```\n```after\nGamma, after the take was undone.\n```')
    const res = await opinion(s.id, '읽기 전에 멈추면 다시 기다려요')
    expect(res.json().suggestion).toMatchObject({ revising: true, reviseChat: { id: chat } })
    await vi.waitFor(() => expect(pulled.get(chat)?.some((x) => x.prompt.includes('읽기 전에'))).toBe(true))
    // 늦어도 시간이 되면 맡은 것을 알아보고 카드의 「…까지」를 지운다 (지적 11)
    await vi.waitFor(async () => expect((await one('Gamma.')).reviseUntil).toBeUndefined(), { timeout: 8000, interval: 50 })
    expect(ask.mock.calls.length).toBe(calls)
    // 그 차례가 의견을 읽지 못하고 멈춘다: 앱이 그 의견을 다음 차례를 기다리는 지시로 되돌린다
    showUnread = true
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${chat}/stop` })).statusCode).toBe(200)
    // 맡음이 풀려 시간이 다시 걸리고(이미 지났으면 곧바로), 의견을 거둔 뒤 한 번짜리 실행이 맡는다
    await lapsed('Gamma.', 'Gamma, after the take was undone.')
    expect(ask.mock.calls.length).toBe(calls + 1)
    const c = await chatOf(chat)
    expect(c.items.some((x) => x.kind === 'user' && x.text?.includes('읽기 전에'))).toBe(false)
    expect(c.items.some((x) => x.kind === 'text' && x.text?.includes(NOTE_LINE))).toBe(true)
    // 대화를 이어도 그 의견은 다시 가지 않는다
    expect((await say(chat, '이어서요')).statusCode).toBe(200)
    await vi.waitFor(async () => expect((await chatOf(chat)).state).toBe('idle'))
    expect(seen.at(-1)).not.toContain('읽기 전에')
  })

  it('일하는 중에 넘겨 실행기가 가져갔지만 아직 읽지 않은 의견은 거두지 못하므로 한 번짜리 실행을 시작하지 않고 기다린다 (U3)', async () => {
    const chat = await open('그냥 있어 주세요')
    const s = await suggest(chat, 'Delta.', 'Delta, from a holding chat.')
    showUnread = true
    expect((await say(chat, '쥐기')).statusCode).toBe(200)
    await vi.waitFor(() => expect(seen.at(-1)).toBe('쥐기'))
    const calls = ask.mock.calls.length
    const res = await opinion(s.id, '가져갔지만 읽지 않음')
    expect(res.json().suggestion.reviseUntil).toBeTruthy()
    await new Promise((r) => setTimeout(r, CLAIM_MS + 600))
    // 시간이 지났지만 거둘 수 없다: 한 번짜리 실행을 부르지 않았고, 아직 그 대화가 맡을 의견이다
    expect(ask.mock.calls.length).toBe(calls)
    expect(await one('Delta.')).toMatchObject({ revising: true, reviseChat: { id: chat } })
    expect((await chatOf(chat)).items.some((x) => x.kind === 'user' && x.text?.includes('가져갔지만'))).toBe(true)
    // 멈추면 그 의견이 다음 차례를 기다리는 지시로 돌아오고, 그제야 거두어 한 번짜리 실행이 맡는다
    ask.mockResolvedValueOnce('```before\nDelta.\n```\n```after\nDelta, by the one-shot.\n```')
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${chat}/stop` })).statusCode).toBe(200)
    await lapsed('Delta.', 'Delta, by the one-shot.')
    expect(ask.mock.calls.length).toBe(calls + 1)
  })

  it('맡기 전에 사용자가 대화에서 의견을 빼면 다시 쓰기를 거두고, 한 번짜리 실행은 시작하지 않는다 (#928 N1)', async () => {
    const chat = await open('그냥 있어 주세요')
    const s = await suggest(chat, 'Epsilon.', 'Epsilon, from a busy chat.')
    expect((await say(chat, '길게 생각해 주세요')).statusCode).toBe(200)
    await vi.waitFor(() => expect(holds.has(chat)).toBe(true))
    expect((await settings(chat, { effort: 'low' })).statusCode).toBe(200)
    const calls = ask.mock.calls.length
    expect((await opinion(s.id, '이건 빼겠습니다')).json().suggestion.reviseUntil).toBeTruthy()
    // 「다음에 보냄」에서 그 의견을 뺀다
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${chat}/unqueue`, payload: { index: 0 } })).statusCode).toBe(200)
    await vi.waitFor(async () => expect((await one('Epsilon.')).reviseError).toBe('의견을 대화에서 뺐습니다. 다시 보내 주세요'))
    expect((await one('Epsilon.')).revising).toBeUndefined()
    await new Promise((r) => setTimeout(r, CLAIM_MS + 600))
    expect(ask.mock.calls.length).toBe(calls)
    expect((await one('Epsilon.')).after).toBe('Epsilon, from a busy chat.')
    holds.get(chat)!()
    await vi.waitFor(async () => expect((await chatOf(chat)).state).toBe('idle'))
  })
})
