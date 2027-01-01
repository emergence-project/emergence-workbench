// 에이전트가 지식에 넣을 노트를 마련하고, 사용자가 읽고 넣는다 (명세 175 PR 4, C10 · C4). 자료는 모두 지어낸 것
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import type { ConceptList } from '@rw/core/contract/concepts'
import type { DocMovePlaces, DocMovePlan } from '@rw/core/contract/docs'
import type { StudyBook } from '@rw/core/contract/study'
import type { StudyCard, StudyKeep,StudyNoteAsked } from '@rw/core/contract/studyCard'
import type { AgentRunner, RunInput } from './agentChats.js'
import { buildApp } from './app.js'

const tmp: string[] = [], apps: ReturnType<typeof buildApp>[] = [], seen: RunInput[] = []
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close()
  for (const d of tmp.splice(0)) fs.rmSync(d, { recursive: true, force: true })
  seen.length = 0
})
const runner: AgentRunner = async function* (input) {
  seen.push(input)
  yield { type: 'session', id: 's1' }
  yield { type: 'text', text: 'ok' }
  yield { type: 'result', ok: true }
}
const ROOT = '/api/researches/_library/docs', AGENT = { 'x-rw-agent': 'claude-code' }, WEEK = '## Learned\n\nEuler and its proof.\n'

async function setup() {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'studykeep-')), lib = path.join(root, 'lib')
  tmp.push(root)
  const put = (f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(lib, f)), { recursive: true }); fs.writeFileSync(path.join(lib, f), text) }
  put('study/graph.yaml', 'title: Graph course\nchapters:\n  - {title: Planar graphs, state: 끝, concepts: [concepts/Week 2]}\n  - {title: Colouring}\n')
  put('study/other.yaml', 'title: Other\nchapters:\n  - {title: One, concepts: [Trees]}\n')
  put('concepts/Week 2.md', `---\ntitle: Week 2\nstudy_note: graph\n---\n${WEEK}`)
  put('concepts/Trees.md', '---\ntitle: Trees\nstudy_note: other\n---\nNo cycles.\n')
  put('concepts/Planar graph.md', '---\ntitle: Planar graph\n---\nNo edges cross.\n')
  const app = buildApp({ configDir: path.join(root, 'config'), agentRunner: runner })
  apps.push(app)
  app.registry.setLibrary(lib)
  const call = async <T>(method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object, status = 200, headers?: Record<string, string>): Promise<T> => {
    const r = await app.inject({ method, url, ...(payload && { payload }), ...(headers && { headers }) })
    expect(r.statusCode, r.body).toBe(status)
    return r.json<T>()
  }
  const chatOf = async (id: string) => (await call<{ chat: Chat }>('GET', `/api/agent-chats/${id}`)).chat
  const idle = (id: string) => vi.waitFor(async () => expect((await chatOf(id)).state).toBe('idle'))
  const open = async (rid = '_library') => { const { chat } = await call<{ chat: Chat }>('POST', '/api/agent-chats', { rid, text: 'Put Euler in Knowledge' }); await idle(chat.id); return chat.id }
  const ready = <T = StudyNoteAsked>(chat: string, b: object, status = 200) => call<T>('POST', `/api/agent-chats/${chat}/study-note`, { topic: 'graph', why: 'From Week 2', ...b }, status, AGENT)
  const keeps = async () => (await call<{ keeps: StudyKeep[] }>('GET', '/api/library/study-talks')).keeps
  const cards = async (id: string) => (await chatOf(id)).items.filter((x: ChatItem): x is StudyCard => x.kind === 'study')
  const known = async () => (await call<ConceptList>('GET', '/api/concepts/list?showEmpty=1')).items.map((x) => x.id).sort()
  const files = () => Object.fromEntries(fs.readdirSync(lib, { recursive: true, encoding: 'utf8' }).filter((f) => /^(concepts|study)\//.test(f) && /\.(md|yaml)$/.test(f)).sort().map((f) => [f, fs.readFileSync(path.join(lib, f), 'utf8')]))
  const fill = (id: string, text: string) => fs.appendFileSync(path.join(lib, `${id.includes('/') ? id : `concepts/${id}`}.md`), text)
  const move = async (doc: string, to: object, { status = 200, headers, body }: { status?: number; headers?: Record<string, string>; body?: string } = {}) => {
    const at = await call<DocMovePlaces>('GET', `${ROOT}/move?doc=${encodeURIComponent(doc)}`), p = await call<DocMovePlan>('POST', `${ROOT}/move/preview`, { doc, to })
    return call<object>('POST', `${ROOT}/move`, { doc, to, plan: p.plan, body: body ?? at.polishing!.body }, status, headers)
  }
  const say = async (chat: string) => { await call('POST', `/api/agent-chats/${chat}/messages`, { text: 'next' }); await idle(chat); return seen.at(-1)!.prompt }
  return { lib, call, open, ready, keeps, cards, known, files, fill, move, say, put }
}
const KNOW = { rid: '_library', group: null }

it('새 개념은 장의 공부 노트로 마련되고, 사용자가 넣은 것만 지식에 보인다 (C10)', async () => {
  const s = await setup(), chat = await s.open(), before = await s.known()
  const a = await s.ready(chat, { title: "Euler's formula", chapter: 1 })
  expect(a).toMatchObject({ title: "Euler's formula", made: 'new' })
  const b = await s.ready(chat, { title: 'Dual graph', chapter: 1 })
  s.fill(a.id, 'V - E + F = 2\n')
  // 마련한 것만으로는 지식이 그대로다. 정리한 노트도 그대로다
  expect(await s.known()).toEqual(before)
  expect(s.files()['concepts/Week 2.md']).toContain(WEEK)
  expect((await s.keeps()).map((x) => [x.chat, x.card.book, x.card.title])).toEqual([[chat, 'graph', "Euler's formula"], [chat, 'graph', 'Dual graph']])
  expect((await s.call<{ chats: { id: string; waiting?: object }[] }>('GET', '/api/agent-chats')).chats.find((c) => c.id === chat)?.waiting).toMatchObject({ kind: 'question' })
  await s.move(a.id, KNOW)
  expect(await s.known()).toEqual([...before, a.id].sort())
  expect((await s.keeps()).map((x) => x.card.note?.id)).toEqual([b.id])
  expect((await s.cards(chat)).map((x) => x.answer)).toEqual(['moved', undefined])
  expect((await s.call<StudyBook>('GET', '/api/library/study/graph')).chapters[0]!.concepts.map((x) => [x.id, x.done])).toEqual([['concepts/Week 2', false], [a.id, true], [b.id, false]])
  // 에이전트는 다음 말과 함께 한 번 안다
  expect(await s.say(chat)).toContain('put it in Knowledge')
  expect(await s.say(chat)).not.toContain('put it in Knowledge')
})

it('「넣지 않기」는 아무 파일도 바꾸지 않는다. 답은 사용자만 한다 (C10)', async () => {
  const s = await setup(), chat = await s.open(), a = await s.ready(chat, { title: 'Dual graph', chapter: 1 })
  s.fill(a.id, 'Swap faces and vertices.\n')
  const before = s.files(), known = await s.known(), answer = (x: string, status: number, headers?: Record<string, string>) => s.call('POST', `/api/agent-chats/${chat}/study-card`, { card: a.card, answer: x }, status, headers)
  await answer('drop', 403, AGENT)
  await answer('apply', 400)
  await answer('drop', 200)
  await answer('drop', 409)
  expect(s.files()).toEqual(before)
  expect(await s.known()).toEqual(known)
  expect(await s.keeps()).toEqual([])
  expect(await s.say(chat)).toContain('chose not to put it in Knowledge')
})

it('마련한 노트도 에이전트는 옮기지 못하고, 창을 연 뒤 본문이 바뀌었으면 옮기지 않는다 (C4)', async () => {
  const s = await setup(), chat = await s.open(), a = await s.ready(chat, { title: 'Dual graph', chapter: 1 })
  s.fill(a.id, 'One.\n')
  const before = s.files(), seenBody = (await s.call<DocMovePlaces>('GET', `${ROOT}/move?doc=${encodeURIComponent(a.id)}`)).polishing!.body
  await s.move(a.id, KNOW, { status: 403, headers: AGENT })
  expect(s.files()).toEqual(before)
  s.fill(a.id, 'The agent wrote this meanwhile.\n')
  await s.move(a.id, KNOW, { status: 409, body: seenBody })
  expect(await s.known()).not.toContain(a.id)
  expect(await s.keeps()).toHaveLength(1)
})

it('지식에 이미 있는 개념은 사본으로 마련한다. 반영하기 전까지 개념노트는 그대로고, 사본을 지우면 줄이 닫힌다', async () => {
  const s = await setup(), chat = await s.open(), ID = 'concepts/Planar graph', was = s.files()[`${ID}.md`]
  const a = await s.ready(chat, { title: 'planar graph', chapter: 1 })
  expect(a).toMatchObject({ title: 'Planar graph', made: 'copy' })
  s.fill(a.id, 'Subgraphs are planar.\n')
  expect(s.files()[`${ID}.md`]).toBe(was)
  // 다시 부르면 같은 줄이다
  expect(await s.ready(chat, { title: 'Planar graph' })).toMatchObject({ id: a.id, card: a.card })
  await s.move(a.id, { ...KNOW, onto: ID })
  expect(s.files()[`${ID}.md`]).toContain('Subgraphs are planar.')
  expect(await s.keeps()).toEqual([])
  expect((await s.cards(chat)).at(-1)).toMatchObject({ answer: 'moved' })

  const again = await s.ready(chat, { title: 'Planar graph' })
  fs.rmSync(path.join(s.lib, `${again.id}.md`))
  expect(await s.keeps()).toEqual([])
  expect((await s.cards(chat)).at(-1)).toMatchObject({ answer: 'withdrawn' })
})

it('있는 공부 노트는 그것을 쓰고, 다른 대화가 다시 마련하면 줄이 그 대화로 간다. 주제의 안과는 따로다', async () => {
  const s = await setup(), one = await s.open(), two = await s.open()
  expect(await s.ready(one, { title: 'Week 2' })).toMatchObject({ id: 'concepts/Week 2', made: 'note' })
  await s.ready(two, { title: 'Week 2' })
  expect((await s.keeps()).map((x) => x.chat)).toEqual([two])
  expect((await s.cards(one))[0]).toMatchObject({ answer: 'withdrawn' })
  const draft = (title: string) => s.call('POST', `/api/agent-chats/${two}/study`, { draft: { title, chapters: [{ title: 'A' }] }, why: 'x', fresh: true }, 200, AGENT)
  await draft('New')
  await draft('New again')
  expect(await s.keeps()).toHaveLength(1)
  const { talks } = await s.call<{ talks: { card?: StudyCard }[] }>('GET', '/api/library/study-talks')
  expect(talks).toMatchObject([{ card: { title: 'New again' } }])
})

it('「확인함」이 있을 때만 넣은 것으로 본다. 주제를 지워 공부 노트가 아니게 된 노트는 그냥 닫힌다', async () => {
  const s = await setup(), chat = await s.open(), answers = async () => (await s.cards(chat)).map((x) => x.answer)
  const a = await s.ready(chat, { title: 'Dual graph', chapter: 1 })
  await s.ready(chat, { title: 'Face', chapter: 1 })
  s.fill(a.id, 'Swap faces and vertices.\n')
  await s.move(a.id, KNOW)
  // 넣은 뒤 다른 곳에서 글을 고쳐도 넣은 것이다
  s.fill(a.id, 'Edited later.\n')
  expect(await s.keeps()).toHaveLength(1)
  expect(await answers()).toEqual(['moved', undefined])
  fs.rmSync(path.join(s.lib, 'study/graph.yaml'))
  expect(await s.keeps()).toEqual([])
  expect(await answers()).toEqual(['moved', 'withdrawn'])
})

it('읽지 못한 노트의 줄은 기다리는 그대로 두고, 나머지 줄은 보인다. 다시 읽히면 이어진다', async () => {
  const s = await setup(), chat = await s.open(), file = (id: string) => path.join(s.lib, `${id}.md`)
  const a = await s.ready(chat, { title: 'Dual graph', chapter: 1 }), b = await s.ready(chat, { title: 'Planar graph', chapter: 1 })
  await s.ready(chat, { title: 'Face', chapter: 1 })
  const was = fs.readFileSync(file(a.id), 'utf8'), all = ['Dual graph', 'Planar graph', 'Face'], titles = async () => (await s.keeps()).map((x) => x.card.title)
  for (const broken of ['---\ntitle: [a\nstudy_note: graph\n---\nx\n', '---\n- a\n---\nx\n', '---\ntitle: Dual graph\nstudy_note: graph\nx\n', '']) {
    fs.writeFileSync(file(a.id), broken)
    expect(await titles(), broken).toEqual(all)
  }
  // 파일을 읽는 것이 실패한다 (그 자리에 폴더)
  fs.rmSync(file(a.id))
  fs.mkdirSync(file(a.id))
  expect(await titles()).toEqual(all)
  fs.rmdirSync(file(a.id))
  // 사본이 없어지고 원래 개념노트를 읽지 못한다
  const copy = fs.readFileSync(file(b.id), 'utf8')
  fs.rmSync(file(b.id))
  fs.writeFileSync(file('concepts/Planar graph'), '---\ntitle: [a\n---\nx\n')
  fs.writeFileSync(file(a.id), was)
  expect(await titles()).toEqual(all)
  fs.writeFileSync(file(b.id), copy)
  // 라이브러리 폴더가 잠시 없다
  fs.renameSync(s.lib, `${s.lib}-away`)
  expect(await titles()).toEqual(all)
  fs.renameSync(`${s.lib}-away`, s.lib)
  s.fill(a.id, 'Swap faces and vertices.\n')
  await s.move(a.id, KNOW)
  expect(await titles()).toEqual(['Planar graph', 'Face'])
  expect((await s.cards(chat)).map((x) => x.answer)).toEqual(['moved', undefined, undefined])
})

it('넣은 것을 되돌리면 줄이 다시 기다린다. 다시 넣으면 닫히고 에이전트가 다시 안다', async () => {
  const s = await setup(), ID = 'concepts/Planar graph'
  for (const [title, to] of [['Dual graph', KNOW], ['Planar graph', { ...KNOW, onto: ID }]] as const) {
    const chat = await s.open(), a = await s.ready(chat, { title, chapter: 1 }), titles = async () => (await s.keeps()).map((x) => x.card.title)
    s.fill(a.id, 'More.\n')
    const { undo } = (await s.move(a.id, to)) as { undo: string }
    expect(await titles()).toEqual([])
    expect(await s.say(chat)).toContain('put it in Knowledge')
    await s.call('POST', '/api/docs/undo', { undo })
    expect(await titles(), title).toEqual([title])
    expect(await s.cards(chat)).toMatchObject([{ id: a.card, note: { id: a.id } }])
    expect((await s.cards(chat))[0]!.answer).toBeUndefined()
    expect(await s.say(chat)).not.toContain('Knowledge')
    await s.move(a.id, to)
    expect(await titles()).toEqual([])
    expect(await s.say(chat)).toContain('put it in Knowledge')
  }
})

it('반영한 뒤 사용자가 새로 만든 사본이나, 되돌린 뒤 넣지 않기로 한 노트는 옛 줄을 열지 않는다', async () => {
  const s = await setup(), chat = await s.open(), ID = 'concepts/Planar graph'
  const a = await s.ready(chat, { title: 'Planar graph', chapter: 1 })
  s.fill(a.id, 'More.\n')
  await s.move(a.id, { ...KNOW, onto: ID })
  expect(await s.keeps()).toEqual([])
  // 같은 이름의 새 사본이 그 자리에 생겼다
  const base = crypto.createHash('sha256').update('another base').digest('hex')
  s.put(`${a.id}.md`, `---\ntitle: Planar graph\nstudy_note: graph\nstudy_of: {id: ${ID}, hash: ${base}}\n---\nMine.\n`)
  expect(await s.keeps()).toEqual([])

  const b = await s.ready(chat, { title: 'Dual graph', chapter: 1 })
  s.fill(b.id, 'More.\n')
  const { undo } = (await s.move(b.id, KNOW)) as { undo: string }
  await s.keeps()
  await s.call('POST', '/api/docs/undo', { undo })
  expect(await s.keeps()).toHaveLength(1)
  await s.call('POST', `/api/agent-chats/${chat}/study-card`, { card: b.card, answer: 'drop' })
  expect(await s.keeps()).toEqual([])
  expect((await s.cards(chat)).map((x) => x.answer)).toEqual(['moved', 'dropped'])
})

it('마련할 수 없으면 까닭을 알리고 아무것도 쓰지 않는다', async () => {
  const s = await setup(), chat = await s.open(), before = s.files()
  s.put('concepts/Planar graph.md', '---\ntitle: Planar graph\nlocked: true\n---\nNo edges cross.\n')
  const locked = s.files()
  for (const [b, status] of [[{ title: 'Dual graph' }, 400], [{ title: 'Dual graph', chapter: 9 }, 404], [{ title: 'Trees', chapter: 1 }, 409], [{ title: 'Planar graph', chapter: 1 }, 423], [{ topic: 'none', title: 'X', chapter: 1 }, 404]] as const) await s.ready(chat, b, status)
  expect(s.files()).toEqual(locked)
  expect(Object.keys(locked)).toEqual(Object.keys(before))
  expect(await s.keeps()).toEqual([])
})
