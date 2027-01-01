import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { DocMovePlaces, DocMovePlan } from './api'
import { libraryRows, MovePlanView, MoveRoute, originalRows, projectRows, studyRows } from './MoveNote'

const places: DocMovePlaces = {
  tasks: [],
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
    for (const s of ['링크를 고칠 노트<span class="muted">2</span>', 'Graph coloring', '목록 색칠', 'k4.svg', '다른 노트도 써서 복사', '노트에 단 기록 2', 'Euler formula', '잠긴 노트라 고치지 않음']) expect(html).toContain(s)
  })
  it('옮기지 못하면 까닭만 보인다', () => {
    const html = draw(plan({ refuse: '같은 이름의 노트가 있습니다', records: 2 }))
    expect(html).toContain('같은 이름의 노트가 있습니다')
    expect(html).not.toContain('함께 옮기는 것')
  })
  it('같은 곳 안에서는 주제나 분류만 바뀐다고 알린다', () => {
    const within = (rid: string) => renderToStaticMarkup(<MovePlanView places={{ ...places, here: { rid, group: null } }} to={{ rid, group: 'x' }} plan={plan({})} />)
    expect(within('p')).toContain('주제만')
    expect(within('_library')).toContain('분류만')
  })
  it('맨 위에 어디의 무슨 노트가 어디의 무슨 노트가 되는지 두 방향 모두 보인다', () => {
    const route = (from: string, to: string | null) => renderToStaticMarkup(<MoveRoute title="노트" places={{ ...places, here: { rid: from, group: null } }} to={to ? { rid: to, group: null } : null} />).split('mv-arrow')
    const [now, after] = route('p', '_library')
    expect(now).toContain('예제 프로젝트 › 주제 없음')
    expect(now).toContain('연구노트 · 노트')
    expect(after).toContain('지식 라이브러리 › 분류 없음')
    expect(after).toContain('개념노트 · 노트')
    expect(route('_library', 'p')[1]).toContain('연구노트 · 노트')
    expect(route('_library', null)[1]).toContain('아래에서 옮길 곳을 고르세요')
  })
  it('공부 노트는 공부와 장에서 ✓ 개념노트가 되고, 장의 목록에 남는다고 알린다 (명세 175)', () => {
    const at: DocMovePlaces = { ...places, here: { rid: '_library', group: null, study: 'g' }, study: [{ id: 'g', title: 'Graph book', no: 3, part: 2 }] }, to = { rid: '_library', group: 'math' }
    const [now, after] = renderToStaticMarkup(<MoveRoute title="노트" places={at} to={to} />).split('mv-arrow')
    expect(now).toContain('공부 › Graph book 2과목 3장')
    expect(now).toContain('공부 노트 · 노트')
    expect(after).toContain('✓ 개념노트 · 노트')
    const html = renderToStaticMarkup(<MovePlanView places={at} to={to} plan={plan({})} />)
    expect(html).toContain('제안으로 옵니다')
    expect(html).toContain('Graph book 2과목 3장의 목록에 그대로 남고')
    expect(studyRows(at)).toEqual([expect.objectContaining({ title: 'Graph book', meta: '2과목 3장', to: { rid: '_library', group: null, study: 'g' } })])
    expect(studyRows(at, 'zzz')).toEqual([])
    expect(studyRows(places)).toEqual([])
  })
  it('사본은 원래 개념노트가 맨 위의 줄이고, 그 노트에 반영된다고 알린다 (명세 175)', () => {
    const at: DocMovePlaces = { ...places, here: { rid: '_library', group: null, study: 'g' }, study: [{ id: 'g', title: 'Graph book', no: 3 }], original: { doc: 'planar', title: 'Planar graph', group: 'math' } }
    const [row] = originalRows(at), to = row!.to
    expect(row).toMatchObject({ title: 'Planar graph', to: { rid: '_library', group: null, onto: 'planar' } })
    expect([...originalRows(at, 'colour'), ...originalRows(places)]).toEqual([])
    const after = renderToStaticMarkup(<MoveRoute title="Planar graph" places={at} to={to} />).split('mv-arrow')[1]
    expect(after).toContain('지식 라이브러리 › Mathematics')
    expect(after).toContain('✓ 개념노트 · Planar graph')
    const html = renderToStaticMarkup(<MovePlanView places={at} to={to} plan={plan({})} />)
    expect(html).toContain('사본은 휴지통으로 갑니다')
    expect(html).not.toContain('목록에 그대로 남고')
    // 반영하면 없어지는 블록을 쓰는 노트
    const lost = renderToStaticMarkup(<MovePlanView places={at} to={to} plan={plan({ breaks: [{ rid: 'p', doc: 'm', title: 'Memo', why: 'block' }] })} />)
    for (const s of ['끊기는 링크<span class="muted">1</span>', 'Memo', '블록이 보이지 않음']) expect(lost).toContain(s)
  })
})
