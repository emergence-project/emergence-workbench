import { expect, it } from 'vitest'
import { recentProjects } from './recentProjects'

const list = [{ id: 'a', state: 'active' }, { id: 'b', state: 'paused' }, { id: 'c', state: 'active' }, { id: 'd', state: 'active' }]
const ids = (opened: string[], n = 3) => recentProjects(list, opened, n).map((r) => r.id)

it('최근에 연 것이 먼저이고, 모자라면 진행 중인 것으로 채운다', () => {
  expect(ids([])).toEqual(['a', 'c', 'd'])
  expect(ids(['d'])).toEqual(['d', 'a', 'c'])
  expect(ids(['d', 'c', 'a'], 2)).toEqual(['d', 'c'])
})
it('멈춘 것도 열었으면 보이고, 없어진 프로젝트와 라이브러리는 빠진다', () => {
  expect(ids(['_library', 'gone', 'b'])).toEqual(['b', 'a', 'c'])
})
