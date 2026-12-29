// 공부 노트의 주소와 자리 이름 (명세 175)
import { expect, it } from 'vitest'
import { upOf } from './phone/screen'
import { href, parseRoute } from './router'
import { noteRoute, studyPlaceName } from './studyNote'

it('공부 노트의 주소는 공부 안에 있고, 읽으면 같은 자리다', () => {
  for (const [id, section] of [['kempe-chain', undefined], ['concepts/케임프 사슬', 'Proof 1']] as const) {
    const r = noteRoute(id, 'book', section)
    expect(href(r)).toMatch(/^#\/library\/study\/book\//)
    expect(parseRoute(href(r))).toEqual(r)
  }
  expect(noteRoute('x', undefined)).toEqual({ page: 'library', topic: 'x' })
  expect(upOf({ page: 'study', book: 'book', note: 'x' })).toEqual({ page: 'study', book: 'book' })
})
it('자리 이름은 공부의 이름과 몇째 장이다', () => {
  expect(studyPlaceName({ title: 'Graph', kind: '강의', no: 3 })).toBe('Graph 3회')
  expect(studyPlaceName({ title: 'Graph', kind: '책', no: 1 })).toBe('Graph 1장')
  expect(studyPlaceName({ title: 'Graph', kind: '책', no: 0 })).toBe('Graph')
})
