// 부품으로 조립한 카드 (명세 176): screen_show는 있는 자료를 가리키는 카드를 대화에 놓고 저장소에는 아무것도 쓰지 않는다. 보이지 않을 것이 있으면 카드 대신 까닭을 돌려준다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import type { ScreenCard } from '@rw/core/contract/screenCard'
import type { AgentRunner, RunEvent } from './agentChats.js'
import { MAX_ITEMS } from './agentChatsStored.js'
import { briefFor } from './agentPrompts.js'
import { shareItems } from './agentShare.js'
import { buildApp } from './app.js'

const tmp: string[] = [], apps: ReturnType<typeof buildApp>[] = []
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close()
  for (const d of tmp.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})
/** 이 말에는 앞부분을 덜어 낼 만큼 긴 답이 온다 */
const LONG = '길게 답해 줘'
const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
  yield { type: 'session', id: 's1' }
  if (input.prompt.includes(LONG)) for (let i = 0; i < MAX_ITEMS + 50; i++) yield { type: 'text', text: `줄 ${i}` }
  yield { type: 'text', text: 'ok' }
  yield { type: 'result', ok: true }
}

async function setup() {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'screencard-'))
  tmp.push(root)
  const app = buildApp({ configDir: path.join(root, 'config'), agentRunner: runner })
  apps.push(app)
  const made = await app.inject({ method: 'POST', url: '/api/researches/new', payload: { title: '네 색 문제', parent: root, question: '' } })
  expect(made.statusCode, made.body).toBe(200)
  const rid = made.json().id as string
  const repo = ((await app.inject({ method: 'GET', url: '/api/researches' })).json().researches as { id: string; path: string }[]).find((r) => r.id === rid)!.path
  const put = (rel: string, body: string) => { const f = path.join(repo, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body) }
  put('fig/a.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>'); put('code/run.py', 'print(1)\n'); put('out.csv', 'a,b\n1,2\n')
  put('deck.html', '<!doctype html><meta name="hz:slide-selector" content=".s"><section class="s">1</section><section class="s">2</section>')
  const add = async (p: string) => { const r = await app.inject({ method: 'POST', url: `/api/researches/${rid}/outputs`, payload: { path: p } }); expect(r.statusCode, r.body).toBeLessThan(300); return r.json().output as { id: string; folder: string; name: string; slides?: true } }
  const csv = await add('out.csv'), deck = await add('deck.html')
  const opened = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid, text: '안녕' } })
  const id = opened.json().chat.id as string
  const chatOf = async (): Promise<Chat> => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
  await vi.waitFor(async () => expect((await chatOf()).state).toBe('idle'))
  const show = (pages: unknown, title = '세 단계') => app.inject({ method: 'POST', url: `/api/agent-chats/${id}/screen`, payload: { title, pages }, headers: { 'x-rw-agent': 'claude-code' } })
  const answer = (payload: object, headers: Record<string, string>) => app.inject({ method: 'POST', url: `/api/agent-chats/${id}/screen-card`, payload, headers })
  const cards = async (): Promise<ScreenCard[]> => (await chatOf()).items.filter((x: ChatItem): x is ScreenCard => x.kind === 'screen')
  const files = () => fs.readdirSync(path.join(repo, 'workbench'), { recursive: true, encoding: 'utf8' }).filter((f) => !f.includes('STATUS')).sort()
  const say = async (text: string) => {
    const turns = (x: Chat) => (x.trimmed ?? 0) + x.items.length, before = turns(await chatOf())
    const r = await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/messages`, payload: { text } })
    expect(r.statusCode, r.body).toBe(200)
    await vi.waitFor(async () => { const now = await chatOf(); expect(now.state).toBe('idle'); expect(turns(now)).toBeGreaterThan(before + 1) }, { timeout: 10_000 })
  }
  return { csv, deck, chatOf, show, answer, cards, files, say }
}

describe('부품으로 조립한 카드', () => {
  it('있는 작업물 · 그림 · 슬라이드의 한 장을 가리키고, 새 작업물이나 새 판을 만들지 않는다', async () => {
    const s = await setup(), before = s.files()
    expect(s.deck.slides).toBe(true)
    const r = await s.show([
      { title: '표', show: s.csv.id, text: '$n = 1$' }, { show: `${s.deck.folder}${s.deck.name}#2` }, { show: './fig/a.svg', text: '그림', from: ['code/run.py', 'code/run.py'] },
    ])
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json()).toMatchObject({ title: '세 단계', pages: 3 })
    const [card] = await s.cards()
    expect(card!.pages).toEqual([
      { title: '표', show: { path: `${s.csv.folder}${s.csv.name}`, output: s.csv.id }, text: '$n = 1$' },
      { show: { path: `${s.deck.folder}${s.deck.name}`, output: s.deck.id, at: 2 } },
      { show: { path: 'fig/a.svg' }, text: '그림', from: ['code/run.py'] },
    ])
    expect(s.files()).toEqual(before)
    // 카드는 사용자를 기다리게 하지 않는다
    expect((await s.chatOf()).state).toBe('idle')
  })

  it('보일 수 없는 것이 하나라도 있으면 카드를 놓지 않고 장마다 까닭을 돌려준다', async () => {
    const s = await setup()
    const r = await s.show([{ show: 'fig/none.png' }, { show: 'code/run.py' }, { show: `${s.csv.id}#2` }, { title: '빈 장' }, { text: '글', from: ['없는 근거', 'no/file.md'] }, { show: '../../etc/a.png' }])
    expect(r.statusCode).toBe(400)
    const why = r.json().error as string
    for (const x of ['page 1: fig/none.png: no such file', 'page 2: code/run.py: only an output', 'page 3:', 'only HTML slides and PDFs', 'page 4: needs show, text or quiz', 'page 5: these sources do not exist: 없는 근거, no/file.md', 'page 6: ../../etc/a.png: no such file']) expect(why).toContain(x)
    // 모르는 부품
    const unknown = await s.show([{ text: '글', chart: [1, 2] }])
    expect(unknown.statusCode).toBe(400)
    expect(unknown.json().error).toContain('chart')
    expect(await s.cards()).toEqual([])
  })

  it('다른 컴퓨터로 올리는 사본에는 넣지 않아 옛 버전이 모르는 줄을 받지 않는다', async () => {
    const s = await setup()
    expect((await s.show([{ text: '글' }])).statusCode).toBe(200)
    expect(shareItems((await s.chatOf()).items).map((x) => x.kind)).toEqual(['user', 'text'])
  })

  it('문제는 근거와 맞는 번호가 있어야 하고, 까닭에 정답을 적지 않는다', async () => {
    const s = await setup(), from = ['code/run.py']
    const r = await s.show([
      { quiz: { q: '왜?', choices: ['가', '나'], answer: '1' } }, { quiz: { q: '왜?', choices: ['가', '나'], answer: '비밀 답' }, from }, { quiz: { q: '왜?', choices: ['가', '나'], answer: '3' }, from }, { quiz: { q: '왜?', choices: ['가', '가'], answer: '1' }, from },
    ])
    expect(r.statusCode).toBe(400)
    const why = r.json().error as string
    for (const x of ['page 1: a question needs its source', 'page 2: with choices, answer is the number', 'page 3: with choices', 'page 4: two choices are the same']) expect(why).toContain(x)
    expect(why).not.toContain('비밀 답')
    expect(await s.cards()).toEqual([])
  })

  it('사용자의 답은 카드에 남고, 고르기는 앱이 짧은 답은 사용자가 맞음 · 틀림을 정하며, 에이전트를 깨우지 않는다', async () => {
    const s = await setup(), from = ['code/run.py']
    expect((await s.show([{ quiz: { q: '고르기', choices: ['가', '나'], answer: '2', why: '까닭' }, from }, { quiz: { q: '짧은 답', answer: '모범' }, from }, { text: '글' }])).statusCode).toBe(200)
    const card = (await s.cards())[0]!.id
    const answer = async (b: object, headers = {}) => (await s.answer({ card, ...b }, headers)).statusCode
    expect(await answer({ page: 0, mine: '1' }, { 'x-rw-agent': 'claude-code' })).toBe(403)
    expect(await answer({ page: 0, mine: '3' })).toBe(400)
    expect(await answer({ page: 1, ok: true })).toBe(409)
    expect(await answer({ page: 2, mine: '1' })).toBe(404)
    expect(await answer({ page: 0, mine: '1' })).toBe(200)
    expect(await answer({ page: 0, mine: '2' })).toBe(409)
    expect(await answer({ page: 0, ok: true })).toBe(409)
    expect(await answer({ page: 1, mine: '내 글' })).toBe(200)
    expect((await s.cards())[0]!.pages.map((p) => p.quiz && [p.quiz.mine, p.quiz.ok])).toEqual([['1', false], ['내 글', undefined], undefined])
    expect(await answer({ page: 1, ok: true })).toBe(200)
    expect((await s.cards())[0]!.pages[1]!.quiz!.ok).toBe(true)
    const chat = await s.chatOf()
    expect(chat.state).toBe('idle')
    expect(chat.items.filter((x) => x.kind === 'user')).toHaveLength(1)
  })

  it('대화가 길어 앞줄이 잘려도 답하지 않은 문제와 맞음 · 틀림을 정하지 않은 짧은 답은 남아 답할 수 있다', async () => {
    const s = await setup(), from = ['code/run.py']
    const open = async (title: string, page: object) => { expect((await s.show([page], title)).statusCode).toBe(200); return (await s.cards()).find((c) => c.title === title)!.id }
    const answer = async (card: string, b: object) => (await s.answer({ card, page: 0, ...b }, {})).statusCode
    const choice = { quiz: { q: '고르기', choices: ['가', '나'], answer: '2' }, from }, short = { quiz: { q: '짧은 답', answer: '모범' }, from }
    await open('글', { text: '글' })
    const fresh = await open('새 문제', choice), unmarked = await open('짧은 답', short), done = await open('끝난 문제', choice)
    expect(await answer(unmarked, { mine: '내 글' })).toBe(200)
    expect(await answer(done, { mine: '2' })).toBe(200)
    await s.say(LONG)
    expect((await s.cards()).map((c) => c.title)).toEqual(['새 문제', '짧은 답'])
    expect(await answer(fresh, { mine: '2' })).toBe(200)
    expect(await answer(unmarked, { ok: true })).toBe(200)
    // 다 끝난 문제는 다른 줄처럼 잘린다
    await s.say(LONG)
    expect(await s.cards()).toEqual([])
  })

  it('프로젝트 대화의 안내가 문제를 카드로 내게 하고, 다른 대화가 물은 대화에는 넣지 않는다 (C5)', () => {
    const brief = (asked?: 'review') => briefFor({ rid: 'p', title: '', scope: { kind: 'project' }, write: 'notes', others: [], ...(asked && { asked }) })
    expect(brief()).toContain('Put quiz questions (문제 내 줘) in a screen_show card')
    expect(brief('review')).not.toContain('screen_show')
  })
})

describe('공부 주제의 문제를 풀러 가는 카드 (명세 181 PR 4)', () => {
  it('대화의 에이전트가 문제를 더하면 카드를 놓고, 같은 묶음이면 앞의 카드를 대신한다. 정답은 카드에 없다', async () => {
    const s = await setup(), lib = path.join(tmp.at(-1)!, 'library')
    fs.mkdirSync(path.join(lib, 'study'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'study', 'graphs.yaml'), 'title: Graphs\nchapters: []\n')
    apps.at(-1)!.registry.setLibrary(lib)
    const id = (await s.chatOf()).id
    const add = (chat: string, headers: Record<string, string> = { 'x-rw-agent': 'claude-code' }) => apps.at(-1)!.inject({ method: 'POST', url: '/api/library/study/graphs/problems', payload: { set: { title: 'Check' }, problems: [{ q: 'How many?', choices: ['three', 'four'], answer: '2' }], chat }, headers })
    const first = await add(id)
    expect(first.statusCode, first.body).toBe(200)
    expect(first.json().door).toBe(true)
    expect((await add(id)).json().door).toBe(true)
    const cards = await s.cards()
    expect(cards.map((c) => [c.title, c.pages])).toEqual([['Check', [{ solve: { topic: 'graphs', name: 'Graphs', set: 's1', n: 2 } }]]])
    // 대화가 없거나 사용자가 더하면 카드만 없고 문제는 더한다
    for (const r of [await add('none'), await add(id, {})]) { expect(r.statusCode).toBe(200); expect(r.json().door).toBeUndefined() }
    expect(await s.cards()).toHaveLength(1)
  })
})
