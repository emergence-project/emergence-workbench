import { studyOutputUrl } from '@rw/core'
import { describe, expect, it } from 'vitest'
import type { StudyBook, StudyBookRow, StudyChapter, StudyState } from './api'
import { problemIn } from './StudyProblems'
import { href, parseRoute } from './router'
import { cutBlank } from './StudyAnswer'
import { isPart, isPaused, resumeRun, solveRun, withAdded } from './StudySolve'
import { problemText, saysOf } from './StudySolveTalk'
import { chapterBody, chapterName, chapterTag, comeBack, conceptId, dueLeft, groupsOf, isWrongLine, itemsOf, nowIndex, parseOutline, pickTopics, planOf, planSays, scoreOf, stateOf, studiedAgo, topicsOf, whyOf, wrongLine } from './studyModel'

const part = (title: string, state: StudyState, ...days: string[]) => ({ title, state, days, notes: 0, todo: [], missing: [] })
const row = (id: string, parts: ReturnType<typeof part>[], summary?: string): StudyBookRow =>
  ({ id, title: id.toUpperCase(), kind: '책', ...(summary && { summary }), chapters: parts.length, done: parts.filter((p) => p.state === '끝').length, parts, todo: [] })
const now = new Date(2026, 11, 30)

describe('공부의 주제 (명세 181)', () => {
  const books = [
    row('a', [part('A1', '아직')], 'Knots'),
    row('b', [part('B1', '끝', '2026-12-01'), part('B2', '아직')]),
    row('c', [part('C1', '읽는 중', '2026-12-10'), part('C2', '읽는 중', '2026-12-20')]),
    row('d', [part('D1', '끝', '2026-12-28')]),
    row('e', []),
  ]
  const topics = topicsOf(books)
  it('파일 하나가 주제 하나이고, 마지막으로 공부한 주제부터 둔다', () => {
    expect(topics.map((x) => [x.b.id, x.last])).toEqual([['d', '2026-12-28'], ['c', '2026-12-20'], ['b', '2026-12-01'], ['a', undefined], ['e', undefined]])
  })
  it('지금 할 장은 마지막으로 공부한 읽는 중의 장이고, 없으면 마치지 않은 첫 장, 모두 마쳤으면 없다', () => {
    expect(topics.map((x) => nowIndex(x.b.parts))).toEqual([-1, 1, 1, 0, -1])
  })
  it('상태는 앱이 정한다: 모두 마침 · 공부 중 · 두 주 넘게 쉼 · 시작 전', () => {
    expect(topics.map((x) => stateOf(x, now))).toEqual(['끝냄', '공부 중', '멈춤', '시작 전', '시작 전'])
  })
  it('이름과 설명에서 찾고 정렬한다', () => {
    const ids = (o: Partial<Parameters<typeof pickTopics>[1]>) => pickTopics(topics, { q: '', state: null, sort: 'last', ...o }).map((x) => x.b.id)
    expect(ids({ q: ' knot ' })).toEqual(['a'])
    expect(ids({ sort: 'name' })).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(ids({ sort: 'progress' })).toEqual(['d', 'b', 'c', 'a', 'e'])
    expect(ids({ state: '끝냄' })).toEqual(['d'])
  })
  it('끝낼 날까지 남은 날', () => {
    expect(['2027-01-02', '2026-12-30', '2026-12-27'].map((date) => dueLeft({ date }, now))).toEqual(['3일 남음', '오늘', '3일 지남'])
  })
})

const chapter = (title: string, o: Partial<StudyChapter> = {}): StudyChapter => ({ title, state: '아직', days: [], goals: [], read: [], concepts: [], do: [], ...o })
const todo = (text: string, done = false) => ({ text, done })

describe('주제의 목차와 할 것 (명세 181)', () => {
  it('같은 과목의 장을 모으고, 번호는 과목 안에서 센다', () => {
    const g = groupsOf([chapter('A', { group: 'X' }), chapter('B', { group: 'Y' }), chapter('C', { group: 'X' })])
    expect(g.map((x) => [x.name, x.chapters.map((c) => [c.at, c.no])])).toEqual([['X', [[0, 1], [2, 2]]], ['Y', [[1, 1]]]])
    expect([chapterTag(g, 2), chapterTag(groupsOf([chapter('A')]), 0)]).toEqual(['1과목 2장', '1장'])
  })
  it('이름이 이미 차례로 시작하면 번호를 더하지 않는다', () => {
    expect([chapterName('Euler', 2), chapterName('3주. Euler', 2), chapterName('1. Euler', 2)]).toEqual(['2. Euler', '3주. Euler', '1. Euler'])
  })
  it('할 일은 지금 장, 그 뒤, 장 없는 것, 앞의 장 순서이고 남은 것이 먼저다', () => {
    const b = { chapters: [chapter('1', { state: '끝', do: [todo('p')] }), chapter('2', { do: [todo('n', true), todo('m')] }), chapter('3', { do: [todo('q')] })], do: [todo('z')], read: [] } as unknown as StudyBook
    expect(itemsOf(b, 'do').map((i) => [i.x.text, i.chapter, i.index])).toEqual([['m', 1, 1], ['q', 2, 0], ['z', null, 0], ['p', 0, 0], ['n', 1, 0]])
  })
  it('장에 이은 작업물은 읽을 것에 섞이지 않고, 나머지의 차례 번호는 파일의 것이다 (명세 181 PR 3)', () => {
    const read = [{ text: 'fig.png', label: 'fig.png', url: studyOutputUrl('r1', '2026-12-01-fig'), done: false }, { text: 'web', label: 'web', url: 'https://example.org/#/r/r1/outputs/x', done: false }] as StudyChapter['read']
    const b = { chapters: [chapter('1', { read })], read: [], do: [] } as unknown as StudyBook
    expect(itemsOf(b, 'read').map((i) => [i.x.label, i.index])).toEqual([['web', 1]])
    expect(whyOf(b.chapters[0]!)).toBe('읽을 것 1개가 남았습니다.')
    expect(whyOf(chapter('1', { read: read.slice(0, 1) }))).toBe('이 장의 학습 목표부터 적습니다.')
  })
  it('목차 글: 한 줄에 장 하나, #은 그 아래 장들의 과목', () => {
    expect(parseOutline('A\n\n# 1과목\n B \n#\nC')).toEqual([{ title: 'A' }, { title: 'B', group: '1과목' }, { title: 'C' }])
  })
  it('저장할 장은 고치기 전의 차례를 지니고, 보기만 하는 칸은 보내지 않는다', () => {
    const c = chapter('A', { read: [{ key: 'k', label: 'K', done: true, missing: false }] as StudyChapter['read'], days: ['2026-12-01'] })
    expect(chapterBody(c, 3)).toEqual({ title: 'A', state: '아직', goals: [], read: [{ key: 'k', done: true }], concepts: [], do: [], was: 3 })
  })
  it('새로 쓸 노트의 id는 그 이름으로 만들 노트의 id와 같다', () => {
    expect(['비용 산정', 'Zeta lemma', 'Entropy', ''].map(conceptId)).toEqual(['concepts/비용 산정', 'concepts/Zeta lemma', 'Entropy', ''])
  })
})

describe('에이전트의 안을 넣은 목차 (명세 181 PR 2)', () => {
  const ch = (title: string, group?: string): StudyChapter => ({ title, ...(group && { group }), state: '끝', days: ['2026-12-01'], goals: [], read: [], concepts: [], do: [] })
  const now = [ch('A', 'P'), ch('B', 'P'), ch('C', 'Q')]
  const marks = (chapters: Parameters<typeof planOf>[1]) => planOf(now, chapters).rows.map((r) => [r.title, r.mark, r.state])
  it('안에 장이 없으면 지금 목차 그대로다', () => {
    expect(marks(undefined)).toEqual([['A', undefined, '끝'], ['B', undefined, '끝'], ['C', undefined, '끝']])
    expect(planSays(planOf(now, undefined), { about: { level: ['x'] } })).toBe('주제 설명을 바꾸는 제안입니다')
    expect(planSays(planOf(now, undefined), { refs: [{ text: 'x' }] })).toBe('참고 자료를 더하는 제안입니다')
  })
  it('더한 장만 제안으로 보이고, 있던 장은 상태와 과목을 잇는다', () => {
    const d = { chapters: [{ was: 1 }, { title: 'N', group: 'P' }, { was: 2 }, { was: 3 }] }
    expect(marks(d.chapters)).toEqual([['A', undefined, '끝'], ['N', 'new', '아직'], ['B', undefined, '끝'], ['C', undefined, '끝']])
    expect(planOf(now, d.chapters).rows.map((r) => r.group)).toEqual(['P', 'P', 'P', 'Q'])
    expect(planSays(planOf(now, d.chapters), d)).toBe('목차에 장 1개를 더하는 제안입니다')
  })
  it('차례를 바꾼 장 하나만 옮김으로, 이름이 바뀐 장은 지금 이름과 함께, 빠진 장은 따로 보인다', () => {
    expect(marks([{ was: 3 }, { was: 1 }, { was: 2 }])).toEqual([['C', 'move', '끝'], ['A', undefined, '끝'], ['B', undefined, '끝']])
    const d = { chapters: [{ was: 2, title: 'B2' }, { was: 3 }] }, p = planOf(now, d.chapters)
    expect(p.rows[0]).toMatchObject({ title: 'B2', was: 'B', mark: 'edit', days: ['2026-12-01'] })
    expect(p.gone.map((c) => c.title)).toEqual(['A'])
    expect(planSays(p, d)).toBe('목차를 바꾸는 제안입니다: 제거 1 · 수정 1')
  })
})

describe('문제와 복습 (명세 181 PR 4)', () => {
  const d = { set: 's1', newSet: '', chapter: '', q: ' Q ', kind: 'pick' as const, material: '', ox: '', choices: ['A', '', 'B', ''], right: [2], answer: '', why: '', refs: { list: [], typed: '' } }
  it('빈 선택지를 빼도 정답은 고른 선택지를 가리킨다', () => {
    expect(problemIn(d)).toEqual({ q: 'Q', choices: ['A', 'B'], answer: '2' })
    expect(problemIn({ ...d, chapter: '0', why: ' W ' })).toMatchObject({ chapter: 0, why: 'W' })
  })
  it('덜 적은 문제는 까닭을 말하고 저장하지 않는다', () => {
    expect([{ q: '' }, { choices: ['A'] }, { right: [1] }, { right: [] }, { kind: 'own' as const }, { kind: 'many' as const }, { kind: 'ox' as const }, { kind: 'blank' as const, answer: 'x' }, { kind: 'order' as const }].map((x) => typeof problemIn({ ...d, ...x }))).toEqual(Array(9).fill('string'))
    expect(problemIn({ ...d, kind: 'own', answer: ' x ' })).toEqual({ q: 'Q', answer: 'x' })
  })
  it('템플릿마다 제 칸만 저장한다', () => {
    expect(problemIn({ ...d, kind: 'many', right: [2, 0] })).toEqual({ q: 'Q', choices: ['A', 'B'], answer: '1,2' })
    expect(problemIn({ ...d, kind: 'ox', ox: 'X' })).toEqual({ kind: 'ox', q: 'Q', answer: 'X' })
    expect(problemIn({ ...d, kind: 'blank', material: 'a ___ b', answer: 'x' })).toEqual({ kind: 'blank', q: 'Q', material: 'a ___ b', answer: 'x' })
    expect(problemIn({ ...d, kind: 'order', choices: ['A', 'B', '', 'C'] })).toEqual({ kind: 'order', q: 'Q', choices: ['A', 'B', 'C'] })
  })
  it('빈칸이 든 코드 블록이나 문단만 가르고, 앞뒤의 글은 그대로 둔다', () => {
    expect(cutBlank('Table\n\n```sql\nSELECT ___ FROM t\n```\n\nEnd')).toEqual({ head: 'Table', pre: 'SELECT ', post: ' FROM t', tail: 'End', code: true })
    expect(cutBlank('First.\n\nA ____ is flat.')).toEqual({ head: 'First.', pre: 'A ', post: ' is flat.', tail: '', code: false })
    expect(cutBlank('No blank')).toBeNull()
  })
  it('다시 나올 날과 마지막으로 공부한 날, 결과를 짧게 적는다', () => {
    expect([0, 1, 7].map(comeBack)).toEqual(['오늘', '내일', '7일 뒤'])
    expect(['2026-12-27', '2026-12-09', '2026-10-01'].map((x) => studiedAgo(x, now))).toEqual(['3일 전', '3주 전', '3달 전'])
    expect([scoreOf([{}, {}]), scoreOf([{ right: true }, { right: false }, {}])]).toEqual(['풀지 않음', '맞음 1/3'])
  })
  it('문제만 풀어도 그 주제를 공부한 날이 된다', () => {
    expect(topicsOf([{ ...row('a', [part('A1', '끝', '2026-12-01')]), reviewed: '2026-12-20' }, row('b', [part('B1', '끝', '2026-12-10')])]).map((x) => [x.b.id, x.last])).toEqual([['a', '2026-12-20'], ['b', '2026-12-10']])
  })
})

describe('문제 화면과 옆의 대화 (명세 181 PR 4)', () => {
  const p = (id: string) => ({ id, set: 's1', q: `Q ${id}`, choices: ['Alpha', 'Beta'], answer: '2', why: 'Because.', sources: ['[[chain]]'], tries: [] })
  const data = (...ids: string[]) => ({ sets: [], problems: ids.map(p), due: [], review: [] }) as unknown as Parameters<typeof withAdded>[1]
  const book = { id: 'graphs', title: 'Graphs' }, one = p('p1') as unknown as Parameters<typeof problemText>[1]
  it('답하기 전과 정답을 보기 전에는 대화에 붙이는 글에 정답 · 풀이 · 근거가 없다 (C13)', () => {
    for (const now of [{ shown: false }, { shown: false, mine: '1', right: false }]) {
      const text = problemText(book, one, now)
      expect(text).toContain('1. Alpha\n2. Beta')
      for (const x of ['Because.', '[[chain]]', '정답: ']) expect(text).not.toContain(x)
    }
    expect(problemText(book, one, { shown: true, mine: '1', right: false })).toContain('정답: 2. Beta\n풀이: Because.')
  })
  it('바로 보낼 말은 답하기 전 · 되물은 뒤 · 풀이를 본 뒤에 다르다', () => {
    const run = solveRun(data('p1'), 'Check', [one], 's1'), says = (now: typeof run.now) => saysOf({ ...run, now }, one).map((x) => x.label)
    expect(says({ shown: false })).toEqual(['힌트', '개념 다시 보기'])
    expect(says({ shown: false, mine: '1', right: false })).toEqual(['더 쉽게', '그냥 알려줘'])
    expect(says({ shown: true, mine: '1', right: false })).toEqual(['왜 틀렸나요?', '더 쉬운 문제', '더 어려운 문제'])
    expect(says({ shown: true, mine: '2', right: true })).toEqual(['더 쉬운 문제', '더 어려운 문제'])
  })
  it('되물음은 물음 하나, 더 좁은 물음 하나, 설명의 차례로 부탁한다', () => {
    const asked = { at: '1', text: 'x' }, text = (now: object) => problemText(book, one, { shown: false, mine: '1', right: false, ...now })
    expect(text({})).toContain('짧은 물음을 하나만')
    expect(text({ asked })).toContain('더 좁은 물음')
    expect(text({ asked, tries: 1 })).toContain('정답은 study/graphs.problems.yaml#p1에 있습니다')
  })
  it('순서 문제는 섞어 보이는 차례로 대화에 붙고, 맞는 차례는 답한 뒤에만 나온다', () => {
    const order = { ...p('p9'), kind: 'order', choices: ['one', 'two', 'three'], answer: '1,2,3' } as unknown as typeof one
    expect(problemText(book, order, { shown: false })).not.toContain('- one\n- two\n- three')
    expect(problemText(book, order, { shown: true, mine: '2,1,3', right: false })).toContain('내 답: two → one → three (틀림)\n정답: one → two → three')
  })
  it('틀린 결과는 짧은 한 줄이고, 문제를 붙여 보낸 것만 그렇게 그린다', () => {
    const text = wrongLine('나선형\n모형'), attach = [{ ref: 'study/graphs.problems.yaml#p1' }]
    expect(text).toBe('「나선형 모형」 · 틀림')
    expect([isWrongLine({ text, attach }), isWrongLine({ text }), isWrongLine({ text: '왜 틀림?', attach })]).toEqual([true, false, false])
  })
  it('몇 개만 푼 묶음은 풀지 않은 첫 문제에서 이어진다', () => {
    const l = [one, { ...p('p2'), right: false, next: '2027-01-02' }, p('p3')] as unknown as (typeof one)[], run = resumeRun(data('p1', 'p2', 'p3'), 'Check', l, 's1')
    expect([run.at, run.items.map((x) => x.kind === 'problem' && x.id), run.said.map((x) => x.right)]).toEqual([1, ['p2', 'p1', 'p3'], [false]])
    expect([isPart(l), isPart([one]), isPaused(run), isPaused({ ...run, said: [] })]).toEqual([true, false, true, false])
  })
  it('푸는 동안 더한 문제는 맨 뒤에 한 번만 잇고, 다 푼 뒤에는 잇지 않는다', () => {
    const run = solveRun(data('p1'), 'Check', [one], 's1'), more = withAdded(run, data('p1', 'p2'))
    expect(more.items.map((x) => x.kind === 'problem' && x.id)).toEqual(['p1', 'p2'])
    expect(withAdded(more, data('p1', 'p2'))).toBe(more)
    const end = { ...run, at: 1 }
    expect(withAdded(end, data('p1', 'p2'))).toBe(end)
  })
  it('묶음을 푸는 주소가 오간다', () => {
    expect(parseRoute('#/library/study/graphs/solve/s1')).toEqual({ page: 'study', book: 'graphs', view: 'solve', set: 's1' })
    expect(href({ page: 'study', book: 'graphs', view: 'solve', set: 's1' })).toBe('#/library/study/graphs/solve/s1')
  })
})
