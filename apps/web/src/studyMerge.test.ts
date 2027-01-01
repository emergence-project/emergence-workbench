import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StudyBook } from './api'

const server = vi.hoisted(() => ({ book: null as unknown, saved: [] as unknown[] }))
vi.mock('./api', async (real) => ({ ...(await real<object>()), studyApi: {
  get: async () => structuredClone(server.book),
  save: async (_: string, body: unknown) => { server.saved.push(body); return server.book },
} }))
vi.mock('./studyData', () => ({ studyChanged: () => {} }))
import { forgetKept, keep } from './keptEdit'
import { forgetMerge, keepMerge, mergeNote, openMerge, partAtOf } from './mergeFile'
import { compose, isOpen, type Pick } from './mergeText'
import { draftsOf } from './studyDraft'
import { chaptersWas, parseTopic, studyMergeFile } from './studyMerge'

const chapter = (title: string, patch: Partial<StudyBook['chapters'][number]> = {}): StudyBook['chapters'][number] => ({ title, state: '아직', days: [], goals: [], read: [], concepts: [], do: [], ...patch })
const book = (patch: Partial<StudyBook> = {}): StudyBook => ({
  id: 's1', title: '선형 | 대수', kind: '책', summary: '고윳값까지', about: { goal: ['행렬을 분해한다', '|x|를 잰다'] }, hash: 'h1',
  refs: [{ key: 'a2020', use: '주교재', label: 'a', missing: false }, { text: '강의 | 영상', url: 'https://example.org/v', label: 'b', missing: false }],
  read: [{ text: '머리말', done: true, label: '머리말', missing: false }], do: [{ text: '복습', done: false }],
  chapters: [
    chapter('벡터', { state: '끝', goals: ['내적을 구한다'], read: [{ key: 'a2020', at: '1.1 | 1.2', done: true, label: 'a', missing: false }], concepts: [{ id: '벡터 공간', title: '벡터 공간', checked: 'no', missing: true, done: false } as never], do: [{ text: '연습 1', done: true }] }),
    chapter('행렬', { group: '1부' }), chapter('고윳값'),
  ], ...patch,
})
const scope = { topic: 'study-topic:s1', outline: 'study-outline:s1' }
beforeEach(() => { for (const s of Object.values(scope)) forgetKept(s); forgetMerge('study:s1'); server.book = book(); server.saved = [] })
const file = studyMergeFile('s1', '선형대수')
const rowsOf = (b: StudyBook) => draftsOf(b)
const settle = async (pick: Pick) => { const m = (await openMerge(file))!; return { m, r: compose(m.chunks, m.chunks.map((c) => (c.kind === 'clash' ? pick : c.kind === 'same' ? 'base' : c.kind === 'both' ? 'now' : c.kind))) } }

describe('공부 주제의 글', () => {
  it('글로 적고 다시 읽으면 그대로다: 저장할 것이 없다', async () => {
    keep(scope.topic, 'summary', '옛 설명', '고윳값까지')
    const { m, r } = await settle('now')
    expect(r.lines).toContain('읽을 것: [x] @a2020 | 1.1 \\| 1.2')
    expect(await file.save(r.lines, partAtOf(m, r.marks), 'h1')).toBe(true)
    expect(server.saved).toEqual([])
  })
  it('코드 블록과 표가 든 항목은 한 줄로 적고, 저장할 때 여러 줄로 되돌린다', async () => {
    const code = '구현한다\n```py\nif a | b:\n\n  go()\n```', table = '| a | b |\n|---|---|\n| 1 | 2 |'
    server.book = book({ about: { goal: ['가', table], scope: [code] }, do: [{ text: code, done: false }], chapters: [chapter('벡터', { goals: [code] })] })
    keep('study-about:s1', 'about', { goal: `가\n\n${table}`, scope: '옛 범위' }, { goal: `가\n\n${table}\n나`, scope: '옛 범위' })
    const { m, r } = await settle('now')
    expect(r.lines.filter((x) => x.startsWith('범위:'))).toHaveLength(1)
    expect(await file.save(r.lines, partAtOf(m, r.marks), 'h1')).toBe(true)
    expect(server.saved).toEqual([{ baseHash: 'h1', about: expect.objectContaining({ goal: ['가', table, '나'], scope: [code] }) }])
    forgetKept('study-about:s1')
  })
  it('읽을 수 없는 줄은 몇 번째 줄인지 알리고 저장하지 않는다', async () => {
    expect(parseTopic(['# 가', '그냥 적은 말']).bad).toMatchObject({ line: 1 })
    expect(parseTopic(['# 가', '', '## 장', '상태: 다함']).bad).toMatchObject({ line: 3 })
    expect(parseTopic(['한 줄 설명: 가']).bad).toMatchObject({ line: 0 })
    expect(parseTopic(['# 가', '끝낼 날: 내일']).bad).toMatchObject({ line: 1 })
  })
})

describe('장의 이어받기', () => {
  it('제목만 바뀐 장은 이어받고, 새로 적은 장은 이어받지 않는다', () => {
    const at = (line: number) => [1, 1, 2][line]
    expect(chaptersWas(['새 장', '벡터', '행렬 계산'], [0, 1, 2], ['벡터', '행렬'], at)).toEqual([undefined, 0, 1])
  })
  it('같은 저장본의 장을 두 번 이어받지 않는다', () => expect(chaptersWas(['가', '나'], [0, 1], ['다'], () => 1)).toEqual([0, undefined]))
})

describe('충돌', () => {
  it('겹친 칸만 충돌이고 다른 칸은 저절로 합친다. 저장은 바뀐 것만 보낸다', async () => {
    const old = book()
    const mine = rowsOf(old).map((r, i) => (i === 0 ? { ...r, state: '읽는 중' as const, goals: ['내적을 구한다', '외적을 구한다'] } : r))
    keep(scope.outline, 'rows', rowsOf(old), mine)
    server.book = book({ hash: 'h2', chapters: [chapter('벡터', { ...old.chapters[0]!, state: '아직' }), ...old.chapters.slice(1), chapter('특잇값')] })
    const m = (await openMerge(file))!
    expect(m.chunks.filter((c) => c.kind !== 'same').map((c) => [c.kind, c.now, c.mine])).toEqual([
      ['clash', ['상태: 아직'], ['상태: 읽는 중']], ['mine', [], ['학습 목표: 외적을 구한다']], ['now', ['## 특잇값', '과목:', '상태: 아직', ''], []]])
    const { m: m2, r } = await settle('mine')
    expect(await file.save(r.lines, partAtOf(m2, r.marks), 'h2')).toBe(true)
    expect(server.saved).toHaveLength(1)
    expect(Object.keys(server.saved[0] as object).sort()).toEqual(['baseHash', 'chapters'])
    expect((server.saved[0] as { chapters: { was: number; state: string }[] }).chapters.map((c) => [c.was, c.state])).toEqual([[0, '읽는 중'], [1, '아직'], [2, '아직'], [3, '아직']])
  })
  it('다른 곳에서 지운 장은 되살리지 않고, 내가 고친 장이면 고를 때까지 묻는다', async () => {
    const old = book()
    keep(scope.outline, 'rows', rowsOf(old), rowsOf(old).map((r, i) => (i === 2 ? { ...r, goals: ['새 목표'] } : r)))
    server.book = book({ hash: 'h2', chapters: [old.chapters[0]!] })
    const m = (await openMerge(file))!
    const open = m.chunks.filter((c, i) => isOpen(c, m.marks[i]!.pick))
    expect(open).toHaveLength(1)
    expect(open[0]!.now).toEqual([])
    expect(compose(m.chunks, m.chunks.map((c) => (c.kind === 'clash' ? 'now' : c.kind === 'same' ? 'base' : 'now'))).lines.join('\n')).not.toContain('## 행렬')
  })
  it('저장 직전에 바뀌었으면 저장하지 않고, 고른 것을 지킨 채 다시 견준다', async () => {
    keep(scope.topic, 'summary', '고윳값까지', '내 설명'); keep(scope.topic, 'title', '선형 | 대수', '내 이름')
    server.book = book({ hash: 'h2', summary: '저장본 설명' })
    const m = (await openMerge(file))!, i = m.chunks.findIndex((c) => c.kind === 'clash')
    const r = compose(m.chunks, m.marks.map((x, k) => (k === i ? 'mine' : x.pick)))
    server.book = book({ hash: 'h3', summary: '저장본 설명', do: [{ text: '복습', done: true }] })
    expect(await file.save(r.lines, partAtOf(m, r.marks), m.hash)).toBe(false)
    expect(server.saved).toEqual([])
    keepMerge(file.key, m, r.lines, r.marks)
    const again = (await openMerge(file))!
    expect(again).toMatchObject({ hash: 'h3', again: true })
    expect(again.chunks.some((c, k) => isOpen(c, again.marks[k]!.pick))).toBe(false)
    expect(again.lines.slice(0, 3)).toEqual(['# 내 이름', '종류: 책', '한 줄 설명: 내 설명'])
    expect(again.lines).toContain('할 일: [x] 복습')
  })
  it('옆 대화에 붙일 글에는 지금 보는 변경의 두 글과, 파일을 고치지 말라는 말이 있다', async () => {
    keep(scope.topic, 'summary', '고윳값까지', '내 설명')
    server.book = book({ hash: 'h2', summary: '저장본 설명' })
    const m = (await openMerge(file))!, note = mergeNote(file, m, m.chunks.findIndex((c) => c.kind === 'clash'), 1, 2)
    expect(note).toMatchObject({ kind: 'selection', ref: file.path, label: expect.stringMatching(/^변경 1\/2 · ./) })
    expect(note.text).toMatch(/파일은 고치지 말고[\s\S]*처음 글:\n한 줄 설명: 고윳값까지[\s\S]*저장본:\n한 줄 설명: 저장본 설명[\s\S]*내 초안:\n한 줄 설명: 내 설명/)
  })
  it('고르던 것은 다시 열어도 남고, 초안을 고치면 새로 견준다', async () => {
    keep(scope.topic, 'summary', '고윳값까지', '내 설명')
    server.book = book({ hash: 'h2', summary: '저장본 설명' })
    const m = (await openMerge(file))!
    const r = compose(m.chunks, m.marks.map((x, k) => (m.chunks[k]!.kind === 'clash' ? 'now+mine' : x.pick)))
    keepMerge(file.key, m, r.lines, r.marks)
    expect((await openMerge(file))!.marks.map((x) => x.pick)).toContain('now+mine')
    keep(scope.topic, 'summary', '고윳값까지', '다시 고친 설명')
    expect((await openMerge(file))!.marks.map((x) => x.pick)).not.toContain('now+mine')
  })
})
