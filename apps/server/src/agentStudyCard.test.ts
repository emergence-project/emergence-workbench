// 공부 주제를 에이전트와 정하고 조율하기 (명세 181 PR 2): 안은 대화에만 있고(C8), 적용해도 있던 장의 진도 · 노트 · 모르는 칸은 그대로다(C10). 자료는 모두 지어낸 것
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import type { StudyCard, StudyTalk } from '@rw/core/contract/studyCard'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { buildApp } from './app.js'

const tmp: string[] = [], apps: ReturnType<typeof buildApp>[] = [], seen: RunInput[] = []
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close()
  for (const d of tmp.splice(0)) fs.rmSync(d, { recursive: true, force: true })
  seen.length = 0
})
const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
  seen.push(input)
  yield { type: 'session', id: 's1' }
  yield { type: 'text', text: 'ok' }
  yield { type: 'result', ok: true }
}
const FRUIT = `title: Fruit course
colour: red
about: {goal: [이름을 안다], mood: [calm]}
refs: [{key: apple2020, use: 주교재}]
chapters:
  - {title: Introduction, state: 끝, days: ['2026-12-01'], concepts: [{id: apple, done: true}], pages: 12}
  - {title: Common fruit, group: Part A, goals: [셋을 안다], do: [{text: 사 오기, done: true}]}
  - Rare fruit
`
const DRAFT = { summary: '과일을 고르는 법', due: { date: '2027-05-16', name: '시험일' }, about: { goal: ['고른다'], agent: ['사진으로 묻는다'] }, refs: [{ key: 'apple2020', use: '주교재' }, { text: '출제 기준', url: 'https://example.org/x' }], chapters: [{ title: '1장', group: '1과목', goals: ['구분한다'] }, { title: '2장', group: '1과목' }] }

async function setup() {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'studycard-')), lib = path.join(root, 'lib')
  tmp.push(root)
  fs.mkdirSync(path.join(lib, 'study'), { recursive: true })
  fs.mkdirSync(path.join(lib, 'concepts'))
  fs.writeFileSync(path.join(lib, 'references.bib'), '@book{apple2020, title={Apples}, author={Kim, A}, year={2020}}\n')
  fs.writeFileSync(path.join(lib, 'concepts/apple.md'), '---\ntitle: 사과\n---\n# 사과\n\n과일.\n')
  fs.writeFileSync(path.join(lib, 'study/fruit.yaml'), FRUIT)
  const app = buildApp({ configDir: path.join(root, 'config'), agentRunner: runner })
  apps.push(app)
  app.registry.setLibrary(lib)
  const call = (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object, agent = false) => app.inject({ method, url, ...(payload && { payload }), ...(agent && { headers: { 'x-rw-agent': 'claude-code' } }) })
  const chatOf = async (id: string): Promise<Chat> => (await call('GET', `/api/agent-chats/${id}`)).json().chat
  const idle = (id: string) => vi.waitFor(async () => expect((await chatOf(id)).state).toBe('idle'))
  const talks = async (): Promise<StudyTalk[]> => (await call('GET', '/api/library/study-talks')).json().talks
  const start = async (body: object): Promise<StudyTalk> => { const r = await call('POST', '/api/library/study-talks', body); expect(r.statusCode, r.body).toBe(200); return r.json() }
  const ask = (chat: string, draft: object, more: object = {}) => call('POST', `/api/agent-chats/${chat}/study`, { draft, why: '이렇게 나눕니다', ...more }, true)
  const answer = (chat: string, card: string, a: 'apply' | 'drop', agent = false) => call('POST', `/api/agent-chats/${chat}/study-card`, { card, answer: a }, agent)
  const cards = async (id: string) => (await chatOf(id)).items.filter((x: ChatItem): x is StudyCard => x.kind === 'study')
  const files = () => fs.readdirSync(path.join(lib, 'study')).sort()
  const yaml = (id: string) => YAML.parse(fs.readFileSync(path.join(lib, `study/${id}.yaml`), 'utf8'))
  const say = async (chat: string, text: string) => { const r = await call('POST', `/api/agent-chats/${chat}/messages`, { text }); expect(r.statusCode, r.body).toBe(200); await idle(chat); return seen.at(-1)!.prompt }
  return { root, lib, app, call, chatOf, idle, talks, start, ask, answer, cards, files, yaml, say }
}

describe('새 주제를 에이전트와 정하기', () => {
  it('인터뷰를 시작하고, 초안은 「이대로 만들기」를 누르기 전에는 파일로 남지 않는다 (C8)', async () => {
    const s = await setup(), talk = await s.start({ title: '채소 고르기' })
    await s.idle(talk.chat)
    expect(seen[0]!.prompt).toContain('AskUserQuestion')
    expect(seen[0]!.prompt).toContain('"채소 고르기"')
    expect(seen[0]!.prompt).toContain('Every question may be skipped')
    // 같은 이름으로 다시 누르면 하던 대화를 잇는다
    expect((await s.start({ title: '채소 고르기' })).chat).toBe(talk.chat)
    const r = await s.ask(talk.chat, DRAFT)
    expect(r.json(), r.body).toMatchObject({ title: '채소 고르기', made: false, replaced: false })
    expect(s.files()).toEqual(['fruit.yaml'])
    expect(await s.talks()).toMatchObject([{ chat: talk.chat, title: '채소 고르기', busy: false, asks: false, card: { draft: DRAFT } }])
    expect((await s.call('GET', '/api/agent-chats')).json().chats.find((c: { id: string }) => c.id === talk.chat)).toMatchObject({ waiting: { kind: 'question', text: '이대로 만들까요? · 공부 › 채소 고르기 · 이렇게 나눕니다' } })

    // 고쳐 달라고 하면 새 안이 옛 안을 대신한다
    expect((await s.ask(talk.chat, { ...DRAFT, title: '채소' })).json()).toMatchObject({ title: '채소', replaced: true })
    const [old, now] = await s.cards(talk.chat)
    expect((await s.answer(talk.chat, old!.id, 'apply')).statusCode).toBe(409)
    expect((await s.answer(talk.chat, now!.id, 'apply', true)).statusCode).toBe(403)
    expect(s.files()).toEqual(['fruit.yaml'])

    expect((await s.answer(talk.chat, now!.id, 'apply')).statusCode).toBe(200)
    const made = (await s.cards(talk.chat))[1]!
    expect(made).toMatchObject({ answer: 'created', made: 'topic' })
    expect(s.yaml('topic')).toEqual({ title: '채소', kind: '책', summary: DRAFT.summary, due: DRAFT.due, about: DRAFT.about, refs: DRAFT.refs, chapters: DRAFT.chapters })
    expect((await s.answer(talk.chat, now!.id, 'apply')).statusCode).toBe(409)
    expect(await s.talks()).toEqual([])
    // 만든 것은 다음 말 앞에 한 번만 알린다
    expect(await s.say(talk.chat, '고마워')).toContain('the user made the topic (id topic)')
    expect(await s.say(talk.chat, '또')).not.toContain('the user made the topic')
  })

  it('개념노트에서 시작하면 그 노트를 먼저 읽게 한다. 없는 노트면 시작하지 않는다', async () => {
    const s = await setup()
    expect((await s.call('POST', '/api/library/study-talks', { title: '사과', concept: 'none' })).statusCode).toBe(404)
    await s.idle((await s.start({ title: '사과', concept: 'apple' })).chat)
    expect(seen[0]!.prompt).toContain('[[사과]]')
  })

  it('프로젝트 대화에서 낸 안은 시작한 프로젝트를 적는다', async () => {
    const s = await setup()
    const rid = (await s.call('POST', '/api/researches/new', { title: '네 색 문제', parent: s.root, question: '' })).json().id as string
    const chat = (await s.call('POST', '/api/agent-chats', { rid, text: '안녕' })).json().chat.id as string
    await s.idle(chat)
    expect((await s.ask(chat, DRAFT)).statusCode).toBe(400) // 이름이 없다
    expect((await s.ask(chat, { ...DRAFT, title: 'Transformer' })).statusCode).toBe(200)
    expect(await s.talks()).toMatchObject([{ chat, rid, title: 'Transformer', card: { from: rid } }])
    await s.answer(chat, (await s.cards(chat))[0]!.id, 'apply')
    expect(s.yaml('transformer')).toMatchObject({ from: rid })
  })

  it('적용할 수 없는 안은 까닭을 모두 돌려주고 보이지 않는다', async () => {
    const s = await setup(), { chat } = await s.start({ title: '채소' })
    await s.idle(chat)
    const r = await s.ask(chat, { refs: [{ key: 'none1999' }, { text: 'x', url: 'javascript:alert(1)' }], chapters: [{ was: 1 }, {}] })
    expect(r.statusCode).toBe(400)
    for (const x of ['none1999', 'http://', 'chapter 1', 'chapter 2 needs a title']) expect(r.json().error).toContain(x)
    expect((await s.ask(chat, { summary: '장 없음' })).statusCode).toBe(400)
    expect(await s.cards(chat)).toEqual([])
  })

  it('「버리기」와 「그만두기」는 아무것도 쓰지 않는다. 시작과 그만두기도 사용자만 누른다', async () => {
    const s = await setup(), { chat } = await s.start({ title: '채소' })
    await s.idle(chat)
    await s.ask(chat, DRAFT)
    await s.answer(chat, (await s.cards(chat))[0]!.id, 'drop')
    expect(await s.talks()).toEqual([])
    expect(await s.say(chat, '왜?')).toContain('the user discarded it')
    const two = await s.start({ title: '채소' })
    await s.idle(two.chat)
    await s.ask(two.chat, DRAFT)
    expect((await s.call('POST', '/api/library/study-talks', { title: 'x' }, true)).statusCode).toBe(403)
    expect((await s.call('DELETE', `/api/library/study-talks/${two.chat}`, undefined, true)).statusCode).toBe(403)
    expect((await s.call('DELETE', `/api/library/study-talks/${two.chat}`)).json()).toEqual({ talks: [], keeps: [] })
    expect((await s.cards(two.chat)).map((c) => c.answer)).toEqual(['withdrawn'])
    expect(s.files()).toEqual(['fruit.yaml'])
  })
})

describe('있는 주제의 목차 조율', () => {
  it('대화를 열기만 하고, 첫말에 무엇을 하는지 한 번 붙인다. 말하지 않고 그만두면 대화도 남지 않는다', async () => {
    const s = await setup(), { chat } = await s.start({ book: 'fruit' })
    expect(seen).toEqual([])
    expect((await s.start({ book: 'fruit' })).chat).toBe(chat)
    expect(await s.say(chat, '드문 과일을 둘로 나눠 줘')).toMatch(/study_chapter \(plan: fruit\)[^]*드문 과일을 둘로 나눠 줘/)
    expect(await s.say(chat, '또')).not.toContain('study_chapter (plan')
    await s.call('DELETE', `/api/library/study-talks/${chat}`)
    expect((await s.chatOf(chat)).items.length).toBeGreaterThan(0)
    const empty = await s.start({ book: 'fruit' })
    await s.call('DELETE', `/api/library/study-talks/${empty.chat}`)
    expect((await s.call('GET', `/api/agent-chats/${empty.chat}`)).statusCode).toBe(404)
  })

  it('적용해도 있던 장의 상태 · 공부한 날 · 노트 · 체크와 모르는 칸이 그대로다 (C10)', async () => {
    const s = await setup(), { chat } = await s.start({ book: 'fruit' }), was = s.yaml('fruit')
    const r = await s.ask(chat, { about: { scope: ['온대 과일'] }, refs: [{ key: 'apple2020' }, { text: '도감' }], chapters: [{ was: 2, group: '' }, { title: '새 장', group: 'Part B', goals: ['해 본다'] }, { was: 1, title: '들어가기' }, { was: 3 }] })
    expect(r.json(), r.body).toMatchObject({ title: 'Fruit course', made: true })
    expect(s.yaml('fruit')).toEqual(was)
    await s.answer(chat, (await s.cards(chat))[0]!.id, 'apply')
    const now = s.yaml('fruit')
    expect(now.chapters).toEqual([
      { title: 'Common fruit', goals: ['셋을 안다'], do: [{ text: '사 오기', done: true }] },
      { title: '새 장', group: 'Part B', goals: ['해 본다'] },
      { ...was.chapters[0], title: '들어가기' },
      { title: 'Rare fruit' },
    ])
    expect(now).toMatchObject({ colour: 'red', about: { goal: ['이름을 안다'], scope: ['온대 과일'], mood: ['calm'] }, refs: [{ key: 'apple2020', use: '주교재' }, { text: '도감' }] })
  })

  it('달라지는 것이 없거나 없는 장 · 두 번 쓴 장을 가리키면 거절한다', async () => {
    const s = await setup(), { chat } = await s.start({ book: 'fruit' })
    for (const chapters of [[{ was: 1 }, { was: 2 }, { was: 3 }], [{ was: 4 }], [{ was: 1 }, { was: 1 }]]) expect((await s.ask(chat, { chapters })).statusCode, JSON.stringify(chapters)).toBe(400)
    expect((await s.ask(chat, { summary: 'x' }, { topic: 'none' })).statusCode).toBe(404)
  })

  it('안을 낸 뒤 목차가 바뀌면 적용하지 않고 안을 남긴다. 진도만 바뀌었으면 적용한다', async () => {
    const s = await setup(), { chat } = await s.start({ book: 'fruit' }), file = path.join(s.lib, 'study/fruit.yaml')
    await s.ask(chat, { chapters: [{ was: 1 }, { was: 2 }, { was: 3 }, { title: '끝' }] })
    const [card] = await s.cards(chat)
    fs.writeFileSync(file, FRUIT.replace('Rare fruit', 'Very rare fruit'))
    expect((await s.answer(chat, card!.id, 'apply')).statusCode).toBe(409)
    expect((await s.cards(chat))[0]!.answer).toBeUndefined()
    fs.writeFileSync(file, FRUIT.replace('title: Common fruit,', "title: Common fruit, state: 읽는 중, days: ['2026-12-30'],"))
    expect((await s.answer(chat, card!.id, 'apply')).statusCode).toBe(200)
    expect(s.yaml('fruit').chapters[1]).toMatchObject({ state: '읽는 중', days: ['2026-12-30'] })
  })

  it('안을 낸 뒤 사용자가 고친 이름 · 설명은 덮지 않는다. 안이 다루지 않는 칸이면 적용한다', async () => {
    const s = await setup(), { chat } = await s.start({ book: 'fruit' }), file = path.join(s.lib, 'study/fruit.yaml')
    await s.ask(chat, { about: { goal: ['고른다'] } })
    const [card] = await s.cards(chat)
    fs.writeFileSync(file, FRUIT.replace('이름을 안다', '내가 고친 목표'))
    expect((await s.answer(chat, card!.id, 'apply')).statusCode).toBe(409)
    expect(s.yaml('fruit').about.goal).toEqual(['내가 고친 목표'])
    fs.writeFileSync(file, FRUIT.replace('title: Fruit course', 'title: 내 과일'))
    expect((await s.answer(chat, card!.id, 'apply')).statusCode).toBe(200)
    expect(s.yaml('fruit')).toMatchObject({ title: '내 과일', about: { goal: ['고른다'] } })
  })

  it('조율하던 대화에서 새 주제를 부탁하면 있던 주제를 바꾸지 않는다. 어느 쪽인지 모르면 되묻는다', async () => {
    const s = await setup(), { chat } = await s.start({ book: 'fruit' }), was = s.yaml('fruit')
    const draft = { title: '채소', chapters: [{ title: '뿌리' }, { title: '잎' }] }
    const unsure = await s.ask(chat, draft)
    expect(unsure.statusCode).toBe(400)
    expect(unsure.body).toContain('new_topic')
    expect((await s.ask(chat, draft, { fresh: true, topic: 'fruit' })).statusCode).toBe(400)
    expect((await s.ask(chat, draft, { fresh: true })).json()).toMatchObject({ title: '채소', made: false })
    await s.answer(chat, (await s.cards(chat))[0]!.id, 'apply')
    expect(s.yaml('fruit')).toEqual(was)
    expect(s.files()).toHaveLength(2)
  })
})
