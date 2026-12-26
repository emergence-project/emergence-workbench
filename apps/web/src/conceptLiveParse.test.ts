import { describe, expect, it } from 'vitest'
import { findCites, findMath, findWikiLinks, slashQuery, spanIndex } from './conceptLiveParse'

describe('개념노트 편집기 자리 찾기', () => {
  it('수식: 블록과 줄 안, 글자 달러와 코드는 빼고', () => {
    const t = 'a $x^2$ b\n$$\nI(A:C|B)=0\n$$\nprice \\$5 and $ 6 $ `$no$`'
    const code = t.indexOf('`$no$`')
    const m = findMath(t, [[code, code + 6]])
    expect(m.map((s) => [s.tex, s.block])).toEqual([['x^2', false], ['I(A:C|B)=0', true]])
    expect(t.slice(m[1]!.from, m[1]!.to)).toBe('$$\nI(A:C|B)=0\n$$')
  })
  it('닫히지 않은 수식은 수식이 아니다', () => {
    expect(findMath('only $x here\nand $$ open')).toEqual([])
  })
  it('[[링크]]: 다른 이름과 절, 그림 끼우기는 빼고', () => {
    expect(findWikiLinks('see [[Kempe recoloring]], [[PG|plane graph]], [[EF#정의]] ![[fig.png]]').map((l) => [l.target, l.label]))
      .toEqual([['Kempe recoloring', 'Kempe recoloring'], ['PG', 'plane graph'], ['EF#정의', 'EF']])
  })
  it('[@인용]', () => {
    const t = 'x [@a2020] and [@b; @c].'
    expect(findCites(t).map((c) => t.slice(c.from, c.to))).toEqual(['[@a2020]', '[@b; @c]'])
  })
  it('"/" 명령은 줄 머리나 빈칸 뒤에서만', () => {
    expect(slashQuery('/')).toBe('')
    expect(slashQuery('text /정')).toBe('정')
    expect(slashQuery('a/b')).toBeNull()
    expect(slashQuery('http://x')).toBeNull()
  })
})

describe('겹치는 자리 찾기', () => {
  it('모든 자리를 하나씩 훑은 것과 답이 같다 (겹치거나 품은 자리, 길이 0도)', () => {
    let seed = 7
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n }
    for (let round = 0; round < 60; round++) {
      const spans = Array.from({ length: rnd(8) }, () => { const from = rnd(30); return { from, to: from + rnd(9) } }), index = spanIndex(spans)
      for (let from = 0; from < 32; from++) {
        expect(index.at(from)).toBe(spans.some((s) => from >= s.from && from < s.to))
        for (let to = from; to < 34; to++) {
          expect(index.overlaps(from, to)).toBe(spans.some((s) => from < s.to && to > s.from))
          expect(index.holds(from, to)).toBe(spans.some((s) => from >= s.from && to <= s.to))
        }
      }
    }
  })
})
