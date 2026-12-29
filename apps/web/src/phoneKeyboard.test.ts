import { describe, expect, it } from 'vitest'
import { keyboardHeight } from './phoneKeyboard'

const view = (height: number, offsetTop = 0, scale = 1) => ({ height, offsetTop, scale })
describe('자판이 가린 높이', () => {
  it('보이는 창이 크게 줄면 그만큼이 자판이다', () => expect(keyboardHeight(844, view(508))).toBe(336))
  it('브라우저가 화면을 밀어 올렸으면 남은 만큼만', () => expect(keyboardHeight(844, view(508, 100))).toBe(236))
  it('끝까지 밀어 올렸으면 0', () => expect(keyboardHeight(844, view(508, 336))).toBe(0))
  it('주소 막대만큼의 차이와 두 손가락 확대는 자판이 아니다', () => {
    expect(keyboardHeight(844, view(760))).toBe(0)
    expect(keyboardHeight(844, view(422, 0, 2))).toBe(0)
  })
})
