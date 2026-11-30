import { describe, expect, it } from 'vitest'
import { mostlyRewritten, placeKey, shownHas } from './suggestionText'

describe('제안 카드를 둘 문단 찾기', () => {
  it('Markdown 기호와 빈칸을 빼고 앞 24자로 견준다', () => {
    const key = placeKey('**Kempe** 사슬을 바꾸면 색 하나가 남는다. 그래서 다섯 색이면 된다.')
    expect(key).toBe('Kempe사슬을바꾸면색하나가남는다.그래서다섯')
    expect(shownHas('Kempe 사슬을 바꾸면 색 하나가 남는다. 그래서 다섯 색이면 된다.', key)).toBe(true)
    expect(shownHas('다른 문단입니다.', key)).toBe(false)
  })
  it('대충 적은 글의 기호(=> · -)가 그려진 글에 남아도 그 문단을 찾는다', () => {
    const key = placeKey('planar => 5 colors enough. take out a low-degree v, color the rest')
    expect(shownHas('planar => 5 colors enough. take out a low-degree v, color the rest', key)).toBe(true)
  })
  it('수식은 빼고 견주고, 글자가 없으면 찾지 않는다', () => {
    expect(placeKey('$x^2$ 는 양수')).toBe('는양수')
    expect(placeKey('$$\nx\n$$')).toBe('')
    expect(shownHas('무엇이든', '')).toBe(false)
  })
})

describe('제안의 글을 겹쳐 칠할지 따로 보일지', () => {
  it('낱말 몇 개만 바꾼 제안은 겹쳐 칠한다', () => {
    expect(mostlyRewritten('the plateau appears at one third of the saturation', 'the plateau appears at 1/3 of the saturation')).toBe(false)
  })
  it('같은 낱말이 절반도 안 되는 새로 쓴 글은 따로 보인다', () => {
    expect(mostlyRewritten('평면이면 5색으로 충분함. 차수 낮은 v 빼고 칠한 다음 Kempe로 바꿔서 다시 넣으면 됨', 'Every planar graph is 5-colorable: remove a vertex $v$ of degree at most five.')).toBe(true)
  })
  it('지우자는 제안처럼 한쪽이 비면 겹쳐 칠하는 쪽이다', () => {
    expect(mostlyRewritten('지울 문단.', '')).toBe(false)
    expect(mostlyRewritten('', '새 문단.')).toBe(false)
  })
})
