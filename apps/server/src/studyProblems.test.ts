import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { addDays, localDate } from '@rw/core'
import type { StudyDueItem, StudyProblem } from '@rw/core/contract/studyProblems'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createMcpServer } from './mcp.js'
import { isResearchWrite } from './mcpToolKinds.js'
import { app, tmp, useSampleApp } from './testkit.js'

// 공부의 문제와 복습 (명세 181 PR 4): study/<id>.problems.yaml. 날짜 셈은 packages/core/src/studyReview.test.ts
useSampleApp()
let lib: string
const today = localDate(), URL = '/api/library/study/graphs'
const file = () => path.join(lib, 'study', 'graphs.problems.yaml')
const saved = () => YAML.parse(fs.readFileSync(file(), 'utf8'))
const TOPIC = ['title: Graphs', 'chapters:', '  - title: Planar', '    state: 끝', `    days: [${addDays(today, -3)}]`, '    goals: [Prove the formula]', '    concepts: [magnon, blank, not-written]', '  - title: Colors', '    concepts: [chain]', '']
beforeEach(() => {
  lib = fs.mkdtempSync(path.join(tmp, 'study-problems-'))
  fs.mkdirSync(path.join(lib, 'concepts')); fs.mkdirSync(path.join(lib, 'study'))
  const body = 'A spin wave quantum that carries one unit of angular momentum through an ordered magnet. '.repeat(4)
  for (const n of ['magnon', 'chain']) fs.writeFileSync(path.join(lib, 'concepts', `${n}.md`), `---\ntitle: ${n}\n---\n# ${n}\n\n## Definition\n\n${body}\n`)
  fs.writeFileSync(path.join(lib, 'concepts', 'blank.md'), '---\ntitle: Blank\n---\n# Blank\n')
  fs.writeFileSync(path.join(lib, 'study', 'graphs.yaml'), TOPIC.join('\n'))
  app.registry.setLibrary(lib)
})
const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object, headers: Record<string, string> = {}) => { const r = await app.inject({ method, url: `${URL}${url}`, headers, ...(payload && { payload }) }); return { code: r.statusCode, body: r.json() } }
const pick = { q: 'How many colors?', choices: ['three', 'four'], answer: '2', why: 'Four colors are enough.', chapter: 1, sources: ['[[chain]]'] }
const add = (problems: object[] = [pick], title = 'Check', headers = {}) => call('POST', '/problems', { set: { title }, problems }, headers)

describe('공부의 문제와 복습', () => {
  it('문제를 묶음으로 더하고, 사용자와 에이전트가 낸 것을 나눠 적는다', async () => {
    const a = await add()
    expect(a.code, JSON.stringify(a.body)).toBe(200)
    expect(a.body).toMatchObject({ set: { id: 's1', title: 'Check', by: '사용자' }, added: 1 })
    await add([{ q: 'Write the formula', answer: 'V - E + F = 2' }])
    expect((await add([pick], 'Check', { 'x-rw-agent': 'codex' })).body.set).toEqual({ id: 's2', title: 'Check', by: '에이전트' })
    expect(saved().problems).toEqual([
      { id: 'p1', set: 's1', chapter: 'Colors', q: pick.q, choices: pick.choices, answer: 2, why: pick.why, sources: pick.sources },
      { id: 'p2', set: 's1', q: 'Write the formula', answer: 'V - E + F = 2' },
      { id: 'p3', set: 's2', chapter: 'Colors', q: pick.q, choices: pick.choices, answer: 2, why: pick.why, sources: pick.sources },
    ])
    // 주제 목록은 문제 파일을 주제로 읽지 않는다
    expect((await app.inject({ url: '/api/library/study' })).json().books.map((b: { id: string }) => b.id)).toEqual(['graphs'])
  })
  it('풀 수 없는 문제는 하나도 저장하지 않는다', async () => {
    const r = await add([pick, { ...pick, answer: '3' }, { ...pick, chapter: 9 }])
    expect(r.code).toBe(400)
    expect(r.body.error).toContain('problem 2: with choices')
    expect(r.body.error).toContain('problem 3: there is no chapter 10')
    expect(fs.existsSync(file())).toBe(false)
  })
  it('템플릿마다 적는 꼴이 다르고, 읽을 때는 한 꼴의 답으로 보인다', async () => {
    const r = await add([
      { q: 'Pick all', choices: ['a', 'b', 'c'], answer: '3, 1' }, { kind: 'ox', q: 'It is true', answer: 'X' },
      { kind: 'blank', q: 'Fill in', material: '```sql\nSELECT ___ FROM t\n```', answer: 'COUNT(*)' }, { kind: 'order', q: 'Steps', choices: ['one', 'two', 'three'] }])
    expect(r.code, JSON.stringify(r.body)).toBe(200)
    expect(saved().problems.map((p: { kind?: string; answer?: unknown }) => [p.kind, p.answer])).toEqual([[undefined, [1, 3]], ['ox', 'X'], ['blank', 'COUNT(*)'], ['order', undefined]])
    expect(r.body.problems.problems.map((p: StudyProblem) => [p.kind, p.answer])).toEqual([[undefined, '1,3'], ['ox', 'X'], ['blank', 'COUNT(*)'], ['order', '1,2,3']])
    expect(r.body.problems.problems[2].material).toContain('___')
  })
  it('템플릿에 맞지 않는 문제는 까닭을 말하고, 모르는 템플릿은 보이지 않지만 파일에 남는다', async () => {
    const bad = await add([{ kind: 'ox', q: 'Q', answer: 'yes' }, { kind: 'blank', q: 'Q', material: 'no blank', answer: 'x' }, { kind: 'order', q: 'Q', choices: ['a', 'b', 'c'], answer: '1' }, { q: 'Q', choices: ['a', 'b'], answer: '1,1' }, { q: 'Q' }])
    expect(bad.code).toBe(400)
    for (const x of ['problem 1: the answer of an O/X', 'problem 2: a blank problem', 'problem 3: an order problem has no answer', 'problem 4: with choices', 'problem 5: answer is missing']) expect(bad.body.error).toContain(x)
    fs.writeFileSync(file(), YAML.stringify({ sets: [{ id: 's1', title: 'A' }], problems: [{ id: 'p1', set: 's1', kind: 'match', q: 'Q', answer: 'x' }, { id: 'p2', set: 's1', q: 'Q', answer: 'x' }] }))
    expect((await call('GET', '/problems')).body.problems.map((p: StudyProblem) => p.id)).toEqual(['p2'])
    await call('POST', '/try', { kind: 'problem', id: 'p2', right: true })
    expect(saved().problems[0].kind).toBe('match')
  })
  it('빈칸을 「맞은 것으로」 바꾸면 방금 적은 결과를 바로잡는다', async () => {
    await add([pick])
    await call('POST', '/try', { kind: 'problem', id: 'p1', right: false })
    expect((await call('POST', '/try', { kind: 'problem', id: 'p1', right: true, fix: true })).body.problems.problems[0]).toMatchObject({ right: true, wrong: 0 })
    expect(saved().problems[0].tries).toEqual([{ on: today, right: true }])
  })
  it('답한 결과와 다음 날짜가 파일에 남고, 다시 읽어도 같다 (C13)', async () => {
    await add([pick, { ...pick, q: 'Second' }])
    const wrong = await call('POST', '/try', { kind: 'problem', id: 'p1', right: false }), right = await call('POST', '/try', { kind: 'problem', id: 'p2', right: true })
    expect([wrong.body.next, right.body.next]).toEqual([addDays(today, 1), addDays(today, 1)])
    expect(saved().problems[0]).toMatchObject({ tries: [{ on: today, right: false }], next: addDays(today, 1) })
    const p: StudyProblem[] = (await call('GET', '/problems')).body.problems
    expect(p.map((x) => [x.right, x.wrong, x.next])).toEqual([[false, 1, addDays(today, 1)], [true, 0, addDays(today, 1)]])
    expect((await app.inject({ url: '/api/library/study' })).json().books[0].reviewed).toBe(today)
    expect((await call('POST', '/try', { kind: 'problem', id: 'p1', right: true }, { 'x-rw-agent': 'codex' })).code).toBe(403)
  })
  it('오늘 나올 문제와 끝낸 장의 노트가 복습에 나온다. 없거나 빈 노트와 끝내지 않은 장의 노트는 빠진다', async () => {
    fs.writeFileSync(file(), YAML.stringify({ sets: [{ id: 's1', title: 'A' }], problems: [
      { id: 'p1', set: 's1', q: 'Due', answer: 'x', tries: [{ on: addDays(today, -9), right: false }], next: addDays(today, -8) },
      { id: 'p2', set: 's1', q: 'Later', answer: 'x', tries: [{ on: today, right: true }], next: addDays(today, 1) }, { id: 'p3', set: 's1', q: 'Never tried', answer: 'x' }] }))
    const { review } = (await call('GET', '/problems')).body as { review: StudyDueItem[] }
    expect(review).toEqual([
      { kind: 'problem', id: 'p1', title: 'Due', last: addDays(today, -9), missed: true, hit: 3 },
      { kind: 'note', id: 'magnon', title: 'magnon', chapter: 0, last: addDays(today, -3), missed: false, hit: 3, cue: 'Prove the formula' },
    ])
    const r = await call('POST', '/try', { kind: 'note', id: 'magnon', right: true })
    expect(r.body.next).toBe(addDays(today, 3))
    expect(r.body.problems.review.map((x: StudyDueItem) => x.id)).toEqual(['p1'])
    expect(saved().notes).toEqual([{ id: 'magnon', tries: [{ on: today, right: true }], next: addDays(today, 3) }])
    expect((await call('POST', '/try', { kind: 'note', id: 'elsewhere', right: true })).code).toBe(404)
  })
  it('앱이 모르는 칸과 읽지 못한 줄을 남긴다. 형식이 잘못된 파일은 덮어쓰지 않는다 (C15)', async () => {
    fs.writeFileSync(file(), YAML.stringify({ sets: [{ id: 's1', title: 'A', color: 'red' }], problems: [{ id: 'p1', set: 's1', q: 'Q', answer: 'x', level: 3, tries: [{ on: '2026-12-01', right: true, sec: 40 }] }, { note: 'half written' }], later: { a: 1 } }))
    await call('POST', '/try', { kind: 'problem', id: 'p1', right: true })
    await call('PUT', '/problems/p1', { set: { id: 's1' }, problem: { ...pick, q: 'New' } })
    const d = saved()
    expect(d.later).toEqual({ a: 1 })
    expect(d.sets).toEqual([{ id: 's1', title: 'A', color: 'red' }])
    expect(d.problems[0]).toMatchObject({ q: 'New', level: 3, chapter: 'Colors', tries: [{ on: '2026-12-01', right: true, sec: 40 }, { on: today, right: true }] })
    expect(d.problems[1]).toEqual({ note: 'half written' })
    fs.writeFileSync(file(), 'problems: [')
    expect((await call('GET', '/problems')).code).toBe(409)
    expect((await add()).code).toBe(409)
    expect(fs.readFileSync(file(), 'utf8')).toBe('problems: [')
  })
  it('장의 이름 · 과목 · 차례를 바꿔도 문제가 제 장을 따라간다', async () => {
    await add()
    const book = (await app.inject({ url: URL })).json()
    const chapters = [{ title: 'Coloring', group: 'B', state: '아직', concepts: [], was: 1 }, { title: 'Coloring', group: 'A', state: '끝', concepts: [], was: 0 }]
    expect((await call('PUT', '', { baseHash: book.hash, chapters })).code).toBe(200)
    expect(saved().problems[0]).toMatchObject({ chapter: 'Coloring', group: 'B' })
    expect((await call('GET', '/problems')).body.problems[0].chapter).toBe(0)
  })
  it('문제와 묶음을 고치고 지운다. 빈 묶음은 남지 않는다', async () => {
    await add([pick, { ...pick, q: 'Second' }]); await add([pick], 'Other')
    expect((await call('PUT', '/sets/s1', { title: 'Renamed' })).body.sets[0].title).toBe('Renamed')
    expect((await call('DELETE', '/problems/p3')).body.sets.map((s: { id: string }) => s.id)).toEqual(['s1'])
    expect((await call('DELETE', '/problems/p3')).code).toBe(404)
    expect((await call('DELETE', '/sets/s1')).body).toMatchObject({ sets: [], problems: [] })
  })
  it('새 주제는 남아 있는 문제 파일을 이어받지 않는다', async () => {
    fs.writeFileSync(path.join(lib, 'study', 'knots.problems.yaml'), 'problems: []\n')
    expect((await app.inject({ method: 'POST', url: '/api/library/study', payload: { title: 'Knots', chapters: [] } })).json().id).toBe('knots-2')
  })
})

describe('에이전트의 도구 study_problems_add', () => {
  const via: typeof fetch = async (input, init) => {
    const u = new globalThis.URL(String(input))
    const res = await app.inject({ method: init?.method === 'POST' ? 'POST' : 'GET', url: u.pathname + u.search, headers: { ...(init?.headers as Record<string, string>) }, ...(typeof init?.body === 'string' && { payload: init.body }) })
    return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
  }
  const tool = async (name: string, args: Record<string, unknown>) => {
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: via }).connect(a)
    const c = new Client({ name: 'test', version: '0' })
    await c.connect(b)
    const r = await c.callTool({ name, arguments: args }), [first] = Array.isArray(r.content) ? r.content : []
    return { text: String(first?.text), error: r.isError === true }
  }
  it('장의 번호로 문제를 더하고, study_chapter는 정답 없이 결과만 보인다', async () => {
    const { chapter: _, ...one } = pick
    const made = await tool('study_problems_add', { topic: 'graphs', set: 'Colors check', problems: [{ ...one, chapter: 2 }] })
    expect(made.error, made.text).toBe(false)
    expect(made.text).not.toContain('four')
    expect(saved()).toMatchObject({ sets: [{ title: 'Colors check', by: '에이전트' }], problems: [{ chapter: 'Colors', answer: 2 }] })
    await call('POST', '/try', { kind: 'problem', id: 'p1', right: false })
    const { text } = await tool('study_chapter', { plan: 'graphs', chapter: 2 })
    expect(text).toContain('## Problems for this chapter (1)\n- How many colors? (last time wrong, wrong 1 time(s))')
    expect(text).not.toContain('Four colors are enough')
    expect(isResearchWrite('study_problems_add')).toBe(true)
  })
})
