// 본문 찾기로 연 줄의 자리 (명세 87 PR 3)
import { describe, expect, it } from 'vitest'
import { textRevealAnchor } from './textReveal'

describe('본문 찾기로 연 줄의 자리', () => {
  const source = '---\ntitle: T\n---\n# Talk\n\nAlpha line.\n- Discharging rule for the Kempe chain.\n'
  it('그 줄의 찾는 말을 대소문자 없이 가리킨다', () => {
    expect(textRevealAnchor(source, 7, 'kempe')).toMatchObject({ quote: 'Kempe', line: 7 })
  })
  it('말이 그 줄에 그대로 없으면 머리표를 뺀 줄 전체', () => {
    expect(textRevealAnchor(source, 7, 'kémpe')).toMatchObject({ quote: 'Discharging rule for the Kempe chain.', line: 7 })
    expect(textRevealAnchor(source, 4, 'nothing')).toMatchObject({ quote: 'Talk', line: 4 })
  })
  it('없는 줄이나 빈 줄은 null', () => {
    expect(textRevealAnchor(source, 99, 'a')).toBeNull()
    expect(textRevealAnchor(source, 5, 'a')).toBeNull()
  })
})
