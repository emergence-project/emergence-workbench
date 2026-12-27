import { describe, expect, it } from 'vitest'
import { linesOf, placeKey, shownHas } from './suggestionText'

describe('제안이 고치자는 문단 찾기', () => {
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
  it('앞머리에 인용 · 링크 · 각주 · 코드가 낀 문단도 찾는다 (12/27: 표시가 본문 맨 위로 갔다)', () => {
    const key = placeKey('다시 칠한 색칠은 [@heawood1890]에서 [[Kempe chain|사슬]]로, 코드 `a/b.py`와 ^[각주다] [표](x.md)로 보인다.')
    expect(shownHas('다시 칠한 색칠은 [2]에서 사슬로, 코드 b.py와 1 표로 보인다.', key)).toBe(true)
    expect(shownHas('다른 색칠은 [2]에서', key)).toBe(false)
  })
  it('앞머리에 수식이 낀 문단은 수식 앞뒤의 글이 차례대로 있으면 찾는다', () => {
    const key = placeKey('It is monotone, $\\chi(H) \\le \\chi(G)$ for subgraphs, and equals one.')
    // 그려진 글에는 수식의 글자(KaTeX)가 사이에 든다
    expect(shownHas('It is monotone, χ(H)≤χ(G)\\chi(H) \\le \\chi(G) for subgraphs, and equals one.', key)).toBe(true)
    expect(shownHas('for subgraphs it is fine. It is monotone, though.', key)).toBe(false)
  })
})

describe('원문에서 그 문단의 줄', () => {
  const tex = '\\section{가}\n\n첫 문단.\n둘째 줄.\n\n끝 문단.\n'
  it('여러 줄이면 첫 줄부터 끝 줄까지, 없거나 빈 글이면 null', () => {
    expect(linesOf(tex, '첫 문단.\n둘째 줄.')).toEqual({ from: 3, to: 4 })
    expect(linesOf(tex, '\n끝 문단.\n')).toEqual({ from: 6, to: 6 })
    expect(linesOf(tex, '다른 글')).toBeNull()
    expect(linesOf(tex, '')).toBeNull()
  })
})
