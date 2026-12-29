import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { DocMovePlaces, TopicMovePlan } from './api'
import { TopicPlanView, topicRows, TopicRoute } from './MoveTopic'

const places: DocMovePlaces = {
  tasks: [],
  here: { rid: 'p', group: 'kempe' }, library: null,
  projects: [
    { rid: 'p', title: '예제 프로젝트', notes: 4, loose: 1, topics: [{ id: 'kempe', title: 'Kempe 사슬', notes: 2 }, { id: 'planar', title: '평면 그래프', notes: 1 }] },
    { rid: 'q', title: '센서', notes: 3, loose: 0, topics: [{ id: 'wire', title: '시험 배선', notes: 3 }] },
  ],
}
const plan = (x: Partial<TopicMovePlan>): TopicMovePlan => ({ plan: 'x', links: [], pictures: [], records: 0, breaks: [], notes: 2, blocked: [], stays: { tasks: 0, notes: [] }, ...x })
const draw = (p: TopicMovePlan | null, group: string | null = null) => renderToStaticMarkup(<TopicPlanView places={places} to={{ rid: 'q', group }} plan={p} />)

describe('주제 옮기기 창 (12/29 안 가)', () => {
  it('프로젝트는 새 주제로, 그 아래 주제는 「…에 합치기」다. 지금 프로젝트의 주제는 보이지 않는다', () => {
    expect(topicRows(places).map((r) => [r.title, r.meta])).toEqual([['예제 프로젝트', '새 주제로'], ['센서', '새 주제로'], ['「시험 배선」에 합치기', '노트 3']])
    expect(topicRows(places, '배선').map((r) => r.key)).toEqual(['p:q', 't:q:wire'])
  })
  it('맨 위에 새 주제가 되는지, 어느 주제에 합쳐 노트가 몇이 되는지 보인다', () => {
    const route = (group: string | null) => renderToStaticMarkup(<TopicRoute places={places} to={{ rid: 'q', group }} title="Kempe 사슬" notes={2} />).split('mv-arrow')
    expect(route(null)[0]).toContain('주제 「Kempe 사슬」 · 노트 2')
    expect(route(null)[1]).toContain('새 주제 「Kempe 사슬」 · 노트 2')
    expect(route('wire')[1]).toContain('주제 「시험 배선」 · 노트 3 → 5')
  })
  it('먼저 풀어야 할 노트와 까닭, 함께 옮기는 것, 남는 것을 보인다', () => {
    const html = draw(plan({
      blocked: [{ rid: 'p', doc: 'a', title: '잠근 노트', why: 'locked', message: 'x' }, { rid: 'p', doc: 'b', title: '고친 노트', why: 'edits', message: 'x' }, { rid: 'p', doc: 'c', title: '겹친 노트', why: 'other', message: '같은 이름의 노트가 있습니다' }],
      pictures: [{ name: 'a.svg', copy: true }, { name: 'b.svg', copy: false }], records: 3, stays: { tasks: 2, notes: ['방전 규칙'] },
    }))
    for (const s of ['먼저 풀어야 할 노트<span class="muted">3</span>', '잠긴 노트', '검토하지 않은 에이전트 고침', '같은 이름의 노트가 있습니다', '주제의 이름 · 설명 · 카드도', '그림 2', '1개는 다른 노트도 써서 복사', '기록 3', '예제 프로젝트에 남는 것', '이 주제의 작업 2', '방전 규칙']) expect(html).toContain(s)
  })
  it('합치면 이름 · 설명 · 카드가 없어진다고 알리고, 옮기지 못하면 까닭만 보인다', () => {
    expect(draw(plan({}), 'wire')).toContain('주제의 이름 · 설명 · 카드는 없어짐')
    const html = draw(plan({ refuse: '같은 이름의 주제가 이미 있습니다' }))
    expect(html).toContain('같은 이름의 주제가 이미 있습니다')
    expect(html).not.toContain('함께 옮기는 것')
  })
})
