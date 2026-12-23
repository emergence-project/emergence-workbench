// 모아 보는 화면 (명세 123 C10): 열면 할 일만, 「모두」면 빠짐없이, 열마다 정렬
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { VerificationBlock } from '../../api/verification'
import { BlockList } from './BlockPane'
import { changedDay, filterBlocks, findPicked, FIRST_FILTER, paneBlocks, FIRST_SORT, groupBlocks, sortBlocks } from './list'
import { VerificationView } from './VerificationPage'

const block = (title: string, o: Partial<VerificationBlock>): VerificationBlock => ({ doc: 'workbench/notes/a/note.md', note: 'A', n: 0, kind: 'theorem', title, tags: [], refs: [], body: '', line: 1, state: 'none', at: 0, uses: 0, ...o })
const ALL = [
  block('Markov', { n: 0, state: 'judge', tags: ['quantum-markov-state'], at: 5, note: 'B' }),
  block('Local', { n: 1, kind: 'lemma', state: 'recheck', at: 4 }),
  block('Conjugate', { n: 2, state: 'checking', tags: ['commutator', 'entropy'], at: 9, body: '$J(A,B,C)$ changes sign' }),
  block('', { n: 3, kind: 'definition', at: 1, body: 'Let $A$ be a disk' }),
  block('Positivity', { n: 4, kind: 'lemma', state: 'counterexample', at: 3 }),
]
const names = (list: VerificationBlock[]) => list.map((b) => b.title)
const view = (blocks: VerificationBlock[], state?: string) => renderToStaticMarkup(<VerificationView data={{ blocks, tagNames: {} }} onOpen={() => {}} first={state ? { state } : {}} />)

describe('고르기와 찾기', () => {
  it('처음에는 할 일만, 「모두」면 빠짐없이 나온다', () => {
    expect(names(filterBlocks(ALL, FIRST_FILTER))).toEqual(['Markov', 'Local', 'Positivity'])
    expect(filterBlocks(ALL, { ...FIRST_FILTER, state: 'all' })).toHaveLength(ALL.length)
  })
  it('종류 · 태그 · 상태를 함께 고른다', () => {
    expect(names(filterBlocks(ALL, { ...FIRST_FILTER, kind: 'lemma', state: 'counterexample' }))).toEqual(['Positivity'])
    expect(names(filterBlocks(ALL, { ...FIRST_FILTER, tag: 'entropy', state: 'all' }))).toEqual(['Conjugate'])
  })
  it('제목 · 내용 · 태그와, 태그인 개념노트의 다른 이름으로 찾는다', () => {
    const find = (q: string) => names(filterBlocks(ALL, { ...FIRST_FILTER, state: 'all', q }, { 'quantum-markov-state': ['Quantum Markov state', '양자 마르코프 상태'] }))
    expect([find('markov'), find('changes SIGN'), find('commut'), find('마르코프 상태'), find('마르코프 없음')]).toEqual([['Markov'], ['Conjugate'], ['Conjugate'], ['Markov'], []])
  })
})

describe('범위 「모두」', () => {
  const two = [{ ...block('A', {}), rid: 'p1', project: 'One' }, { ...block('B', {}), rid: 'p2', project: 'Two' }]
  it('프로젝트 열이 붙고, 노트 경로가 같아도 다른 프로젝트면 따로 묶는다', () => {
    const html = renderToStaticMarkup(<VerificationView data={{ blocks: two, tagNames: {} }} scope="all" onScope={() => {}} onOpen={() => {}} first={{ state: 'all' }} />)
    expect(html).toContain('프로젝트')
    expect(html).toContain('Two')
    expect(groupBlocks(two, 'note').map((g) => g.name)).toEqual(['One · A', 'Two · A'])
    expect(groupBlocks(two, 'project').map((g) => g.name)).toEqual(['One', 'Two'])
  })
})

describe('묶기와 보관', () => {
  it('태그로 묶으면 태그마다 나오고, 전체 수에는 한 번만 센다', () => {
    const groups = groupBlocks(ALL, 'tag')
    expect(groups.map((g) => [g.name, g.rows.length, g.todo])).toEqual([['commutator', 1, 0], ['entropy', 1, 0], ['quantum-markov-state', 1, 1], ['', 3, 2]])
    const html = renderToStaticMarkup(<VerificationView data={{ blocks: ALL, tagNames: {} }} onOpen={() => {}} first={{ state: 'all', group: 'tag' }} />)
    expect(html).toContain('블록 5개')
    expect(html.match(/data-ui="블록 줄"/g)).toHaveLength(6)
  })
  it('이름이 같은 다른 노트는 따로 묶는다', () => {
    expect(groupBlocks([ALL[0]!, block('X', { doc: 'workbench/notes/z/note.md', note: 'B' })], 'note').map((g) => g.rows.length)).toEqual([1, 1])
  })
  it('보관한 블록은 「보관함」에서만 나오고, 할 일이 생기면 다시 나온다', () => {
    const some = [block('Old', { state: 'approved', archived: true }), block('Back', { state: 'recheck', archived: true }), block('Live', { state: 'approved' })]
    expect(names(filterBlocks(some, { ...FIRST_FILTER, state: 'all' }))).toEqual(['Back', 'Live'])
    expect(names(filterBlocks(some, FIRST_FILTER))).toEqual(['Back'])
    expect(names(filterBlocks(some, { ...FIRST_FILTER, state: 'archived' }))).toEqual(['Old', 'Back'])
  })
})

describe('오른쪽 칸', () => {
  const file = 'workbench/notes/a/note.md'
  const more = [...ALL, block('Elsewhere', { doc: 'workbench/notes/b/note.md', state: 'judge', label: 'k7m2q' })]
  it('노트를 열었으면 그 노트의 블록이 할 일부터, 아니면 프로젝트의 할 일만 나온다', () => {
    expect(names(paneBlocks(more, file))).toEqual(['Markov', 'Local', 'Positivity', 'Conjugate', ''])
    expect(names(paneBlocks(more, undefined))).toEqual(['Markov', 'Local', 'Positivity', 'Elsewhere'])
  })
  it('이름표가 있으면 자리와 노트가 바뀌어도 같은 블록을 찾고, 지운 블록 대신 그 자리의 다른 블록을 보이지 않는다', () => {
    expect(findPicked(more, { doc: file, n: 9, label: 'k7m2q' })?.title).toBe('Elsewhere')
    expect(findPicked(more, { doc: file, n: 0, label: 'zzzzz' })).toBeUndefined()
    expect(findPicked(more, { doc: file, n: 1 })?.title).toBe('Local')
    expect(findPicked(more, null)).toBeUndefined()
  })
  it('줄마다 종류 · 제목 · 상태가 있고 고른 줄이 켜진다', () => {
    const html = renderToStaticMarkup(<BlockList rows={ALL} note picked={ALL[1]} onOpen={() => {}} />)
    expect(html.match(/data-ui="블록 카드"/g)).toHaveLength(ALL.length)
    expect(html.match(/is-on/g)).toHaveLength(1)
    expect(html).toContain('<strong>Lemma</strong> · ')
    expect(html).toContain('다시 확인')
    expect(renderToStaticMarkup(<BlockList rows={[]} note onOpen={() => {}} />)).toContain('이 노트에 블록 없음')
  })
})

describe('정렬', () => {
  const by = (col: string, dir: 1 | -1 = 1) => names(sortBlocks(ALL, { col, dir }))
  it('첫 정렬은 바뀐 날이 가까운 것부터다', () => expect(names(sortBlocks(ALL, FIRST_SORT))).toEqual(['Conjugate', 'Markov', 'Local', 'Positivity', '']))
  it('종류와 상태는 정한 차례, 제목 · 태그 · 노트는 글자 차례다. 비어 있으면 거꾸로 해도 맨 끝이다', () => {
    expect(by('kind')).toEqual(['Markov', 'Conjugate', 'Local', 'Positivity', ''])
    expect(by('state')).toEqual(['Markov', 'Local', 'Positivity', 'Conjugate', ''])
    expect(by('title')).toEqual(['Conjugate', 'Local', 'Markov', 'Positivity', ''])
    expect(by('title', -1)).toEqual(['Positivity', 'Markov', 'Local', 'Conjugate', ''])
    expect(by('tag').slice(0, 2)).toEqual(['Conjugate', 'Markov'])
    expect(by('note', -1)[0]).toBe('Markov')
  })
})

describe('화면', () => {
  it('할 일의 수와 줄을 보인다', () => {
    const html = view(ALL)
    expect(html).toContain('할 일 3개')
    expect(html.match(/data-ui="블록 줄"/g)).toHaveLength(3)
    expect(view(ALL, 'all')).toContain('블록 5개')
  })
  it('할 일이 없으면 수를 비우고 「모두 보기」를 낸다. 블록이 하나도 없으면 버튼도 없다', () => {
    const html = view([ALL[2]!])
    expect(html).toContain('할 일 없음'); expect(html).toContain('모두 보기'); expect(html).not.toContain('data-ui="블록 수"')
    expect(view([], 'all')).not.toContain('모두 보기')
  })
})

it('바뀐 날은 오늘 · 어제 · 날짜로 적는다', () => {
  const now = new Date(2026, 11, 22, 0, 30), at = (y: number, m: number, d: number) => changedDay(new Date(y, m - 1, d, 23).getTime(), now)
  expect([changedDay(now.getTime(), now), at(2026, 12, 21), at(2026, 12, 20), at(2025, 12, 20)]).toEqual(['오늘', '어제', '12월 20일', '2025년 12월 20일'])
})
