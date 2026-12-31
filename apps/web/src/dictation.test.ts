import { expect, it } from 'vitest'
import { reviewedEdit, unitChoice, voiceChoices } from './dictation'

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

it('같은 인식 결과가 두 번 도착해도 첫 삽입 뒤에는 원래 대상이 아니다', () => {
  const first = reviewedEdit(target, target, '80 ns')
  expect(first?.value).toBe('앞80 ns뒤')
  expect(reviewedEdit(target, { ...target, initial: first!.value }, '80 ns')).toBeNull()
})

it('단위 제안은 같은 숫자의 해당 위치만 바꾼다', () => {
  expect(unitChoice('앞 80nm초 뒤', '앞 80 ns 뒤')).toEqual({ from:'80nm초', to:'80 ns', start:2 })
  expect(unitChoice('80nm초 80nm초', '80nm초 80 ns')?.start).toBe(6)
  expect(unitChoice('80nm초', '81 ns')).toBeNull()
  expect(unitChoice('80nm초과', '80 ns과')).toBeNull()
  expect(unitChoice('80nm초')).toBeNull()
})

it('실제 발화에서 틀린 두 표기는 원문을 유지하고 선택지만 제공한다', () => {
  const source = '반경은 육점호 마이크로미터이고 대기시간은 3.2μ초입니다.'
  const choices = voiceChoices(source)
  expect(choices.map(c => [source.slice(c.start, c.start + c.from.length), c.to])).toEqual([['육점호','6.5'],['μ초','μs']])
  expect(voiceChoices('육 점 호, 3.2 µ 초로')).toHaveLength(2)
  expect(voiceChoices('육점호선 3.2μ초과 6.5 μm 12 MHz 3.2 μs')).toEqual([])
})
