import { describe, expect, it } from 'vitest'
import { addToDeck, applyChanges, editDeck, readChange, readDeck, readMove, removeBox, scanSlides, slideColors, slideTextName, slideTexts, stampSlides, styleTag, type SlideChange } from './slideEdit'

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

describe('상자 옮기기와 장 더하기 (12/28)', () => {
  const { boxes } = scanSlides(DECK)
  const b = (part: string) => boxes.findIndex((x) => DECK.slice(x.start, x.end).includes(part))
  const deck = (html: string, flow = false) => { const all = scanSlides(html).boxes; return readDeck(all.flatMap((x, i) => (/class="slide"/.test(html.slice(x.start, x.end)) ? [{ b: i, flow, w: 1280 }] : [])), html, all)! }

  it('상자는 글 · 그림 · 바깥 상자다. 글 속의 태그, 스크립트 · 주석 속의 글, 쪽의 머리는 아니다', () => {
    expect(boxes.map((x) => x.name)).toEqual(['section', 'div', 'div', 'div', 'img', 'p', 'div', 'div'])
    expect(scanSlides('<body><svg><g><path/></g></svg><p>a</p></body>').boxes.map((x) => x.name)).toEqual(['svg', 'p'])
    const s = stampSlides(DECK, texts, boxes)
    expect(s).toContain('<div data-rw-b="1" data-rw-n="0" data-text-path="0"')
    expect(s.replace(/ data-rw-[ntb]="\d+"/g, '')).toBe(DECK)
  })
  it('옮긴 상자는 translate만 바뀌고, 같은 글을 고친 것과 함께 들어간다', () => {
    const img = b('<img'), first = b('data-text-path="0"')
    const moves = new Map([img, first].map((n) => [n, readMove({ b: n, x: 10.4, y: -3, same: false }, boxes)!]))
    const change = readChange({ n: 0, c: ['새 글'] }, texts)!
    const out = applyChanges(DECK, texts, new Map([[0, change]]), boxes, moves)
    expect(out).toContain('<img src="data:image/png;base64,AAAA" style="translate: 10px -3px">')
    expect(out).toContain('color: rgb(75, 85, 99); translate: 10px -3px">새 글</div>')
    expect(applyChanges(out, slideTexts(out), new Map(), scanSlides(out).boxes, new Map([[img, { b: img, x: 1, y: 2, same: false }]]))).toContain('AAAA" style="translate: 1px 2px">')
  })
  it('틀의 말을 믿지 않는다: 없는 상자 · 숫자가 아닌 자리 · 어긋난 장은 받지 않는다', () => {
    for (const m of [null, { b: 99, x: 0, y: 0 }, { b: 0, x: '1px;color:red', y: 0 }, { b: 0, x: Infinity, y: 0 }, { b: 0, x: 1e9, y: 0 }]) expect(readMove(m, boxes)).toBeNull()
    for (const d of [[], 'x', [{ b: -1 }], [{ b: 0 }, { b: 1 }], [{ b: 1 }, { b: 0 }]]) expect(readDeck(d, DECK, boxes)).toBeNull()
  })
  const TWO = '<body>\n<section class="slide" id="a"><h1 data-text-path="0">하나</h1><section>안</section></section>\n<section class="slide" id="b">둘</section>\n</body>'
  it('새 장은 보던 장 뒤에, 옆 장의 태그와 겹치지 않는 id로 들어가고 제목을 바로 고친다', () => {
    const r = addToDeck(TWO, deck(TWO), 1, 'slide', 'rgb(1, 2, 3)')!
    expect(r.at).toBe(2)
    expect(r.html).toContain('</section></section>\n<section class="slide" id="slide-1">\n<div data-text-path="title"')
    expect(r.html).toContain('color: rgb(1, 2, 3)')
    expect(slideTexts(r.html).find((x) => x.start === r.enter)).toBeTruthy()
    expect(deck(r.html)).toHaveLength(3)
  })
  it('복제 · 삭제는 그 장만 바꾸고, 마지막 장은 지우지 않는다', () => {
    const copy = addToDeck(TWO, deck(TWO), 1, 'copy', undefined)!
    expect(copy.html.match(/하나/g)).toHaveLength(2)
    expect(copy.html).toContain('id="slide-1"')
    const one = addToDeck(TWO, deck(TWO), 1, 'remove', undefined)!
    expect(one).toEqual({ html: '<body>\n<section class="slide" id="b">둘</section>\n</body>', at: 1 })
    expect(addToDeck(one.html, deck(one.html), 1, 'remove', undefined)).toBeNull()
  })
  it('상자 삭제는 그 상자만 빼고, 장이나 장을 감싼 것은 지우지 않는다', () => {
    const html = '<body><main>\n<section class="slide"><div data-text-path="0">하나 <div>안</div></div>\n<img src="a.png"><p>둘</p></section>\n<section class="slide">셋</section></main></body>'
    const all = scanSlides(html).boxes, box = (name: string) => all.find((x) => x.name === name)
    expect(removeBox(html, deck(html), box('div'))).toEqual({ html: html.replace('<div data-text-path="0">하나 <div>안</div></div>\n', ''), at: 1 })
    expect(removeBox(html, deck(html), box('img'))?.html).toBe(html.replace('<img src="a.png">', ''))
    for (const b of [box('section'), box('main'), undefined]) expect(removeBox(html, deck(html), b)).toBeNull()
  })
  it('텍스트 상자는 보던 장의 끝에 들어가고, 흐름에 놓인 장은 자리를 정할 수 있게 한다', () => {
    const r = addToDeck(TWO, deck(TWO, true), 2, 'text', undefined)!
    expect(r.html).toContain('<section class="slide" id="b" style="position: relative">둘<div data-text-path="box-1"')
    expect(r.html.slice(r.enter)).toMatch(/^<div data-text-path="box-1"/)
  })
})

it('주소가 없는 쪽에서 글 전체를 굵게 한 뒤에도 고른 상자와 장이 그대로 이어진다: 새로 생긴 태그가 상자로 세어져 번호가 밀리지 않는다', () => {
  const html = '<body><section class="slide"><h1>제목</h1><p>둘</p><p>셋</p></section>\n<section class="slide"><p>넷</p></section></body>'
  const { texts, boxes } = scanSlides(html), name = (h: string, x: { start: number; end: number }) => h.slice(x.start, x.end)
  const bold = readChange({ n: 0, c: [{ s: { bold: true }, c: ['제목'] }] }, texts)!
  const out = editDeck(html, texts, new Map([[0, bold]]), boxes, new Map([[2, { b: 2, x: 5, y: 6, same: false }]]))
  expect(out.html).toContain('<h1><span style="font-weight: 700">제목</span></h1><p style="translate: 5px 6px">둘</p>')
  expect(out.boxes.map((x) => name(out.html, x))).toEqual(['<section class="slide">', '<h1>', '<p style="translate: 5px 6px">', '<p>', '<section class="slide">', '<p>'])
  const slides = readDeck([{ b: 0, w: 1280 }, { b: 4, w: 1280 }], out.html, out.boxes)!
  expect(slides).toHaveLength(2)
  // 넷째 상자(b = 3)는 「셋」이다
  expect(removeBox(out.html, slides, out.boxes[3])).toEqual({ html: out.html.replace('<p>셋</p>', ''), at: 1 })
})

describe('주소가 없는 쪽의 글 (명세 169)', () => {
  const at = (html: string) => slideTexts(html).map((x) => html.slice(x.start, x.close))
  it('글자를 바로 담은 가장 안쪽 상자를 글로 찾는다. 글 속의 굵게는 따로 나누지 않는다', () => {
    expect(at('<html><head><title>쪽</title><style>p{}</style></head><body><div><h1>제목</h1><p>앞 <b>굵게</b> 뒤</p><button>저장</button></div></body></html>'))
      .toEqual(['<h1>제목', '<p>앞 <b>굵게</b> 뒤', '<button>저장'])
  })
  it('스크립트 · 스타일 · 그림 속의 글과, 다른 상자를 담은 글, 닫히지 않은 글은 빼고 멈추지 않는다', () => {
    expect(at('<body><script>const a = "<p>x</p>"</script><svg><text>축</text></svg><div>밖 <p>안</p></div><p>열림<p>닫힘</p></body>')).toEqual(['<p>안', '<p>닫힘'])
    expect(at('<body><p>끝나지 않는 <b')).toEqual([])
  })
  it('주소가 하나라도 있으면 그 글들만 고친다. 앱이 더한 상자의 주소는 세지 않는다', () => {
    expect(at('<p data-text-path="0">가</p><p>나</p>')).toEqual(['<p data-text-path="0">가'])
    expect(at('<p>가</p><div data-text-path="box-1" data-placeholder="글">나</div>')).toHaveLength(2)
  })
  it('고친 글만 바뀌고 주소는 파일에 남지 않는다', () => {
    const html = '<body><h1>제목</h1><p>본문</p></body>', texts = slideTexts(html)
    expect(applyChanges(html, texts, new Map([[1, { n: 1, s: {}, c: ['고침'], same: false }]]))).toBe('<body><h1>제목</h1><p>고침</p></body>')
  })
})
