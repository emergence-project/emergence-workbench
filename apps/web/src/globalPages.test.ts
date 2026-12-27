import { expect, it, vi } from 'vitest'
import { crumbsOf } from './appCrumbs'
import { GLOBAL_PAGES, globalPageOf } from './globalPages'

// 지도(sigma)는 불러올 때 WebGL을 찾는다: 여기서는 그리지 않는다
vi.mock('sigma', () => ({ default: class {} }))
vi.mock('@sigma/node-image', () => ({ createNodeImageProgram: () => class {} }))

// 12/28 피드백: 지식의 수정 검토만 왼쪽 사이드바가 없었다. 다른 화면 안의 화면(under)은 그 화면처럼 사이드바가 있어야 한다
it('다른 전역 화면 안의 화면은 그 화면에 왼쪽 사이드바가 있으면 자기도 있다', () => {
  const missing = GLOBAL_PAGES.filter((g) => g.under && globalPageOf(g.under)?.side && !g.side).map((g) => g.page)
  expect(missing).toEqual([])
})

it('개념노트 수정 검토는 지식 안의 화면이다: 레일은 지식이 켜지고 상단바는 지식 › 수정 검토', () => {
  expect(globalPageOf('review')?.under).toBe('library')
  const crumbs = crumbsOf({ route: { page: 'review', scope: 'library' }, openNote: undefined, topics: [], library: null, msOfFile: () => null, summary: null, titles: new Map() } as unknown as Parameters<typeof crumbsOf>[0])
  expect(crumbs.map((c) => c.label)).toEqual(['지식', '수정 검토'])
  expect(crumbs[0]?.to).toEqual({ page: 'library' })
})
