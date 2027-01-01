import { describe, expect, it } from 'vitest'
import { keyboardPlace } from './phoneKeyboard'

const view = (height: number, offsetTop = 0, scale = 1) => ({ height, offsetTop, scale })
describe('자판이 가린 자리', () => {
  it('보이는 창이 크게 줄면 그만큼이 자판이다', () => expect(keyboardPlace(844, view(508))).toEqual({ top: 0, bottom: 336 }))
  it('브라우저가 화면을 밀어 올렸으면 위로 나간 만큼과 남은 만큼으로 나눈다', () => {
    expect(keyboardPlace(844, view(508, 100))).toEqual({ top: 100, bottom: 236 })
    expect(keyboardPlace(844, view(508, 336))).toEqual({ top: 336, bottom: 0 })
  })
  it('주소 막대만큼의 차이와 두 손가락 확대는 자판이 아니다', () => {
    expect(keyboardPlace(844, view(760))).toBeNull()
    expect(keyboardPlace(844, view(422, 0, 2))).toBeNull()
  })
  it('자판을 연 채 확대해도 자판의 높이는 그대로이고, 옮겨 보는 자리를 따라가지 않는다', () => {
    expect(keyboardPlace(844, view(254, 0, 2))).toEqual({ top: 0, bottom: 336 })
    expect(keyboardPlace(844, view(254, 400, 2))).toEqual({ top: 0, bottom: 336 })
  })
})
