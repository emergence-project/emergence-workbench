import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { DocMovePlaces, DocMovePlan } from './api'
import { becomes, libraryRows, MovePlanView, projectRows } from './MoveNote'

const places: DocMovePlaces = {
  here: { rid: '_library', group: 'math/graph' },
  projects: [
    { rid: 'p', title: '예제 프로젝트', notes: 4, loose: 1, topics: [{ id: 'kempe', title: 'Kempe 사슬', notes: 2 }, { id: 'planar', title: '평면 그래프', notes: 1 }] },
    { rid: 'q', title: '센서', notes: 0, loose: 0, topics: [] },
  ],
  library: { enabled: true, notes: 3, loose: 1, subjects: [{ id: 'math/graph', title: 'Graph Theory', parent: 'math', notes: 1 }, { id: 'math', title: 'Mathematics', notes: 2 }] },
}
const lines = (rows: { title: string; depth: number }[]) => rows.map((r) => `${'-'.repeat(r.depth)}${r.title}`)
const plan = (x: Partial<DocMovePlan>): DocMovePlan => ({ plan: 'x', links: [], pictures: [], records: 0, breaks: [], ...x })
const draw = (p: DocMovePlan | null) => renderToStaticMarkup(<MovePlanView places={places} to={{ rid: 'p', group: 'kempe' }} plan={p} />)

describe('노트 옮기기 창 (12/28 안 B)', () => {
  it('프로젝트 아래에 주제와 「주제 없음」, 라이브러리는 분류 나무 순서로 보인다', () => {
    expect(lines(projectRows(places))).toEqual(['예제 프로젝트', '-Kempe 사슬', '-평면 그래프', '-주제 없음', '센서'])
    expect(lines(libraryRows(places))).toEqual(['Mathematics', '-Graph Theory', '분류 없음'])
    expect(lines(libraryRows({ ...places, library: { enabled: false, notes: 3, loose: 3, subjects: [] } }))).toEqual(['지식 라이브러리'])
    expect(libraryRows({ ...places, library: null })).toEqual([])
  })
  it('찾기: 주제가 맞으면 그 프로젝트와 함께, 프로젝트가 맞으면 주제를 모두 보인다', () => {
    expect(lines(projectRows(places, 'kempe'))).toEqual(['예제 프로젝트', '-Kempe 사슬'])
    expect(lines(projectRows(places, '예제'))).toHaveLength(4)
    expect(lines(libraryRows(places, 'graph'))).toEqual(['-Graph Theory'])
  })
  it('고칠 노트를 곳마다 묶고, 함께 옮기는 것과 끊기는 링크의 까닭을 보인다', () => {
    const html = draw(plan({
      links: [{ rid: '_library', doc: 'a', title: 'Graph coloring' }, { rid: 'p', doc: 'b', title: '목록 색칠' }],
      pictures: [{ name: 'k4.svg', copy: true }], records: 2, breaks: [{ rid: '_library', doc: 'c', title: 'Euler formula', why: 'locked' }],
    }))
    for (const s of ['Kempe 사슬', '개념노트가 이 프로젝트의 연구노트가 됩니다', '링크를 고칠 노트<span class="muted">2</span>', 'Graph coloring', '목록 색칠', 'k4.svg', '다른 노트도 써서 복사', '노트에 단 기록 2', 'Euler formula', '잠긴 노트라 고치지 않음']) expect(html).toContain(s)
  })
  it('옮기지 못하면 까닭만 보인다', () => {
    const html = draw(plan({ refuse: '같은 이름의 노트가 있습니다', records: 2 }))
    expect(html).toContain('같은 이름의 노트가 있습니다')
    expect(html).not.toContain('함께 옮기는 것')
  })
  it('같은 곳 안에서는 주제나 분류만 바뀐다고 알린다', () => {
    expect(becomes('p', 'p')).toContain('주제만')
    expect(becomes('_library', '_library')).toContain('분류만')
    expect(becomes('p', '_library')).toContain('개념노트가 됩니다')
  })
})
