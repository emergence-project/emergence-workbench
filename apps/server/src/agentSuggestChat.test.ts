// 제안에 보낸 의견은 그 제안을 만든 에이전트 대화로 간다 (12/1 사용자 결정 「다시 제안은 그 제안을 만든 에이전트 대화로 보내게」).
// 에이전트는 가짜 실행기다: 앱 MCP의 note_edit가 하듯 그 대화 id를 붙여 쓰기 API를 부른다. 실제 모델은 돌리지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { OPINION_QUIET_MS, opinionMemo, opinionMessage, turnOver } from './agentSuggestChat.js'
import { buildApp } from './app.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createMcpServer } from './mcp.js'
import { hashOf } from './fsutil.js'
import { fixture } from './testkit.js'

// 문단은 모두 사람이 쓴 것으로 둔다: 에이전트 쓰기가 모두 제안이 된다
vi.mock('./agentSuggest.js', async (orig) => ({ ...(await orig<typeof import('./agentSuggest.js')>()), humanBlocks: async () => new Set(['Alpha.', 'Alpha, mine.', 'Beta.', 'Gamma.']) }))

describe('의견을 받을 대화', () => {
  it('일하는 중 · 허락을 기다림 · 줄 선 대화와 다음 차례에 읽을 지시가 남은 대화는 아직 끝나지 않았다', () => {
    const user = (queued?: boolean) => ({ kind: 'user' as const, at: '', text: 'x', ...(queued && { queued }) })
    expect(turnOver({ state: 'idle', items: [user()] })).toBe(true)
    expect(turnOver({ state: 'stopped', items: [] })).toBe(true)
    expect(turnOver({ state: 'running', items: [] })).toBe(false)
    expect(turnOver({ state: 'waiting', items: [] })).toBe(false)
    expect(turnOver({ state: 'queued', items: [] })).toBe(false)
    expect(turnOver({ state: 'idle', items: [user(true)] })).toBe(false)
  })
  it('넘기는 글에 문단 · 제안했던 글 · 이유 · 의견과 고칠 곳이 든다', () => {
    const m = opinionMessage({ id: 's1', key: 'k', target: { kind: 'concept', id: 'rough' }, title: 'Rough', before: 'Old.', after: '', reason: 'why', at: '' }, '지우지 마세요')
    expect(m.shown).toContain('지우지 마세요')
    expect(m.shown).toContain('Rough')
    for (const part of ['Old.', 'deleting the paragraph', 'why', '지우지 마세요', 'concept_edit', 'rough']) expect(m.prompt).toContain(part)
  })
  it('기록에 남기는 메모에 의견과 어느 노트 · 제안에 대한 것인지가 든다 (12/8 #928)', () => {
    const s = { id: 's1', key: 'k', target: { kind: 'note' as const, rid: 'p', file: 'n.md' }, title: 'Talk', section: 'Intro', before: 'Old.', after: 'New.', at: '' }
    const memo = opinionMemo(s, '더 짧게')
    for (const part of ['더 짧게', 'Talk › Intro', 'New.', '제안을 만든 대화']) expect(memo).toContain(part)
    expect(opinionMemo({ ...s, after: '' }, 'x')).toContain('지우자는 제안')
  })
})

describe('앱 MCP의 쓰기 도구', () => {
  /** 도구가 앱 서버에 보낸 몸 */
  const sentBy = async (opts: { chat?: string; appChat?: string }): Promise<Record<string, unknown>> => {
    let body: Record<string, unknown> = {}
    const f: typeof fetch = async (_url, init) => { if (init?.method === 'POST') body = JSON.parse(String(init.body)) as Record<string, unknown>; return new Response(JSON.stringify({ ok: true, hash: 'h', changes: 0, suggested: 1, key: 'k' }), { headers: { 'content-type': 'application/json' } }) }
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f, account: '', plugins: [], ...opts }).connect(a)
    const client = new Client({ name: 'codex', version: '0' })
    await client.connect(b)
    await client.callTool({ name: 'note_edit', arguments: { project: 'p', file: 'n.md', baseHash: 'h', edits: [{ old: 'a', new: 'b', reason: 'r' }] } })
    await client.close()
    return body
  }
  it('앱 안 대화에서 연 입구는 쓰기에 그 대화 id를 붙이고, 앱 밖 입구는 붙이지 않는다', async () => {
    expect(await sentBy({ chat: 'c-7' })).toMatchObject({ agent: 'codex', chat: 'c-7' })
    expect('chat' in (await sentBy({}))).toBe(false)
  })
})

describe('제안에 보낸 의견은 그 제안을 만든 대화로', () => {
  let tmp: string
  let repo: string
  let app: ReturnType<typeof buildApp>
  const RID = 'sample-research'
  const noteFile = 'workbench/notes/talk/note.md'
  const target = { kind: 'note', rid: RID, file: noteFile }
  const NOTE = '# Talk\n\nAlpha.\n\nBeta.\n\nGamma.\n'
  const noteText = () => fs.readFileSync(path.join(repo, noteFile), 'utf8')
  const records = () => { try { return fs.readFileSync(path.join(repo, 'workbench/comments/note-talk.md'), 'utf8') } catch { return '' } }
  type Held = { talk?: { me?: true; by?: string; text: string }[]; id: string; before: string; after: string; reason?: string; by?: string; at: string; chat?: string; revising?: boolean; reviseError?: string; reviseChat?: { id: string; rid: string }; reviseUntil?: string; reviseReleased?: boolean }
  const held = async () => (await app.inject({ method: 'GET', url: `/api/agent-edits?scope=${RID}` })).json().suggestions as Held[]
  const one = async (before: string) => (await held()).find((x) => x.before === before)!
  const opinion = (id: string, text: string) => app.inject({ method: 'POST', url: '/api/agent-edits/suggestions/opinion', payload: { id, text } })
  const chatOf = async (id: string) => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat as { state: string; archived: boolean; items: { kind: string; text?: string; queued?: boolean }[] }
  /** 앱 MCP의 note_edit가 하는 일: 그 대화 id와 에이전트 이름을 붙여 쓴다 */
  const write = (chat: string | undefined, old: string, next: string, reason: string) =>
    app.inject({ method: 'POST', url: '/api/agent-edits/write', payload: { target, baseHash: hashOf(noteText()), agent: 'codex', ...(chat && { chat }), edits: [{ old, new: next, reason }] } })
  const seen: string[] = []
  let release: (() => void) | undefined
  /** 차례마다 지시의 한 줄 「do: 문단 => 새 글」이 있으면 그 문단을 고치고, 「길게」면 풀 때까지 붙잡는다. 없으면 말만 한다 */
  async function* turn(input: RunInput, prompt: string): AsyncGenerator<RunEvent> {
    seen.push(prompt)
    if (prompt.includes('길게')) await new Promise<void>((r) => { release = r })
    const m = /do: (.+?) => (.+)/.exec(prompt)
    if (m) { await write(input.chat, m[1]!, m[2]!.replaceAll('⏎', '\n'), 'as asked'); yield { type: 'text', text: '고쳤습니다.' } } else yield { type: 'text', text: '그대로 두겠습니다.' }
    yield { type: 'result', ok: true }
  }
  const runner: AgentRunner = async function* (input) {
    yield* turn(input, input.prompt)
    for await (const x of input.inbox!) yield* turn(input, x.prompt)
  }
  const ask = vi.fn(async () => '```before\nGamma.\n```\n```after\nGamma, by the one-shot.\n```')
  const open = async (text: string) => {
    const id = (await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: RID, text, write: 'notes' } })).json().chat.id as string
    await vi.waitFor(async () => expect((await chatOf(id)).state).toBe('idle'))
    return id
  }

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-suggest-chat-'))
    repo = path.join(tmp, RID)
    fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
    fs.mkdirSync(path.join(repo, 'workbench/notes/talk'), { recursive: true })
    fs.writeFileSync(path.join(repo, noteFile), NOTE)
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    app = buildApp({ configDir: path.join(tmp, 'config'), ask, agentRunner: runner, agentCommits: false })
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('대화에서 온 쓰기가 제안이 되면 그 대화가 제안에 적히고, 의견은 그 대화의 지시로 가서 같은 제안이 새 글로 바뀐다', async () => {
    const chat = await open('do: Alpha. => Alpha, sharper.')
    const s = await one('Alpha.')
    expect(s).toMatchObject({ after: 'Alpha, sharper.', by: 'codex', chat })
    const res = await opinion(s.id, '더 짧게. do: Alpha. => Alpha, short.')
    expect(res.statusCode).toBe(200)
    // 대화로 갔다: 다시 쓰는 중과 그 대화가 붙는다. 기록에는 메모로 남아 그 기록 파일을 준다 (12/8 #928)
    expect(res.json().suggestion).toMatchObject({ id: s.id, revising: true, reviseChat: { id: chat, rid: RID } })
    expect(res.json().file.comments.at(-1)).toMatchObject({ kind: '메모', quote: 'Alpha.' })
    expect(res.json().file.comments.at(-1).body).toContain('더 짧게')
    expect(res.json().file.comments.at(-1).body).toContain('Alpha, sharper.')
    await vi.waitFor(async () => expect((await one('Alpha.')).after).toBe('Alpha, short.'))
    const next = await one('Alpha.')
    // 같은 제안(id · 문단 · 쓴 에이전트 · 대화), 새 글 · 이유 · 시각. 파일은 그대로
    expect(next).toMatchObject({ id: s.id, before: 'Alpha.', after: 'Alpha, short.', reason: 'as asked', by: 'codex', chat })
    // 주고받은 말이 제안과 함께 남는다: 처음 이유 → 내 의견 → 다시 쓴 이유 (12/27)
    expect(next.talk?.map((x) => [x.me ?? x.by, x.text])).toEqual([['codex', 'as asked'], [true, '더 짧게. do: Alpha. => Alpha, short.'], ['codex', 'as asked']])
    expect(next.at > s.at).toBe(true)
    expect(next.revising).toBeUndefined()
    expect(next.reviseError).toBeUndefined()
    expect(noteText()).toBe(NOTE)
    // 그 대화에 의견이 사용자의 말로 보이고, 에이전트는 문단 · 제안했던 글 · 의견 · 고칠 도구를 받았다
    const c = await chatOf(chat)
    expect(c.items.filter((x) => x.kind === 'user').at(-1)!.text).toContain('더 짧게')
    expect(seen.at(-1)).toContain('Alpha, sharper.')
    expect(seen.at(-1)).toContain('note_edit')
    expect(seen.at(-1)).toContain(noteFile)
    // 의견과 답은 대화에 있다: 기록은 답을 기다리지 않는 메모 하나이고(질문 기록이 아님), 한 번짜리 실행도 부르지 않는다
    expect(records()).toContain('더 짧게')
    expect((res.json().file.comments as { kind: string }[]).map((c) => c.kind)).toEqual(['메모'])
    expect(ask).not.toHaveBeenCalled()
    await vi.waitFor(async () => expect((await chatOf(chat)).state).toBe('idle'))
    expect((await one('Alpha.')).reviseError).toBeUndefined()
  })

  it('대화가 제안을 바꾸지 않고 차례를 끝내면 다시 쓰는 중이 풀리고 까닭과 그 대화가 카드에 남는다', async () => {
    const s = await one('Alpha.')
    expect((await opinion(s.id, '이대로가 낫지 않나요?')).statusCode).toBe(200)
    await vi.waitFor(async () => expect((await one('Alpha.')).reviseError).toBeTruthy(), { timeout: 5000, interval: 100 })
    const now = await one('Alpha.')
    expect(now).toMatchObject({ id: s.id, after: 'Alpha, short.', reviseChat: { id: s.chat } })
    expect(now.revising).toBeUndefined()
    expect(now.talk?.at(-1)).toMatchObject({ by: 'codex', text: '그대로 두겠습니다.' })
    // 다시 보내면 까닭이 지워진다
    expect((await opinion(s.id, 'do: Alpha. => Alpha!')).statusCode).toBe(200)
    await vi.waitFor(async () => expect((await one('Alpha.')).after).toBe('Alpha!'))
    expect((await one('Alpha.')).reviseError).toBeUndefined()
  })

  it('대화가 일하는 중이면 의견은 다음 차례에 읽히고, 그동안 다시 쓰는 중이며 또 보낼 수 없다', async () => {
    const s = await one('Alpha.')
    const sent = app.inject({ method: 'POST', url: `/api/agent-chats/${s.chat}/messages`, payload: { text: '길게 생각해 주세요' } })
    expect((await sent).statusCode).toBe(200)
    await vi.waitFor(() => expect(release).toBeTruthy())
    expect((await opinion(s.id, 'do: Alpha. => Alpha, later.')).statusCode).toBe(200)
    expect((await opinion(s.id, '또')).statusCode).toBe(409)
    expect(await one('Alpha.')).toMatchObject({ after: 'Alpha!', revising: true })
    release!()
    await vi.waitFor(async () => expect((await one('Alpha.')).after).toBe('Alpha, later.'))
    // 앞 차례가 끝난 것을 「바꾸지 않고 끝남」으로 잘못 보지 않았다
    expect((await one('Alpha.')).reviseError).toBeUndefined()
    await vi.waitFor(async () => expect((await chatOf(s.chat!)).state).toBe('idle'))
    await new Promise((r) => setTimeout(r, OPINION_QUIET_MS + 300))
    expect((await one('Alpha.')).reviseError).toBeUndefined()
  })

  it('다시 쓰는 사이 거절한 제안은 다시 쓰는 중에서 빠지고, 그 대화가 뒤에 쓰면 새 제안이 된다', async () => {
    const s = await one('Alpha.')
    release = undefined
    expect((await opinion(s.id, '길게. do: Alpha. => Alpha, late.')).statusCode).toBe(200)
    await vi.waitFor(() => expect(release).toBeTruthy())
    expect((await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: s.id, take: false } })).statusCode).toBe(200)
    expect(await one('Alpha.')).toBeUndefined()
    release!()
    await vi.waitFor(async () => expect((await one('Alpha.'))?.after).toBe('Alpha, late.'))
    const made = await one('Alpha.')
    expect(made.id).not.toBe(s.id)
    expect(made.revising).toBeUndefined()
    await vi.waitFor(async () => expect((await chatOf(s.chat!)).state).toBe('idle'))
    expect((await one('Alpha.')).reviseError).toBeUndefined()
  })

  it('다시 쓰는 사이 고친 글로 승인하면 노트에 그 글이 들어가고, 그 대화가 옛 문단을 고치려 해도 노트는 그대로다 (12/28)', async () => {
    const s = await one('Alpha.')
    release = undefined
    expect((await opinion(s.id, '길게. do: Alpha. => Alpha, too late.')).statusCode).toBe(200)
    await vi.waitFor(() => expect(release).toBeTruthy())
    expect((await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: s.id, take: true, text: 'Alpha, mine.', seen: s.after } })).statusCode).toBe(200)
    release!()
    await vi.waitFor(async () => expect((await chatOf(s.chat!)).state).toBe('idle'))
    expect(noteText()).toBe(NOTE.replace('Alpha.', 'Alpha, mine.'))
    // 노트를 다시 읽고 고친 문단을 바꾸려 하면 새 제안이 된다
    expect((await write(s.chat, 'Alpha, mine.', 'Alpha, agent again.', 'again')).json()).toMatchObject({ suggested: 1 })
    expect(noteText()).toBe(NOTE.replace('Alpha.', 'Alpha, mine.'))
    expect((await one('Alpha, mine.')).id).not.toBe(s.id)
  })

  it('대화를 보관했으면 한 번짜리 실행이 맡는다: 의견이 질문 기록으로 남고 대화에는 가지 않는다', async () => {
    const chat = await open('do: Gamma. => Gamma, first.')
    const s = await one('Gamma.')
    expect(s.chat).toBe(chat)
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${chat}/archive`, payload: { archived: true } })).statusCode).toBe(200)
    const turns = seen.length
    const res = await opinion(s.id, '기록으로')
    expect(res.statusCode).toBe(200)
    expect(res.json().suggestion.reviseChat).toBeUndefined()
    expect((res.json().file.comments as { kind: string }[]).filter((c) => c.kind === '질문')).toMatchObject([{ kind: '질문', quote: 'Gamma.' }])
    await vi.waitFor(async () => expect((await one('Gamma.')).after).toBe('Gamma, by the one-shot.'))
    expect(ask).toHaveBeenCalledTimes(1)
    expect(seen.length).toBe(turns)
    expect((await chatOf(chat)).archived).toBe(true)
  })

  it('앱 밖 에이전트의 제안(대화 없음)과 읽기만 하는 대화의 제안도 한 번짜리 실행이 맡는다', async () => {
    expect((await write(undefined, 'Beta.', 'Beta, outside.', 'outside')).json()).toMatchObject({ ok: true, suggested: 1 })
    const s = await one('Beta.')
    expect(s.chat).toBeUndefined()
    ask.mockResolvedValueOnce('```before\nBeta.\n```\n```after\nBeta, again.\n```')
    const res = await opinion(s.id, '다시')
    expect(res.json().suggestion).toMatchObject({ revising: true })
    expect(res.json().suggestion.reviseChat).toBeUndefined()
    await vi.waitFor(async () => expect((await one('Beta.')).after).toBe('Beta, again.'))
    // 같은 문단에 다른 대화가 다시 쓰면 그 대화가 제안의 주인이 된다 (id는 그대로). 그 대화가 읽기만 하게 바뀌면 받지 못한다
    const chat = await open('do: Beta. => Beta, from a chat.')
    const now = await one('Beta.')
    expect(now).toMatchObject({ id: s.id, after: 'Beta, from a chat.', chat })
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${chat}/settings`, payload: { write: 'read' } })).statusCode).toBe(200)
    ask.mockResolvedValueOnce('```before\nBeta.\n```\n```after\nBeta, read-only.\n```')
    expect((await opinion(now.id, '읽기만')).json().suggestion.reviseChat).toBeUndefined()
    await vi.waitFor(async () => expect((await one('Beta.')).after).toBe('Beta, read-only.'))
  })

  it('제안을 고쳐 승인하면 고친 글이 파일에 들어간다. 고치는 사이 제안이 바뀌었으면 쓰지 않고 제안도 남는다 (12/27)', async () => {
    const s = await one('Beta.')
    const take = (seen: string) => app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: s.id, take: true, text: 'Beta, my words.\n', seen } })
    expect((await take('an older suggestion')).statusCode).toBe(409)
    expect(noteText()).not.toContain('my words')
    expect((await one('Beta.')).id).toBe(s.id)
    expect((await take(s.after)).statusCode).toBe(200)
    expect(noteText()).toContain('\n\nBeta, my words.\n\nGamma.')
    expect(await one('Beta.')).toBeUndefined()
  })

  it('다른 대화에 보낸 댓글로 새 문단의 제안을 고쳐도 하나만 남고, 승인하면 글이 한 번만 들어간다 (12/28)', async () => {
    // 확인한 노트에서는 새 문단도 제안으로 남는다
    fs.writeFileSync(path.join(repo, noteFile), '# Talk\n\n## Summary\n\nLast.\n')
    fs.writeFileSync(path.join(repo, path.dirname(noteFile), 'note.yaml'), 'state: done\n')
    const maker = await open('do: ## Summary => ## Summary⏎⏎Definition. Extra.'), s = await one('## Summary')
    expect(s).toMatchObject({ chat: maker, after: '## Summary\n\nDefinition. Extra.' })
    // 같은 자리에 넣자는 또 다른 대화의 새 문단은 그대로 남는다
    const other = await open('do: ## Summary => ## Summary⏎⏎Another paragraph.')
    const picked = await open('안녕')
    const res = await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions/opinion', payload: { id: s.id, text: '빼줘. do: ## Summary => ## Summary⏎⏎Definition.', to: { chat: picked } } })
    expect(res.statusCode, res.body).toBe(200)
    await vi.waitFor(async () => expect((await held()).find((x) => x.id === s.id)).toMatchObject({ after: '## Summary\n\nDefinition.', chat: picked }))
    const left = (await held()).filter((x) => x.before === '## Summary')
    expect(left.map((x) => [x.chat, x.after]).sort()).toEqual([[other, '## Summary\n\nAnother paragraph.'], [picked, '## Summary\n\nDefinition.']].sort())
    expect((await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: s.id, take: true } })).statusCode).toBe(200)
    expect(noteText().match(/Definition\./g)).toHaveLength(1)
    expect(noteText()).not.toContain('Extra.')
  })

  it('새 문단의 제안을 다시 쓰는 사이 승인하면, 뒤에 온 새 글은 넣은 문단을 바꾸는 제안이 되어 글이 겹치지 않는다 (12/28)', async () => {
    fs.writeFileSync(path.join(repo, noteFile), '# Talk\n\n## Results\n\nLast.\n')
    const maker = await open('do: ## Results => ## Results⏎⏎Definition of the gap. Extra.'), s = await one('## Results')
    const take = (id: string) => app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id, take: true } })
    release = undefined
    expect((await opinion(s.id, '끝 문장을 빼 주세요. 길게. do: ## Results => ## Results⏎⏎Definition of the gap.')).statusCode).toBe(200)
    await vi.waitFor(() => expect(release).toBeTruthy())
    expect((await take(s.id)).statusCode).toBe(200)
    release!()
    await vi.waitFor(async () => expect(await one('Definition of the gap. Extra.')).toMatchObject({ after: 'Definition of the gap.', chat: maker }))
    expect(await one('## Results')).toBeUndefined()
    // 승인하기 전에는 넣은 글이 그대로다
    expect(noteText()).toBe('# Talk\n\n## Results\n\nDefinition of the gap. Extra.\n\nLast.\n')
    expect((await take((await one('Definition of the gap. Extra.')).id)).statusCode).toBe(200)
    expect(noteText()).toBe('# Talk\n\n## Results\n\nDefinition of the gap.\n\nLast.\n')
    // 그 차례가 끝난 뒤 같은 자리에 넣는 글은 별개의 새 문단이다
    await vi.waitFor(async () => expect((await chatOf(maker)).state).toBe('idle'))
    await new Promise((r) => setTimeout(r, OPINION_QUIET_MS + 300))
    await write(maker, '## Results', '## Results\n\nAnother paragraph.', 'new')
    expect((await one('## Results')).after).toBe('## Results\n\nAnother paragraph.')
  })
})
