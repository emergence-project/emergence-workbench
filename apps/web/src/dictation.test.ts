import { expect, it } from 'vitest'
import { reviewedEdit } from './dictation'

const target = { keep: 'draft', route: '#/agent/1', initial: '앞뒤', at: 1 }
it('한글 사이의 확정문만 넣고 다음 커서를 계산한다', () => {
  expect(reviewedEdit(target, target, '3.2 μs')).toEqual({ value: '앞3.2 μs뒤', start: 7, end: 7 })
})
it.each([{keep:'other'}, {route:'#/agent/2'}, {initial:'다른 글'}])('대상 변경 시 초안을 보존한다 %o', change => {
  expect(reviewedEdit(target, {...target,...change}, '교정')).toBeNull()
})
it.each([-1, 3, 0.5])('잘못된 커서 %i', at => {
  expect(reviewedEdit({...target,at},target,'교정')).toBeNull()
})
it('빈 결과는 무시한다', () => expect(reviewedEdit(target,target,' ')).toBeNull())
