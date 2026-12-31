import { expect, it } from 'vitest'
import { inlineEdit, reviewedEdit, unitChoice } from './dictation'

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

it('같은 자리에서 고친 전체 글은 앞뒤를 중복하지 않는다', () => {
  const current = inlineEdit(target, target, '앞80 ns뒤', 6)
  expect(current).toEqual({ value:'앞80 ns뒤', start:6, end:6 })
  expect(inlineEdit(target, { ...target, initial: current!.value }, current!.value, 6)).toBeNull()
  expect(inlineEdit(target, { ...target, route:'#/agent/2' }, '다른 글', 0)).toBeNull()
  expect(inlineEdit(target, target, '글', 2)).toBeNull()
})

it('단위 제안은 같은 숫자의 해당 위치만 바꾼다', () => {
  expect(unitChoice('앞 80nm초 뒤', '앞 80 ns 뒤')).toEqual({ from:'80nm초', to:'80 ns', start:2 })
  expect(unitChoice('80nm초 80nm초', '80nm초 80 ns')?.start).toBe(6)
  expect(unitChoice('80nm초', '81 ns')).toBeNull()
  expect(unitChoice('80nm초과', '80 ns과')).toBeNull()
  expect(unitChoice('80nm초')).toBeNull()
})
