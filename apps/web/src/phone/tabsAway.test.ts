import { expect, it } from 'vitest'
import { tabsAway } from './tabsAway'

const at = (top: number, view = 700, full = 3000) => ({ top, full, view })

it('아래로 읽으면 숨고 위로 올리면 나타난다', () => {
  expect(tabsAway(at(200), at(260))).toBe(true)
  expect(tabsAway(at(260), at(240))).toBe(false)
})
it('조금 움직인 것과 처음 본 칸은 그대로 둔다', () => {
  expect(tabsAway(at(200), at(204))).toBeUndefined()
  expect(tabsAway(undefined, at(900))).toBeUndefined()
})
it('맨 위이거나 글이 짧으면 늘 보인다', () => {
  expect(tabsAway(at(10), at(40))).toBe(false)
  expect(tabsAway(at(70), at(90, 700, 800))).toBe(false)
})
it('대화는 맨 아래에서도 보인다. 다른 화면의 맨 아래는 그대로다', () => {
  expect(tabsAway(at(2200), at(2290), true)).toBe(false)
  expect(tabsAway(at(2200), at(2290))).toBe(true)
  expect(tabsAway(at(1000), at(1100), true)).toBe(true)
})
it('탭이 숨어 칸이 커지며 자리가 밀린 것은 위로 올린 것이 아니다', () => {
  expect(tabsAway(at(2300, 700), at(2240, 760))).toBeUndefined()
})
