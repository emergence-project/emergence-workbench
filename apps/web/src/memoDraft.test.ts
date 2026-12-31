import { expect, it } from 'vitest'
import { keepMemoDraft, memoDrafts, memoMoved } from './useMemos'

it('고치다 만 메모는 고치기 시작한 때의 글을 함께 남겨, 그사이 바뀐 것을 안다', () => {
  keepMemoDraft('m1', '내 글', '처음 글')
  expect(memoDrafts.get('m1')).toEqual({ text: '내 글', from: '처음 글' })
  const moved = (now: string, text = '내 글', from: string | undefined = '처음 글') => memoMoved({ text: now }, text, from)
  expect(moved('처음 글')).toBe(false)
  expect(moved('다른 곳의 글')).toBe(true)
  expect(moved('내 글')).toBe(false)
  expect(memoMoved({ text: '다른 곳의 글' }, '내 글', undefined)).toBe(false) // 옛 초안은 시작한 때를 모른다
  keepMemoDraft('m1', ' ')
  expect(memoDrafts.get('m1')).toBeUndefined()
})
