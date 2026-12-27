import { describe, expect, it } from 'vitest'
import { applyChanges, readChange, slideColors, slideTextName, slideTexts, stampSlides, styleTag, type SlideChange } from './slideEdit'

const DECK = `<!doctype html>
<html><head><meta name="hz:slide-selector" content=".slide"><style>.a > b { color: red }</style></head><body>
<!-- <div data-text-path="no">주석</div> -->
<section class="slide" data-note="a > b">
  <div data-text-path="0" style="font-family: &quot;Noto Sans&quot;; font-size: 24px; color: rgb(75, 85, 99)">첫 글 <b class='k'>굵게</b><sup style="font-size: calc(0.65em)">2</sup> 끝 &amp; 뒤</div>
  <div class="box"><div data-text-path='1'><div>안</div>둘째<br>줄</div></div>
  <img src="data:image/png;base64,AAAA"><p title=" data-text-path=1">보통 글</p>
</section>
<script>const s = '<div data-text-path="x">스크립트</div>'; if (1 < 2) { }</script>
<div data-text-path="2" style="color:#4b5563">셋째<script>1</script></div>
<div data-text-path="3" style='color: #FF0000'>넷째</div>
</body></html>`
const texts = slideTexts(DECK)
const apply = (...said: unknown[]) => applyChanges(DECK, texts, new Map(said.map((x) => readChange(x, texts)).filter((c): c is SlideChange => !!c).map((c) => [c.n, c])))

describe('슬라이드의 글 찾기', () => {
  it('주소가 있는 글만 찾는다: 주석 · 스크립트 · 다른 속성의 값은 아니고, 안에 스크립트가 있는 글은 뺀다', () => {
    expect(texts.map((x) => DECK.slice(x.end, x.close))).toEqual(['첫 글 <b class=\'k\'>굵게</b><sup style="font-size: calc(0.65em)">2</sup> 끝 &amp; 뒤', '<div>안</div>둘째<br>줄', '넷째'])
    expect(texts[0]?.tags.map((x) => x.name)).toEqual(['b', 'sup'])
  })
  it('닫히지 않은 글과 끝나지 않는 태그에도 멈추지 않는다', () => {
    expect(slideTexts('<div data-text-path="1">열림')).toEqual([])
    expect(slideTexts(`<div data-text-path="1${' a'.repeat(50_000)}`)).toEqual([])
  })
  it('사본에만 번호를 붙인다: 번호를 떼면 원본 그대로다', () => {
    const s = stampSlides(DECK, texts)
    expect(s).toContain('<div data-rw-n="0" data-text-path="0"')
    expect(s).toContain('<b data-rw-t="0" class=\'k\'>')
    expect(s.replace(/ data-rw-[nt]="\d+"/g, '')).toBe(DECK)
  })
})

describe('고친 글 끼우기', () => {
  it('고친 글 말고는 한 글자도 바뀌지 않고, 안의 굵게 · 위첨자 태그가 남는다', () => {
    const out = apply({ n: 0, c: ['고친 글 ', { t: 0, c: ['굵게'] }, { t: 1, c: ['3'] }, ' 끝'] })
    const at = DECK.indexOf('첫 글'), end = DECK.indexOf('</div>', at)
    expect(out).toBe(`${DECK.slice(0, at)}고친 글 <b class='k'>굵게</b><sup style="font-size: calc(0.65em)">3</sup> 끝${DECK.slice(end)}`)
  })
  it('바뀐 것이 없으면 원본 그대로다', () => {
    expect(applyChanges(DECK, texts, new Map())).toBe(DECK)
  })
  it('글은 글로만 들어간다: 태그를 적어도 태그가 되지 않는다', () => {
    expect(apply({ n: 2, c: ['<img src=x onerror=1> & "'] })).toContain('>&lt;img src=x onerror=1&gt; &amp; "</div>')
  })
  it('고른 글은 색 · 크기 · 굵기만 받는다: 다른 꼴의 값은 버린다', () => {
    expect(apply({ n: 2, c: ['넷', { s: { color: 'rgb(1, 2, 3)', size: 30, bold: true }, c: ['째'] }] })).toContain('넷<span style="color: rgb(1, 2, 3); font-size: 30px; font-weight: 700">째</span></div>')
    expect(apply({ n: 2, c: [{ s: { color: 'red;background:url(x)', size: 9999, bold: 'x', position: 'fixed' }, c: ['넷째'] }] })).toBe(DECK)
  })
  it('글 전체의 모양은 그 글의 style에서 그 값만 바꾼다', () => {
    const out = apply({ n: 0, s: { color: 'rgb(9, 9, 9)', size: 26, bold: true }, c: ['글'] })
    expect(out).toContain('style="font-family: &quot;Noto Sans&quot;; font-size: 26px; color: rgb(9, 9, 9); font-weight: 700">글</div>')
  })
  it('원본에 없는 글 · 태그를 가리키는 말과 너무 긴 말은 버린다', () => {
    for (const bad of [null, 'x', { n: 9, c: [] }, { n: -1, c: [] }, { n: 0.5, c: [] }, { n: 0, c: [{ t: 7, c: [] }] }, { n: 0, c: 'x' }, { n: 0, c: ['a'.repeat(300_000)] }, { n: 0, c: [{ html: '<b>' }] }]) expect(readChange(bad, texts)).toBeNull()
  })
  it('줄바꿈과 원본의 빈 태그', () => {
    expect(apply({ n: 1, c: [{ t: 0, c: ['안'] }, '둘', { br: 1 }, '째', { t: 1, c: [] }, '줄'] })).toContain('<div>안</div>둘<br>째<br>줄</div>')
  })
})

describe('여는 태그의 style', () => {
  it('없으면 더하고, 있으면 그 값만 바꾼다. 이름이 비슷한 속성은 그대로다', () => {
    expect(styleTag('<b>', { bold: false })).toBe('<b style="font-weight: 400">')
    expect(styleTag('<b data-style="color:x" style=\'background-color: red;color :blue\'>', { color: 'rgb(1, 1, 1)' })).toBe('<b data-style="color:x" style=\'background-color: red;color :rgb(1, 1, 1)\'>')
    expect(styleTag('<b style="font-family: &quot;A&quot;">', { size: 12 })).toBe('<b style="font-family: &quot;A&quot;; font-size: 12px">')
    expect(styleTag('<b title=\' style="x"\'>', { size: 12 })).toBe('<b title=\' style="x"\' style="font-size: 12px">')
  })
})

it('색은 이 슬라이드의 글이 쓰는 것에서 많이 쓴 차례로 (비슷한 색은 하나로)', () => {
  const h = '<i data-text-path="1" style="color: rgb(10, 10, 10)">a</i><i data-text-path="2" style="color:#ff0000">b</i><i data-text-path="3" style="color:#ff0102">b</i><i data-text-path="4" style="background-color: #00ff00">b</i>'
  expect(slideColors(h, slideTexts(h))).toEqual(['rgb(10, 10, 10)', 'rgb(255, 0, 0)'])
})
it('판의 한 줄에는 고치기 전의 글을 적는다', () => {
  expect(slideTextName(DECK, texts[0]!)).toBe('첫 글 굵게2 끝 & 뒤')
})
