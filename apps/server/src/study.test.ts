import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { localDate } from '@rw/core'
import { app, tmp, useSampleApp } from './testkit.js'
import { parseStudy, studySlug } from './study.js'

useSampleApp()
let lib: string
beforeEach(() => {
  lib = fs.mkdtempSync(path.join(tmp, 'study-'))
  fs.mkdirSync(path.join(lib, 'concepts'))
  fs.writeFileSync(path.join(lib, 'concepts', 'magnon.md'), '---\ntitle: Magnon\n---\n# Magnon\n\nA spin wave quantum.\n')
  app.registry.setLibrary(lib)
})
const get = async (url: string) => { const r = await app.inject({ url }); expect(r.statusCode, r.body).toBe(200); return r.json() }

describe('study books (공부, library study/<id>.yaml)', () => {
  it('creates a book, lists progress and saves chapters with linked concept notes', async () => {
    expect(await get('/api/library/study')).toEqual({ enabled: true, books: [] })
    const made = await app.inject({ method: 'POST', url: '/api/library/study', payload: { title: 'Interacting Electrons', summary: ' Spin waves ', due: { date: '2027-05-16', name: 'Exam' }, chapters: ['Spin coherent states', '', 'Holstein–Primakoff'] } })
    expect(made.statusCode, made.body).toBe(200)
    const { id } = made.json()
    expect(id).toBe('interacting-electrons')
    const book = await get(`/api/library/study/${id}`)
    expect(book.chapters.map((c: { title: string }) => c.title)).toEqual(['Spin coherent states', 'Holstein–Primakoff'])
    expect(book.chapters[0].state).toBe('아직')

    const saved = await app.inject({ method: 'PUT', url: `/api/library/study/${id}`, payload: { title: 'Interacting Electrons', kind: '책', baseHash: book.hash,
      chapters: [{ title: 'Spin coherent states', state: '끝', concepts: ['magnon', 'gone'] }, { title: 'Holstein–Primakoff', state: '읽는 중', concepts: [] }] } })
    expect(saved.statusCode, saved.body).toBe(200)
    const after = saved.json()
    expect(after.chapters[0].concepts).toEqual([{ id: 'magnon', title: 'Magnon', checked: 'none', missing: false, done: false, empty: true }, { id: 'gone', title: 'Gone', checked: 'none', missing: true, done: false }])
    expect((await get('/api/library/study')).books).toEqual([{ id, title: 'Interacting Electrons', kind: '책', summary: 'Spin waves', due: { date: '2027-05-16', name: 'Exam' }, chapters: 2, done: 1, parts: [
      { title: 'Spin coherent states', state: '끝', days: [localDate()], notes: 2, todo: [], missing: [{ id: 'gone', title: 'Gone' }] },
      { title: 'Holstein–Primakoff', state: '읽는 중', days: [localDate()], notes: 0, todo: [], missing: [] },
    ], todo: [] }])
    // 파일은 사람이 읽기 쉽게: 기본값(아직 · 빈 개념노트)은 적지 않는다
    expect(YAML.parse(fs.readFileSync(path.join(lib, 'study', `${id}.yaml`), 'utf8')).chapters[1]).toEqual({ title: 'Holstein–Primakoff', state: '읽는 중', days: [localDate()] })

    const stale = await app.inject({ method: 'PUT', url: `/api/library/study/${id}`, payload: { title: 'X', kind: '책', baseHash: book.hash, chapters: [] } })
    expect(stale.statusCode).toBe(409)
    expect(stale.json().currentHash).toBe(after.hash)
  })
  it('reads hand-written files leniently and refuses bad ids', async () => {
    expect(parseStudy('title: Lectures\nkind: 강의\nchapters:\n  - Week 1\n  - title: Week 2\n    state: 모름\n    concepts: [ok-id, ".hidden"]\n', 'x'))
      .toEqual({ title: 'Lectures', kind: '강의', about: {}, refs: [], read: [], do: [], chapters: [{ title: 'Week 1', state: '아직', days: [], goals: [], read: [], concepts: [], do: [] }, { title: 'Week 2', state: '아직', days: [], goals: [], read: [], concepts: [{ id: 'ok-id', done: false }], do: [] }] })
    expect(parseStudy(': : :', 'fallback').title).toBe('fallback')
    expect((await app.inject({ url: '/api/library/study/..%2Fsecret' })).statusCode).toBe(400)
    expect(studySlug('양자 자성', new Set())).toBe('topic')
    expect(studySlug('Many-Body Physics', new Set(['many-body-physics']))).toBe('many-body-physics-2')
  })
  it('plans a session with goals and three checklists, and checks one item at a time', async () => {
    fs.writeFileSync(path.join(lib, 'references.bib'), '@book{vaswaniAttention2017,\n  title = {Attention Is All You Need},\n  author = {Vaswani, Ashish and Shazeer, Noam and Parmar, Niki},\n  year = {2017}\n}\n')
    fs.mkdirSync(path.join(lib, 'study'))
    fs.writeFileSync(path.join(lib, 'study', 'nn.yaml'), [
      'title: NN', 'kind: 강의', 'chapters:', '  - title: Attention', '    goals: [Write the attention formula]',
      '    read:', '      - key: vaswaniAttention2017', '        at: §3.2', '      - text: Karpathy video', '        url: https://example.com/v', '      - noSuchKey2020',
      '    concepts: [magnon, self-attention]', '    do: [Compute softmax by hand]', '',
    ].join('\n'))
    const book = await get('/api/library/study/nn')
    const c = book.chapters[0]
    expect(c.goals).toEqual(['Write the attention formula'])
    expect(c.read).toEqual([
      { key: 'vaswaniAttention2017', at: '§3.2', done: false, label: 'Vaswani 외 2017', title: 'Attention Is All You Need', missing: false },
      { text: 'Karpathy video', url: 'https://example.com/v', done: false, label: 'Karpathy video', missing: false },
      { key: 'noSuchKey2020', done: false, label: 'noSuchKey2020', missing: true },
    ])
    expect(c.concepts.map((n: { id: string; missing: boolean }) => [n.id, n.missing])).toEqual([['magnon', false], ['self-attention', true]])
    expect(c.do).toEqual([{ text: 'Compute softmax by hand', done: false }])

    const check = (body: object) => app.inject({ method: 'POST', url: '/api/library/study/nn/check', payload: body })
    expect((await check({ chapter: 0, list: 'read', index: 0, item: 'vaswaniAttention2017', done: true })).statusCode).toBe(200)
    expect((await check({ chapter: 0, list: 'concepts', index: 1, item: 'self-attention', done: true })).statusCode).toBe(200)
    const r = await check({ chapter: 0, list: 'do', index: 0, item: 'Compute softmax by hand', done: true })
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json().chapters[0].do).toEqual([{ text: 'Compute softmax by hand', done: true }])
    expect((await check({ chapter: 0, list: 'do', index: 0, item: 'Something else', done: true })).statusCode).toBe(409)
    // 체크한 것만 done을 적고, 체크하지 않은 개념노트 · 할 일은 글자 하나로
    expect(YAML.parse(fs.readFileSync(path.join(lib, 'study', 'nn.yaml'), 'utf8')).chapters[0]).toEqual({
      title: 'Attention', days: [localDate()], goals: ['Write the attention formula'],
      read: [{ key: 'vaswaniAttention2017', at: '§3.2', done: true }, { text: 'Karpathy video', url: 'https://example.com/v' }, { key: 'noSuchKey2020' }],
      concepts: ['magnon', { id: 'self-attention', done: true }], do: [{ text: 'Compute softmax by hand', done: true }],
    })
    // 고치기 창의 저장은 체크를 그대로 둔다
    const now = await get('/api/library/study/nn')
    const saved = await app.inject({ method: 'PUT', url: '/api/library/study/nn', payload: { title: 'NN', kind: '강의', baseHash: now.hash,
      chapters: [{ title: 'Attention', state: '읽는 중', goals: ['Write the attention formula'], read: [{ key: 'vaswaniAttention2017', at: '§3.2', done: true }, { key: 'bad key' }].slice(0, 1),
        concepts: [{ id: 'self-attention', done: true }], do: [{ text: 'Compute softmax by hand', done: true }, { text: 'Read §3.3', done: false }] }] } })
    expect(saved.statusCode, saved.body).toBe(200)
    expect(saved.json().chapters[0].concepts[0].done).toBe(true)
    expect(saved.json().chapters[0].do.map((d: { text: string }) => d.text)).toEqual(['Compute softmax by hand', 'Read §3.3'])
    const bad = await app.inject({ method: 'PUT', url: '/api/library/study/nn', payload: { title: 'NN', kind: '강의', baseHash: saved.json().hash, chapters: [{ title: 'A', state: '아직', concepts: [], read: [{ key: 'bad key' }] }] } })
    expect(bad.statusCode).toBe(400)
  })
  it('keeps the days studied when chapters move or are renamed, and adds today only when something was studied', async () => {
    fs.mkdirSync(path.join(lib, 'study'))
    const file = path.join(lib, 'study', 'g.yaml')
    fs.writeFileSync(file, 'title: G\nkind: 책\nchapters:\n  - {title: A, state: 끝, days: [2026-01-02, 2026-01-01, bad]}\n  - {title: B, state: 읽는 중, days: [2026-01-03], do: [{text: x, done: true}, y]}\n  - {title: C}\n')
    const days = async () => (await get('/api/library/study/g')).chapters.map((c: { title: string; days: string[] }) => [c.title, c.days])
    const put = async (chapters: object[]) => { const r = await app.inject({ method: 'PUT', url: '/api/library/study/g', payload: { title: 'G', kind: '책', baseHash: (await get('/api/library/study/g')).hash, chapters } }); expect(r.statusCode, r.body).toBe(200) }
    const b = { title: 'B', state: '읽는 중', concepts: [], do: [{ text: 'x', done: true }, { text: 'y' }] }
    // 차례를 바꾸고, C의 이름을 고치고, 이미 끝난 장을 새로 적어도 오늘 공부한 것이 아니다
    await put([b, { title: 'A', state: '끝', concepts: [] }, { title: 'C2', state: '아직', concepts: [] }, { title: 'D', state: '끝', concepts: [] }])
    expect(await days()).toEqual([['B', ['2026-01-03']], ['A', ['2026-01-01', '2026-01-02']], ['C2', []], ['D', []]])
    // 체크를 풀면 그대로, 체크하면 오늘
    const check = (done: boolean, index: number, item: string) => app.inject({ method: 'POST', url: '/api/library/study/g/check', payload: { chapter: 0, list: 'do', index, item, done } })
    await check(false, 0, 'x')
    expect((await days())[0]).toEqual(['B', ['2026-01-03']])
    await check(true, 1, 'y'); await check(true, 0, 'x')
    expect((await days())[0]).toEqual(['B', ['2026-01-03', localDate()]])
  })

  const RICH = [
    'title: Exam', 'kind: 책', 'source: main2020', 'later: {keep: [1, 2]}', 'due: {date: 2027-05-16, name: Exam day}', 'from: example-research',
    'about: {goal: [Pass], agent: [Ask first], mood: calm}',
    'refs: [{key: extra2021, use: 보충, stars: 5}]', 'read: [{text: Syllabus, tag: x}]', 'do: [Register]',
    'chapters:',
    '  - {title: A, group: One, state: 끝, days: [2026-01-01], color: red, do: [{text: x, by: me}]}',
    '  - {title: A, group: Two, days: [2026-01-02], color: blue}', '',
  ].join('\n')
  const rich = () => { fs.mkdirSync(path.join(lib, 'study')); fs.writeFileSync(path.join(lib, 'study', 'exam.yaml'), RICH) }
  const file = () => YAML.parse(fs.readFileSync(path.join(lib, 'study', 'exam.yaml'), 'utf8'))
  const put = async (body: object) => app.inject({ method: 'PUT', url: '/api/library/study/exam', payload: { baseHash: (await get('/api/library/study/exam')).hash, ...body } })

  it('edits only the fields that were sent and keeps fields the app does not know (spec 181 C3, C15)', async () => {
    rich()
    const before = YAML.parse(RICH)
    const b = await get('/api/library/study/exam')
    expect(b).toMatchObject({ due: { date: '2027-05-16', name: 'Exam day' }, from: 'example-research', about: { goal: ['Pass'], agent: ['Ask first'] }, do: [{ text: 'Register', done: false }] })
    expect(b.refs.map((x: { key: string; use: string }) => [x.key, x.use])).toEqual([['main2020', '주교재'], ['extra2021', '보충']])

    const saved = await put({ title: 'Exam 2027', summary: 'Four subjects', due: null })
    expect(saved.statusCode, saved.body).toBe(200)
    const { due: _, ...left } = before
    expect(file()).toEqual({ ...left, title: 'Exam 2027', summary: 'Four subjects' })
    expect((await put({ about: { goal: ['Pass', ' '], how: [] } })).statusCode).toBe(200)
    expect(file().about).toEqual({ goal: ['Pass'], mood: 'calm' })
    // 읽지 못하는 파일은 덮어쓰지 않는다
    fs.writeFileSync(path.join(lib, 'study', 'exam.yaml'), 'title: "open\nchapters: [')
    expect((await put({ title: 'X' })).statusCode).toBe(409)
    expect(fs.readFileSync(path.join(lib, 'study', 'exam.yaml'), 'utf8')).toBe('title: "open\nchapters: [')
  })
  it('keeps each chapter with its days and unknown fields when chapters with the same title move, and checks topic items', async () => {
    rich()
    // 이름이 같은 두 장을 바꾸고 그 사이에 새 장을 넣는다
    const saved = await put({ chapters: [{ title: 'A', group: 'Two', state: '아직', concepts: [], was: 1 }, { title: 'A', state: '아직', concepts: [] }, { title: 'A1', group: 'One', state: '끝', concepts: [], do: ['x', 'y'], was: 0 }] })
    expect(saved.statusCode, saved.body).toBe(200)
    expect(file().chapters).toEqual([{ title: 'A', group: 'Two', days: ['2026-01-02'], color: 'blue' }, { title: 'A' }, { title: 'A1', group: 'One', state: '끝', days: ['2026-01-01'], do: [{ text: 'x', by: 'me' }, 'y'], color: 'red' }])

    const post = (at: string, payload: object) => app.inject({ method: 'POST', url: `/api/library/study/exam/${at}`, payload })
    expect((await post('check', { chapter: null, list: 'read', index: 0, item: 'Syllabus', done: true })).json().read[0].done).toBe(true)
    expect(file()).toMatchObject({ read: [{ text: 'Syllabus', done: true, tag: 'x' }], later: { keep: [1, 2] }, source: 'main2020' })
    expect((await post('check', { chapter: null, list: 'concepts', index: 0, item: 'x', done: true })).statusCode).toBe(409)
    expect((await post('state', { chapter: 0, title: 'A', state: '읽는 중' })).json().chapters[0]).toMatchObject({ state: '읽는 중', days: ['2026-01-02', localDate()] })
    expect((await post('state', { chapter: 1, title: 'B', state: '끝' })).statusCode).toBe(409)
  })
  it('replaces a hand-written date it cannot read', async () => {
    fs.mkdirSync(path.join(lib, 'study'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'study/exam.yaml'), 'title: Exam\ndue: 내년 봄\nchapters: [One]\n')
    const due = { date: '2027-05-16', name: '시험일' }, { hash } = await get('/api/library/study/exam')
    const r = await app.inject({ method: 'PUT', url: '/api/library/study/exam', payload: { due, baseHash: hash } })
    expect(r.statusCode, r.body).toBe(200)
    expect((await get('/api/library/study/exam')).due).toMatchObject(due)
    expect(YAML.parse(fs.readFileSync(path.join(lib, 'study/exam.yaml'), 'utf8')).due).toEqual(due)
  })
  it('archives a topic without touching its other fields, and takes it out again', async () => {
    rich()
    const before = file(), post = (archived: boolean) => app.inject({ method: 'POST', url: '/api/library/study/exam/archive', payload: { archived } })
    expect((await post(true)).json().archived).toBe(true)
    expect(file()).toEqual({ ...before, archived: true })
    expect((await get('/api/library/study')).books[0].archived).toBe(true)
    // 다른 칸을 고쳐도 보관은 그대로
    expect((await put({ summary: 'S' })).json().archived).toBe(true)
    expect('archived' in (await post(false)).json()).toBe(false)
    expect(file()).toEqual({ ...before, summary: 'S' })
    expect((await get('/api/library/study')).books[0].archived).toBeUndefined()
  })
  it('moves a deleted topic to the trash and restores it, beside a new topic with the same id', async () => {
    rich()
    const del = (id: string) => app.inject({ method: 'DELETE', url: `/api/library/study/${id}` })
    fs.writeFileSync(path.join(lib, 'study', 'exam.problems.yaml'), 'problems: []\n')
    const gone = await del('exam')
    expect(fs.existsSync(path.join(lib, 'study', 'exam.problems.yaml'))).toBe(false)
    expect(gone.statusCode, gone.body).toBe(200)
    expect(gone.json()).toMatchObject({ name: 'Exam', from: 'study/exam.yaml' })
    expect((await get('/api/library/study')).books).toEqual([])
    expect((await del('exam')).statusCode).toBe(404)
    // 개념노트의 휴지통과 폴더가 같다: 주제만 보이고, 주제가 아닌 것은 이 길로 되살리지 않는다
    const note = await app.inject({ method: 'DELETE', url: '/api/researches/_library/docs?doc=magnon' })
    expect(note.statusCode, note.body).toBe(200)
    expect((await get('/api/library/study-trash')).map((x: { id: string }) => x.id)).toEqual([gone.json().id])
    const restore = (id: string) => app.inject({ method: 'POST', url: `/api/library/study-trash/${id}/restore`, payload: {} })
    expect((await restore(note.json().id)).statusCode).toBe(404)

    fs.writeFileSync(path.join(lib, 'study', 'exam.yaml'), 'title: New\nchapters: []\n')
    expect((await restore(gone.json().id)).json()).toEqual({ id: 'exam-2' })
    expect(fs.readFileSync(path.join(lib, 'study', 'exam-2.yaml'), 'utf8')).toBe(RICH)
    // 문제와 푼 기록도 함께 돌아온다 (명세 181 PR 4)
    expect(fs.readFileSync(path.join(lib, 'study', 'exam-2.problems.yaml'), 'utf8')).toBe('problems: []\n')
    expect(file().title).toBe('New')
    expect(await get('/api/library/study-trash')).toEqual([])
    // 형식이 깨져 고칠 수 없는 파일도 지울 수 있다
    fs.writeFileSync(path.join(lib, 'study', 'exam.yaml'), 'title: "open\nchapters: [')
    expect((await del('exam')).statusCode).toBe(200)
  })
  it('takes a reference off the topic but not out of the library (spec 181 C12)', async () => {
    rich()
    const bib = '@book{main2020,\n  title = {Main},\n  author = {Doe, Jane},\n  year = {2020}\n}\n'
    fs.writeFileSync(path.join(lib, 'references.bib'), bib)
    const b = await get('/api/library/study/exam')
    expect(b.refs[0]).toEqual({ key: 'main2020', use: '주교재', label: 'Doe 2020', title: 'Main', missing: false })
    const saved = await put({ refs: [{ key: 'extra2021', use: '문제' }, { url: 'https://example.org' }] })
    expect(saved.json().refs.map((x: { label: string }) => x.label)).toEqual(['extra2021', 'https://example.org'])
    expect(file().refs).toEqual([{ key: 'extra2021', use: '문제', stars: 5 }, { url: 'https://example.org' }])
    expect('source' in file()).toBe(false)
    expect(fs.readFileSync(path.join(lib, 'references.bib'), 'utf8')).toBe(bib)
  })
})
