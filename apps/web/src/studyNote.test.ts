// 공부 노트의 주소와 자리 이름 (명세 175)
import { expect, it } from 'vitest'
import type { StudyBook } from './api'
import { upOf } from './phone/screen'
import { href, parseRoute } from './router'
import { withOwn } from './studyModel'
import { noteRoute, studyPlaceName } from './studyNote'

it('공부 노트의 주소는 주제 안에 있고, 읽으면 같은 자리다', () => {
  // 이름이 장 번호나 주제의 다른 화면 이름과 같아도 노트다
  for (const [id, section] of [['kempe-chain', undefined], ['concepts/케임프 사슬', 'Proof 1'], ['3', undefined], ['about', undefined]] as const) {
    const r = noteRoute(id, 'book', section)
    expect(href(r)).toMatch(/^#\/library\/study\/book\/note\//)
    expect(parseRoute(href(r))).toEqual(r)
  }
  expect(parseRoute('#/library/study/book/3')).toEqual({ page: 'study', book: 'book', chapter: 3 })
  expect(noteRoute('x', undefined)).toEqual({ page: 'library', topic: 'x' })
  expect(upOf({ page: 'study', book: 'book', note: 'x' })).toEqual({ page: 'study', book: 'book' })
})
it('자리 이름은 주제의 이름과 몇째 장이고, 과목이 둘 이상이면 과목도 적는다', () => {
  expect(studyPlaceName({ title: 'Graph', no: 3 })).toBe('Graph 3장')
  expect(studyPlaceName({ title: 'Graph', no: 1, part: 2 })).toBe('Graph 2과목 1장')
  expect(studyPlaceName({ title: 'Graph', no: 0 })).toBe('Graph')
})
it('고를 수 있는 노트에 이 주제의 공부 노트를 더한다: 장에 적힌 것과 장에 없는 것', () => {
  const n = (id: string, studying?: true) => ({ id, title: id.toUpperCase(), checked: 'none' as const, missing: false, done: false, ...(studying && { studying }) })
  const book = { chapters: [{ concepts: [n('a'), n('b', true)] }, { concepts: [n('b', true)] }], loose: [{ id: 'c', title: 'C' }] } as unknown as StudyBook
  expect(withOwn(book, [{ id: 'a', title: 'A' }])).toEqual([{ id: 'a', title: 'A' }, { id: 'b', title: 'B', studying: true }, { id: 'c', title: 'C', studying: true }])
})
