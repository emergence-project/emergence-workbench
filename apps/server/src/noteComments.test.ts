// 「수정 검토」의 댓글을 고른 대화로 (12/28 사용자 결정). 에이전트는 가짜 실행기다: 실제 모델은 돌리지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { lineKeyOf } from './agentChatsWithdraw.js'
import { buildApp } from './app.js'
import { hashOf } from './fsutil.js'
import { answerPart, answerTo, readPlace, saidBefore } from './noteComments.js'
import { recordAdd } from './recordMcpTestkit.js'
import { fixture } from './testkit.js'
import { SCREEN } from './testPassword.js'

vi.mock('./agentMcpHttp.js', async (orig) => (await import('./recordMcpTestkit.js')).catchMcp(await orig()))
/** 사람이 쓴 문단: Beta만. 그 고침은 제안이 되고 나머지는 바로 들어간다 */
vi.mock('./agentSuggest.js', async (orig) => ({ ...(await orig<typeof import('./agentSuggest.js')>()), humanBlocks: async () => new Set(['Beta.']) }))

const user = (at: string, text: string, more = {}) => ({ kind: 'user' as const, at, text, ...more })
const said = (text: string) => ({ kind: 'text' as const, at: 'x', text })
const end = (ok = true) => ({ kind: 'result' as const, at: 'x', ok })

describe('댓글의 답', () => {
  it('일하는 중에 온 댓글의 답은 그 차례가 아니라 다음 차례의 마지막 말이고, 뒤에 이어 쓴 말의 답은 아니다', () => {
    const line = lineKeyOf({ at: '2', text: '왜죠?' })
    const items = [user('1', '긴 일'), user('2', '왜죠?'), said('긴 일의 답'), end(), said('찾는 중'), said('짧아서요.'), end()]
    // 기다리는 동안 앞 차례가 남긴 것은 답이 아니다. 세는 것은 줄 서 있는 동안뿐이다
    expect(saidBefore([user('1', '긴 일'), user('2', '왜죠?', { queued: true }), said('긴 일의 답'), end()], line)).toBe(2)
    expect(saidBefore(items, line)).toBeUndefined()
    expect(answerTo(items, line, 'c-1', 2)).toBe('짧아서요.')
    expect(answerTo([...items.slice(0, 4), end()], line, 'c-1', 2)).toBeUndefined()
    expect(answerTo([user('2', '왜죠?'), said('짧아서요.'), end(), user('3', '그럼 다음은?'), said('다음은 이것'), end()], line, 'c-1')).toBe('짧아서요.')
    expect(answerTo([user('2', '왜죠?')], line, 'c-1')).toBeUndefined()
    expect(answerTo([said('다른 말')], line, 'c-1')).toBeUndefined()
  })
  it('멈춘 차례는 이어 하면 그 답까지 보고, 오류로 끝난 차례가 쓰다 만 글은 답이 아니다', () => {
    const line = lineKeyOf({ at: '2', text: '왜죠?' }), cut = [user('2', '왜죠?'), said('쓰다 만 글'), end(false)]
    expect(answerTo([...cut, user('3', '계속'), said('짧아서요.'), end()], line, 'c-1')).toBe('짧아서요.')
    expect(answerTo(cut, line, 'c-1', 0, true)).toBeUndefined()
    // 답을 마친 뒤 다른 차례가 오류로 끝나도 그 답은 남는다
    expect(answerTo([user('2', '왜죠?'), said('짧아서요.'), end(), user('3', '다음'), end(false)], line, 'c-1', 0, true)).toBe('짧아서요.')
  })
  it('한 차례에 댓글이 여럿이면 줄 머리로 나눈다. 머리가 없으면 답 전체다', () => {
    const both = '[#c-1] 첫 답\n이어서\n\n[#c-2]\n둘째 답'
    expect(answerPart(both, 'c-1')).toBe('첫 답\n이어서')
    expect(answerPart(both, 'c-2')).toBe('둘째 답')
    expect(answerPart('그냥 답', 'c-1')).toBe('그냥 답')
  })
  it('기록 자리를 되읽는다', () => { expect(readPlace('a/b/note-talk/c-1')).toEqual({ rid: 'a/b', target: 'note-talk', id: 'c-1' }) })
})

describe('고른 대화로 댓글 보내기', () => {
  let tmp: string, repo: string
  let app: ReturnType<typeof buildApp>
  const RID = 'sample-research', noteFile = 'workbench/notes/talk/note.md', key = `note:${RID}:${noteFile}`
  const target = { kind: 'note', rid: RID, file: noteFile }
  type Item = { kind: string; text?: string; at: string; queued?: boolean; comment?: { n?: number; quote?: string; suggestion?: string; title: string } }
  type Talk = { id: string; state: string; body: string; answers: { by: string; body: string }[] }
  const post = (url: string, payload: object, headers = {}) => app.inject({ method: 'POST', url, payload, headers })
  const get = async (url: string) => (await app.inject({ method: 'GET', url })).json()
  const chatOf = async (id: string) => (await get(`/api/agent-chats/${id}`)).chat as { id: string; title: string; state: string; comment?: boolean; items: Item[] }
  const talks = async () => (await get(`/api/researches/${RID}/comments/note-talk`)).comments as Talk[]
  const review = async () => (await get(`/api/agent-edits/review?key=${encodeURIComponent(key)}`)).review as { hash: string; hunks: { id: string }[]; asked?: { id: string; chat: { id: string }; waiting?: true }[] }
  const noteText = () => fs.readFileSync(path.join(repo, noteFile), 'utf8')
  const write = (chat: string | undefined, old: string, next: string) => post('/api/agent-edits/write', { target, baseHash: hashOf(noteText()), agent: 'claude-code', ...(chat && { chat }), edits: [{ old, new: next, reason: 'why' }] })
  const discuss = async (text: string, to: object, headers = {}) => { const r = await review(); return post('/api/agent-edits/discuss', { key, hash: r.hash, hunk: r.hunks[0]!.id, ask: '수정', text, to, n: 2 }, headers) }
  const seen: string[] = []
  let release: (() => void) | undefined
  /** 「길게」면 풀 때까지 붙잡고, 그 밖에는 바로 답한다 */
  async function* turn(input: RunInput, prompt: string): AsyncGenerator<RunEvent> {
    seen.push(prompt)
    // 넘긴 글에는 앞서 주고받은 말도 있다: 이번 댓글만 본다
    const own = prompt.split("The user's comment:\n").at(-1)!
    if (own.includes('길게')) await new Promise<void>((r) => { release = r })
    // 「말없이」면 고치지도 말하지도 않고 끝낸다
    if (own.includes('말없이')) { yield { type: 'result', ok: true }; return }
    const m = /do: (.+?) => (.+)/.exec(own)
    if (m) await write(input.chat, m[1]!, m[2]!)
    yield { type: 'text', text: `답: ${/say: (.+)/.exec(own)?.[1] ?? (prompt.includes('comment') ? '댓글' : '지시')}` }
    yield { type: 'result', ok: true }
  }
  const runner: AgentRunner = async function* (input) {
    yield* turn(input, input.prompt)
    for await (const x of input.inbox!) yield* turn(input, x.prompt)
  }
  const ask = vi.fn(async () => '한 번짜리 답')
  const idle = (id: string) => vi.waitFor(async () => expect((await chatOf(id)).state).toBe('idle'))
  const open = async (text: string) => { const id = (await post('/api/agent-chats', { rid: RID, text, write: 'notes' })).json().chat.id as string; return id }
  const answered = (body: string) => vi.waitFor(async () => { const c = (await talks()).find((x) => x.body === body); expect(c?.answers).toHaveLength(1); return c! }, { timeout: 6000, interval: 100 })

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-note-comments-'))
    repo = path.join(tmp, RID)
    fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
    fs.mkdirSync(path.join(repo, 'workbench/notes/talk'), { recursive: true })
    fs.writeFileSync(path.join(repo, noteFile), '# Talk\n\nAlpha.\n\nBeta.\n')
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    app = buildApp({ configDir: path.join(tmp, 'config'), ask, agentRunner: runner, agentCommits: false })
    expect((await post('/api/researches', { path: repo })).statusCode).toBe(200)
    expect((await write(undefined, 'Alpha.', 'Alpha, sharper.')).statusCode).toBe(200)
  })
  afterAll(async () => {
    release?.()
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('있는 대화가 읽어 답하면 답이 댓글에 그 대화와 함께 붙고, 한 번짜리 실행은 부르지 않는다', async () => {
    const chat = await open('안녕')
    await idle(chat)
    expect((await discuss('왜 바꿨나요?', { chat })).statusCode).toBe(200)
    const c = await answered('왜 바꿨나요?')
    expect(c.answers[0]).toMatchObject({ by: 'claude-code', body: '답: 댓글' })
    expect((await review()).asked).toEqual([{ id: c.id, chat: { id: chat, rid: RID } }])
    // 대화에는 사용자의 댓글 그대로 보이고, 어디의 댓글인지 표시가 있다. 에이전트는 문단의 전 · 후와 이유를 받는다
    const line = (await chatOf(chat)).items.find((x) => x.comment)
    expect(line).toMatchObject({ text: '왜 바꿨나요?', comment: { title: 'talk', n: 2, quote: 'Alpha, sharper.', record: c.id } })
    for (const part of ['Alpha.', 'Alpha, sharper.', 'why', '왜 바꿨나요?', 'note_edit']) expect(seen.at(-1)).toContain(part)
    expect(ask).not.toHaveBeenCalled()
  })

  it('일하는 중인 대화는 그 차례가 끝난 뒤 읽는다: 그동안 기다리는 중이고, 거두면 대화와 기록에서 사라지고 글이 돌아온다', async () => {
    const chat = await open('길게 일해 주세요')
    await vi.waitFor(() => expect(release).toBeTruthy())
    expect((await discuss('거둘 댓글', { chat })).statusCode).toBe(200)
    const id = (await talks()).find((x) => x.body === '거둘 댓글')!.id
    expect((await review()).asked?.find((a) => a.id === id)).toMatchObject({ waiting: true })
    const back = await post('/api/agent-edits/comment/withdraw', { key, record: id })
    expect(back.json()).toEqual({ ok: true, text: '거둘 댓글' })
    expect((await talks()).some((x) => x.body === '거둘 댓글')).toBe(false)
    expect((await chatOf(chat)).items.some((x) => x.text === '거둘 댓글')).toBe(false)
    expect((await discuss('남길 댓글', { chat })).statusCode).toBe(200)
    release!()
    expect((await answered('남길 댓글')).answers[0]!.body).toBe('답: 댓글')
    expect(seen.some((p) => p.includes('거둘 댓글'))).toBe(false)
    const kept = (await talks()).find((x) => x.body === '남길 댓글')!.id
    expect((await post('/api/agent-edits/comment/withdraw', { key, record: kept })).statusCode).toBe(404)
  })

  it('줄 선 댓글의 차례가 글 없이 끝나면 앞 차례의 답을 붙이지 않고, 답을 쓰지 않았다고 적는다', async () => {
    release = undefined
    const chat = await open('길게 일해 주세요')
    await vi.waitFor(() => expect(release).toBeTruthy())
    expect((await discuss('말없이 끝낼 댓글', { chat })).statusCode).toBe(200)
    release!()
    expect((await answered('말없이 끝낼 댓글')).answers[0]).toMatchObject({ by: '앱', body: expect.stringContaining('답을 쓰지 않고 끝났습니다') })
  })

  it('댓글에 답하는 중에 댓글이 하나 더 오면 저마다 제 차례의 답이 붙는다', async () => {
    const chat = await open('안녕')
    await idle(chat)
    release = undefined
    expect((await discuss('길게 say: 첫째', { chat })).statusCode).toBe(200)
    await vi.waitFor(() => expect(release).toBeTruthy())
    expect((await discuss('say: 둘째', { chat })).statusCode).toBe(200)
    release!()
    expect((await answered('say: 둘째')).answers[0]!.body).toBe('답: 둘째')
    expect((await answered('길게 say: 첫째')).answers[0]!.body).toBe('답: 첫째')
  })

  it('댓글과 기록에 단 글이 함께 줄 서도 저마다 제 차례의 답이 붙고, 글 없이 끝난 댓글에 기록의 답을 붙이지 않는다', async () => {
    const records = `/api/researches/${RID}/comments/project`
    const memoOf = async (id: string) => ((await get(records)).comments as Talk[]).find((x) => x.id === id)!
    for (const [k, first, comment] of [[1, 'comment', 'say: 댓글 답'], [2, 'memo', 'say: 댓글 답'], [3, 'memo', '말없이'], [4, 'comment', '말없이']] as const) {
      release = undefined
      const chat = await open('길게 일해 주세요'), body = `${comment} ${k}`
      await vi.waitFor(() => expect(release).toBeTruthy())
      const memo = await recordAdd(chat, RID)
      const sends = [async () => expect((await discuss(body, { chat })).statusCode).toBe(200), async () => expect((await post(`${records}/${memo}/reply`, { text: `say: 기록 답 ${k}` }, SCREEN)).statusCode).toBe(200)]
      for (const send of first === 'comment' ? sends : [...sends].reverse()) await send()
      // 둘 다 도는 차례에 섞이지 않고 기다린다
      expect((await chatOf(chat)).items.filter((x) => x.queued)).toHaveLength(2)
      release!()
      expect((await answered(body)).answers[0]).toMatchObject(comment === '말없이' ? { by: '앱', body: expect.stringContaining('답을 쓰지 않고 끝났습니다') } : { by: 'claude-code', body: `답: 댓글 답 ${k}` })
      await idle(chat)
      expect((await memoOf(memo)).answers.filter((x) => x.by !== '사용자').map((x) => x.body)).toEqual([`답: 기록 답 ${k}`])
    }
  }, 40_000)

  it('새 대화는 노트 이름과 「댓글」 표시를 갖고, 그 노트의 다음 댓글을 받을 대화로 적힌다', async () => {
    expect(await get(`/api/agent-edits/note-chats?key=${encodeURIComponent(key)}`)).toEqual({})
    expect((await discuss('새 대화에 묻기', { new: { agent: 'claude-code' } })).statusCode).toBe(200)
    const c = await answered('새 대화에 묻기')
    const id = (await review()).asked!.find((a) => a.id === c.id)!.chat.id
    expect(await chatOf(id)).toMatchObject({ title: 'talk', comment: true })
    expect(await get(`/api/agent-edits/note-chats?key=${encodeURIComponent(key)}`)).toEqual({ talk: id })
  })

  it('보관한 대화 · 없는 대화에는 보내지 않고 기록도 남기지 않는다. 에이전트 도구는 받을 대화를 고르지 못한다', async () => {
    const chat = await open('안녕'), before = (await talks()).length
    await idle(chat)
    expect((await discuss('몰래', { chat }, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    await post(`/api/agent-chats/${chat}/archive`, { archived: true })
    expect((await discuss('보관', { chat })).statusCode).toBe(409)
    expect((await discuss('없음', { chat: 'nope' })).statusCode).toBe(409)
    expect((await talks()).length).toBe(before)
  })

  it('아직 노트에 넣지 않은 제안: 고른 대화가 답만 하면 실패로 적지 않고, 다시 쓰면 같은 제안이 바뀐다', async () => {
    expect((await write(undefined, 'Beta.', 'Beta, first.')).json()).toMatchObject({ suggested: 1 })
    const one = async () => (await get(`/api/agent-edits?scope=${RID}`)).suggestions[0] as { id: string; after: string; revising?: boolean; reviseError?: string; reviseWaiting?: boolean; talk?: { me?: true; text: string; chat?: string }[] }
    const chat = await open('안녕')
    await idle(chat)
    const s = await one(), opinion = (text: string, to: object) => post('/api/agent-edits/suggestions/opinion', { id: s.id, text, to, n: 1 })
    expect((await opinion('이대로 두면 어떤가요?', { chat })).statusCode).toBe(200)
    await vi.waitFor(async () => expect((await one()).talk?.at(-1)).toMatchObject({ text: '답: 댓글', chat }), { timeout: 6000, interval: 100 })
    expect((await one()).reviseError).toBeUndefined()
    expect((await opinion('do: Beta. => Beta, second.', { chat })).statusCode).toBe(200)
    await vi.waitFor(async () => expect(await one()).toMatchObject({ id: s.id, after: 'Beta, second.' }))
    // 일하는 중인 대화에 보낸 것은 기다리고, 거두면 말과 메모도 함께 빠진다
    release = undefined
    const busy = await open('길게 일해 주세요')
    await vi.waitFor(() => expect(release).toBeTruthy())
    const memos = (await talks()).length, says = (await one()).talk?.length
    expect((await opinion('기다릴 의견', { chat: busy })).statusCode).toBe(200)
    expect(await one()).toMatchObject({ revising: true, reviseWaiting: true })
    expect((await post('/api/agent-edits/comment/withdraw', { suggestion: s.id })).json()).toEqual({ ok: true, text: '기다릴 의견' })
    expect((await one()).revising).toBeUndefined()
    expect([(await talks()).length, (await one()).talk?.length]).toEqual([memos, says])
    // 거둔 자리에는 사용자가 거뒀다고 적는다: 맡을 시간이 지나 앱이 거둔 때의 글이 아니다
    expect((await chatOf(busy)).items.at(-1)?.text).toBe('사용자가 이 댓글을 거뒀습니다. 다른 대화에 보냅니다')
    // 줄 선 의견의 차례가 글 없이 끝나면 앞 차례의 답을 그 의견의 답으로 붙이지 않는다
    expect((await opinion('말없이 끝낼 의견', { chat: busy })).statusCode).toBe(200)
    release!()
    await vi.waitFor(async () => expect((await one()).reviseError).toContain('바꾸지 않고 끝났습니다'), { timeout: 6000, interval: 100 })
    expect((await one()).talk?.at(-1)).toMatchObject({ me: true, text: '말없이 끝낼 의견' })
  })

  it('에이전트 대화가 만든 노트는 그 대화를 적는다. 주제로 옮겨도 같은 노트다', async () => {
    const made = (await post(`/api/researches/${RID}/notes`, { kind: 'note', name: 'Fresh', chat: 'c-9' })).json() as { path: string }
    const chats = (file: string) => get(`/api/agent-edits/note-chats?key=${encodeURIComponent(`note:${RID}:${file}`)}`)
    expect(await chats(made.path)).toEqual({ made: 'c-9' })
    const own = (await post(`/api/researches/${RID}/notes`, { kind: 'note', name: 'Mine' })).json() as { path: string }
    expect(await chats(own.path)).toEqual({})
    // 주제 폴더를 쓰는 프로젝트에서 주제를 달면 노트 폴더가 주제 아래로 옮겨 간다
    fs.mkdirSync(path.join(repo, 'workbench/topics'), { recursive: true })
    const base = `/api/researches/${RID}`
    const topic = (await post(`${base}/topics`, { title: 'Moved', baseHash: (await get(`${base}/topics`)).hash })).json() as { topic: { id: string } }
    const hash = ((await get(`${base}/notes`)).notes as { file: string; hash: string }[]).find((n) => n.file === made.path)!.hash
    const moved = (await app.inject({ method: 'PATCH', url: `${base}/notes/head`, payload: { file: made.path, patch: { topics: [topic.topic.id] }, baseHash: hash } })).json() as { note: { file: string } }
    expect(moved.note.file).toMatch(/^workbench\/topics\//)
    expect(await chats(moved.note.file)).toEqual({ made: 'c-9' })
  })
})
