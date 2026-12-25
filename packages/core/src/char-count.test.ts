import { describe, expect, it } from 'vitest'
import { charCount, descriptionCount, parseInline } from './index.js'

describe('descriptionCount', () => {
  it('링크는 이름만 세고 주소는 세지 않는다', () => {
    expect(descriptionCount('근거는 [사슬 노트](workbench/topics/kempe/chain/note.md)')).toBe(4 + 5)
    expect(descriptionCount('[$V-E+F$](a/b.md)')).toBe(5)
  })
  it('주소에 짝 맞는 괄호가 있어도 이름만 센다 (화면이 링크로 그리는 꼴과 같다)', () => {
    const doi = '[Heawood](https://doi.org/10.1016/S0021-9800(69)80083-X)'
    expect(descriptionCount(doi)).toBe(7)
    expect(descriptionCount(`${doi} 참고`)).toBe(7 + 3)
    // 그리는 쪽과 세는 쪽이 같은 꼴을 링크로 본다
    for (const s of [doi, '[위키](https://en.wikipedia.org/wiki/A_(b))', '[c.md](a%20b/c.md)', '[가](나(다(라)))']) {
      const drawn = parseInline(s).map((p) => (p.kind === 'link' || p.kind === 'text' ? p.text : '')).join('')
      expect(descriptionCount(s)).toBe(charCount(drawn))
    }
  })
  it('링크가 아닌 괄호는 그대로 센다', () => {
    expect(descriptionCount('[가] (나)')).toBe(7)
  })
})

describe('charCount', () => {
  it('글자를 세고 줄바꿈은 세지 않는다', () => {
    expect(charCount('가나 다')).toBe(4)
    expect(charCount('a\nb')).toBe(2)
  })
  it('수식은 보이는 글자만: 명령은 한 글자, 중괄호 · ^ · _ · 빈칸 · $는 세지 않는다', () => {
    expect(charCount('CMI $I(A:C|B)$')).toBe(4 + 8)
    expect(charCount('$\\frac{\\pi}{3} c_-$')).toBe(5)
    expect(charCount('$\\alpha\\beta$')).toBe(2)
  })
  it('짝이 없는 $는 그대로 센다', () => {
    expect(charCount('$5 쿠폰')).toBe(5)
  })
})
