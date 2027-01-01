/**
 * 화면 그림 (피드백 모드의 코멘트, 대화에 붙이는 화면 요소). 에이전트는 글만으로는 사용자 화면을 볼 수 없어서 함께 남긴다.
 * 피드백 모드와 고르기 막대처럼 앱 위에 잠시 뜬 창(OWN_UI)은 빼고 찍는다.
 * 말풍선(.tip-layer, tipPlace.ts)도 뺀다: body에 따로 떠서, 가리킨 「등록」 단추의 말풍선이 뒤 화면의 글을 덮고 찍혔다 (12/26)
 */
const OWN_UI = '[data-feedback-ui], [data-picker-ui], .tip-layer'

/**
 * 코멘트를 남기는 순간의 화면 그림 (JPEG). 에이전트는 글만으로는 사용자 화면을 볼 수 없어서 함께 남긴다.
 * 피드백 모드 자체의 창은 빼고, PDF처럼 그림으로 옮길 수 없는 부분은 비어 보일 수 있다. 실패해도 코멘트는 그대로 저장한다.
 * 찍는 일(모든 요소의 스타일 복사)은 화면을 1–3초 멈춘다. 부위를 누를 때 찍으면 입력 창이 늦게 뜨고 쓰는 동안 멈춰서
 * ("피드백 모드에서 유독 렉", 10/16), 등록을 누를 때 찍는다. 그 사이 앱은 눌러도 반응하지 않아 뒤 화면은 그대로다
 */
/**
 * html-to-image는 <svg>를 통째로 복사하고 그 안의 요소에는 계산된 스타일을 옮기지 않는다. 그림 안에는 페이지 CSS가 없어
 * 클래스로 칠한 SVG(차트 등)가 검은 덩어리로 찍혔다 (10/15 09:49 그림). 찍는 동안만 SVG 안 요소에 계산된 칠을 적어 두고 되돌린다
 */
const SVG_PAINT = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity', 'opacity', 'paint-order', 'font-size', 'font-weight', 'font-family', 'display', 'visibility'] as const
function inlineSvgPaint(): () => void {
  const saved: [SVGElement, string | null][] = []
  for (const svg of document.querySelectorAll('svg')) {
    if (svg.parentElement?.closest('svg') || !onScreen(svg) || svg.closest(OWN_UI)) continue
    for (const el of svg.querySelectorAll('*')) if (el instanceof SVGElement) saved.push([el, el.getAttribute('style')])
  }
  // 먼저 모두 읽고 나서 쓴다. 읽고 쓰기를 번갈아 하면 요소마다 스타일을 다시 계산해 큰 차트에서 십여 초 멈췄다
  const paints = saved.map(([el]) => { const cs = getComputedStyle(el); return SVG_PAINT.map((k) => cs.getPropertyValue(k)) })
  saved.forEach(([el], i) => SVG_PAINT.forEach((k, j) => el.style.setProperty(k, paints[i]?.[j] ?? '')))
  return () => { for (const [el, style] of saved) { if (style === null) el.removeAttribute('style'); else el.setAttribute('style', style) } }
}

/**
 * 찍는 시간은 복사하는 요소 수에 비례한다. 화면 밖까지 노트 전체를 복사하면 수식이 많은 노트(요소 수만 개)에서 등록이 수십 초
 * 멈췄다 (10/21 09:27). 화면에 보이는 요소만 복사한다(keepOnScreen). 열어 둔 다른 탭도 숨긴 채 남아 있어 함께 뺀다
 */
function onScreen(el: Element): boolean {
  const r = el.getBoundingClientRect()
  // 크기가 없으면: 숨긴 탭(display: none)은 통째로 빼고, display: contents처럼 자식이 보일 수 있는 것은 남긴다.
  // checkVisibility()는 상자가 없는 display: contents에도 false라 따로 본다 (11/8 20:31 그림: 지금 처리 카드의 줄이 빠져 빈 칸으로 찍혔다)
  if (!r.width && !r.height) return getComputedStyle(el).display === 'contents' || (el.checkVisibility?.() ?? true)
  // 위아래로 조금 넉넉히: 반쯤 보이는 줄의 수식 첨자처럼 부모 상자 밖으로 나온 조각을 남긴다
  const m = 120
  return r.bottom >= -m && r.top <= innerHeight + m && r.right >= 0 && r.left <= innerWidth
}

/** 화면 밖이면 통째로 빼도 되는 요소. 글줄 안 요소와 표의 뼈대는 빼면 줄바꿈 · 줄과 열이 달라져 남긴다. 덩이는 빠져도 alignClone이 나머지를 제자리에 둔다 */
const DROPPABLE = /^(block|flex|grid|list-item|flow-root|table|-webkit-box)$/

/** 그림에 넣을 요소를 고르고(filter), 고른 요소가 화면에서 있던 자리를 적어 둔다(boxes) */
function keepOnScreen(): { filter(n: Node): boolean; boxes: Map<Element, DOMRect> } {
  const boxes = new Map<Element, DOMRect>()
  const filter = (n: Node) => {
    // 화면 밖 표 칸은 상자만 남긴다 (긴 표)
    const parent = n.parentElement
    if (parent && getComputedStyle(parent).display === 'table-cell' && !onScreen(parent)) return false
    if (!(n instanceof Element)) return true
    if (n.matches(OWN_UI)) return false
    const { display } = getComputedStyle(n)
    if (display === 'none' || (DROPPABLE.test(display) && !onScreen(n))) return false
    boxes.set(n, n.getBoundingClientRect())
    return true
  }
  return { filter, boxes }
}

/**
 * 복제한 화면의 부위를 화면에서 있던 자리로 옮긴다. html-to-image의 복제는 스크롤이 0이고, 화면 밖 요소를 빼면 아래 요소가 올라오고,
 * 붙은 여백(margin collapse)도 풀려, 내려 둔 칸에서는 고른 곳과 다른 곳이 찍혔다 (11/30 · 12/26 피드백). 예전에는 찍는 동안 실제 화면의
 * 스크롤을 0으로 바꿔 맞췄는데, 빠진 요소만큼 두 번 올라가고 대화 목록처럼 스크롤에 반응하는 화면은 비어 찍혔다. 그래서 실제 화면은
 * 건드리지 않고, 복제를 보이지 않는 틀(iframe)에 펼쳐 자리를 재고 어긋난 만큼 translate로 옮긴다
 */
function alignClone(orig: Element, clone: HTMLElement, boxes: Map<Element, DOMRect>, pairs: Map<Element, HTMLElement>, lifted: Element[]): boolean {
  const moves: [HTMLElement, number, number][] = []
  const walk = (o: Element, c: HTMLElement, ax: number, ay: number) => {
    // canvas · video · iframe은 다른 요소로 복제된다
    const same = o.localName === c.localName, cs = getComputedStyle(o), was = boxes.get(o)
    if (cs.display.startsWith('inline-')) return // 글줄 안의 상자(수식 등)는 줄을 따라간다
    if (was && !/^(inline|contents|table-.+)$/.test(cs.display)) {
      const now = c.getBoundingClientRect(), dx = was.left - now.left - ax, dy = was.top - now.top - ay
      if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) { moves.push([c, dx, dy]); ax += dx; ay += dy }
    }
    // 크기를 바꾸거나 돌린 요소 안에서는 화면의 거리와 translate의 거리가 다르다
    if (!same || o instanceof SVGElement || !/^(none|matrix\(1, 0, 0, 1,.*)$/.test(cs.transform)) return
    if (/auto|scroll/.test(cs.overflow)) c.style.overflow = 'hidden' // 스크롤 막대는 맨 위 자리로 그려진다
    const kids = [...o.children].filter((k) => !lifted.includes(k))
    for (const k of o === orig ? [...kids, ...lifted] : kids) { const d = pairs.get(k); if (d) walk(k, d, ax, ay) }
  }
  walk(orig, clone, 0, 0)
  for (const [el, dx, dy] of moves) {
    const [x = '0px', y = '0px'] = el.style.translate && el.style.translate !== 'none' ? el.style.translate.split(' ') : []
    el.style.translate = `calc(${x} + ${dx}px) calc(${y} + ${dy}px)`
  }
  return moves.length > 0
}

/** 요소와 그 복제의 짝. html-to-image는 자식을 차례대로 붙인다. 덧붙이는 style(글꼴 · 가짜 요소)만 건너뛴다 */
function pairClone(orig: Element, clone: HTMLElement, boxes: Map<Element, DOMRect>): Map<Element, HTMLElement> {
  const pairs = new Map<Element, HTMLElement>()
  const walk = (o: Element, c: HTMLElement) => {
    pairs.set(o, c)
    if (o.localName !== c.localName || o instanceof SVGElement) return
    const copies = c.querySelectorAll<HTMLElement>(':scope > :not(style)')
    ;[...o.children].filter((k) => boxes.has(k)).forEach((k, i) => { const d = copies[i]; if (d) walk(k, d) })
  }
  walk(orig, clone)
  return pairs
}

/** 안의 position: fixed 요소가 화면 대신 이 요소를 기준으로 놓인다: 화면에서도 이 요소에 잘린다 */
const holdsFixed = (cs: CSSStyleDeclaration) => [cs.transform, cs.translate, cs.filter, cs.backdropFilter].some((v) => v && v !== 'none') || /paint|layout|strict|content/.test(cs.contain)

/**
 * 스크롤 칸 안에 그린 fixed 창(대화 줄 안의 크게 보기 창)은 화면에서는 칸 밖까지 보인다. 복제에서는 줄을 translate로 옮겨 그 줄이 창의 기준이
 * 되므로 칸에 잘리고 뒤의 막도 사라졌다 (12/29 피드백). 그런 창은 복제의 맨 바깥으로 꺼낸다. 창 안의 fixed 요소는 창과 함께 간다
 */
function liftFixed(orig: Element, clone: HTMLElement, pairs: Map<Element, HTMLElement>): Element[] {
  const lifted: Element[] = []
  const walk = (o: Element, clipped: boolean) => {
    const cs = getComputedStyle(o)
    if (cs.position === 'fixed') { if (clipped) lifted.push(o); return }
    if (holdsFixed(cs)) return
    const clips = clipped || (o !== orig && cs.overflow !== 'visible')
    for (const k of o.children) if (pairs.has(k)) walk(k, clips)
  }
  walk(orig, false)
  for (const o of lifted) clone.append(pairs.get(o)!)
  return lifted
}

/**
 * 시안 html의 틀(iframe)은 출처가 없어 안을 읽을 수 없고 빈 칸으로 찍혔다 (12/29 피드백). 같은 시안의 그림(data-still)을
 * 틀 폭에 맞춰, 스크롤한 만큼(data-top) 올려 대신 그린다. 그림을 읽지 못하면 빈 칸 그대로 둔다
 */
async function fillFrames(clone: HTMLElement): Promise<void> {
  await Promise.all([...clone.querySelectorAll<HTMLIFrameElement>('iframe[data-still]')].map(async (f) => {
    try {
      const res = await fetch(f.dataset.still!), blob = await res.blob()
      if (!res.ok || !blob.type.startsWith('image/')) return
      const url = await new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.onerror = fail; r.readAsDataURL(blob) })
      const div = f.ownerDocument.createElement('div')
      div.style.cssText = f.style.cssText
      div.style.background = `${f.style.backgroundColor} url("${url}") 0 ${-Number(f.dataset.top ?? 0)}px / 100% auto no-repeat`
      f.replaceWith(div)
    } catch { /* 빈 칸 그대로 */ }
  }))
}

/** html-to-image가 만든 SVG 그림을 펼쳐 자리를 맞춘 뒤 다시 SVG 그림으로 */
async function alignSvg(url: string, boxes: Map<Element, DOMRect>): Promise<string> {
  const svg = new DOMParser().parseFromString(decodeURIComponent(url.slice(url.indexOf(',') + 1)), 'image/svg+xml').documentElement
  const body = svg.querySelector<HTMLElement>('foreignObject > *')
  if (!body) return url
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = `position:fixed;left:0;top:0;width:${innerWidth}px;height:${innerHeight}px;border:0;visibility:hidden;pointer-events:none`
  document.documentElement.append(frame)
  try {
    const doc = frame.contentDocument!
    doc.open(); doc.write('<!doctype html><html style="overflow:hidden"><body style="margin:0"></body></html>'); doc.close()
    const place = body.parentElement!, clone = doc.adoptNode(body)
    doc.body.append(clone)
    await doc.fonts.ready
    // 표 줄의 높이는 줄(tr)에만 남긴다. 칸에도 적혀 있으면 WebKit은 글줄(baseline)을 맞추려고 칸을 내린 만큼을 그 높이에 더해,
    // 여백 없이 접힌 칸이 있는 표의 줄이 37px에서 55px로 늘고 줄 끝의 단추와 어긋났다 (12/27)
    for (const cell of clone.querySelectorAll<HTMLElement>('td, th')) if (cell.style.display === 'table-cell' && cell.parentElement?.style.display === 'table-row') cell.style.height = 'auto'
    const pairs = pairClone(document.body, clone, boxes), lifted = liftFixed(document.body, clone, pairs)
    // 옮긴 요소가 안의 fixed 요소의 기준이 되기도 해, 더 옮길 것이 없을 때까지 (많아야 세 번)
    for (let i = 0; i < 3 && alignClone(document.body, clone, boxes, pairs, lifted); i++);
    await fillFrames(clone) // 짝을 다 쓴 뒤에 바꾼다
    place.append(svg.ownerDocument.adoptNode(clone))
  } finally { frame.remove() }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`
}

/**
 * 그림에 옮기는 스타일. 정하지 않으면 요소마다 계산된 스타일 500여 개를 모두 옮겨, 보이는 요소 4천 개에 6초가 걸렸다.
 * 모양을 바꾸는 것만 옮겨 1초 남짓으로 줄인다 (10/21 09:27)
 */
const STYLE_PROPS = [
  'display', 'position', 'top', 'right', 'bottom', 'left', 'inset', 'z-index', 'float', 'clear', 'box-sizing', 'width', 'height', 'min-width',
  'min-height', 'max-width', 'max-height', 'aspect-ratio', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top',
  'padding-right', 'padding-bottom', 'padding-left', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style', 'border-top-color', 'border-right-color',
  'border-bottom-color', 'border-left-color', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius',
  'border-bottom-right-radius', 'border-collapse', 'border-spacing', 'table-layout', 'caption-side', 'empty-cells', 'outline-width', 'outline-style',
  'outline-color', 'outline-offset', 'box-shadow', 'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis', 'order', 'align-items',
  'align-self', 'align-content', 'justify-content', 'justify-items', 'justify-self', 'row-gap', 'column-gap', 'grid-template-columns',
  'grid-template-rows', 'grid-template-areas', 'grid-auto-flow', 'grid-auto-columns', 'grid-auto-rows', 'grid-column-start', 'grid-column-end',
  'grid-row-start', 'grid-row-end', 'overflow-x', 'overflow-y', 'text-overflow', 'clip-path', 'transform', 'translate', 'transform-origin', 'opacity',
  'visibility', 'mix-blend-mode', 'filter', 'color', 'background-color', 'background-image', 'background-size', 'background-position',
  'background-repeat', 'background-clip', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant', 'font-feature-settings',
  'font-variant-numeric', 'line-height', 'letter-spacing', 'word-spacing', 'text-align', 'text-decoration-line', 'text-decoration-color',
  'text-decoration-style', 'text-decoration-thickness', 'text-underline-offset', 'text-transform', 'text-indent', 'text-shadow', 'white-space',
  'word-break', 'overflow-wrap', 'hyphens', 'vertical-align', 'direction', 'unicode-bidi', 'writing-mode', 'tab-size', 'list-style-type',
  'list-style-position', 'list-style-image', 'content', 'quotes', 'counter-reset', 'counter-increment', 'object-fit', 'object-position', 'fill',
  'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity', 'paint-order', 'd',
  '-webkit-line-clamp', '-webkit-box-orient', 'line-clamp', 'column-count', 'column-width', 'scrollbar-width', 'contain', 'isolation',
  '-webkit-text-fill-color', '-webkit-background-clip', 'mask-image', '-webkit-mask-image', 'backdrop-filter'
]

/**
 * 고르기 상자는 그림에 옮기면 맥(WebKit)에서 글자 없이 빈 칸으로 찍혔다 (10/30 · 11/4 그림의 대화 프로젝트 · 피드백 상태 상자).
 * 화면에서는 이름이 보이는데 그림에서만 비어, 사용자 화면이 깨진 것처럼 읽혔다. 찍는 동안만 상자를 같은 모양의 글자 칸으로 바꿔 두고 되돌린다
 */
function swapSelects(): () => void {
  const swapped: [HTMLSelectElement, HTMLSpanElement, string | null][] = []
  for (const sel of document.querySelectorAll('select')) {
    if (sel.multiple || sel.closest(OWN_UI) || !onScreen(sel)) continue
    const r = sel.getBoundingClientRect()
    if (!r.width || !r.height) continue
    const cs = getComputedStyle(sel)
    const span = document.createElement('span')
    for (const k of STYLE_PROPS) span.style.setProperty(k, cs.getPropertyValue(k))
    span.style.setProperty('display', cs.display.startsWith('inline') ? 'inline-flex' : 'flex')
    span.style.setProperty('align-items', 'center')
    span.style.setProperty('overflow', 'hidden')
    span.style.setProperty('white-space', 'nowrap')
    span.style.setProperty('width', `${r.width}px`)
    span.style.setProperty('height', `${r.height}px`)
    span.textContent = sel.selectedOptions[0]?.textContent ?? ''
    swapped.push([sel, span, sel.getAttribute('style')])
    sel.after(span)
    sel.style.setProperty('display', 'none')
  }
  return () => { for (const [sel, span, style] of swapped) { span.remove(); if (style === null) sel.removeAttribute('style'); else sel.setAttribute('style', style) } }
}

export const loadCapture = () => import('html-to-image')
/** 글꼴을 그림에 넣는 CSS(수백 KB)는 한 번만 만든다 */
let fontCss: Promise<string> | null = null

/** 맥 앱과 Safari의 엔진. 크롬도 이름에 AppleWebKit이 있다 */
export const WEBKIT = typeof navigator !== 'undefined' && /AppleWebKit/.test(navigator.userAgent) && !/Chrom/.test(navigator.userAgent)
/** SVG 안의 그림이 풀리기를 기다리는 시간(ms) */
export const WEBKIT_WAIT = 300

/** onStart: 화면을 복사하기 바로 앞에 부른다 (고른 부위의 자리를 그때 다시 잰다) */
export async function captureScreen(onStart?: () => void): Promise<string | null> {
  let restore: (() => void) | null = null
  try {
    const { toSvg, getFontEmbedCSS } = await loadCapture()
    fontCss ??= getFontEmbedCSS(document.body).catch((e) => { fontCss = null; throw e })
    const fontEmbedCSS = await fontCss
    onStart?.()
    const paint = inlineSvgPaint()
    const selects = swapSelects()
    restore = () => { selects(); paint() }
    const { filter, boxes } = keepOnScreen()
    const width = innerWidth, height = innerHeight
    boxes.set(document.body, document.body.getBoundingClientRect())
    const svg = await toSvg(document.body, {
      width, height, fontEmbedCSS, includeStyleProperties: STYLE_PROPS,
      // 그림 주소는 ?path=…로만 다르다(/api/feedback/picture 등). 빼면 html-to-image가 물음표 뒤를 버린 주소로 캐시해 다른 그림을 다시 쓴다 (10/13 09:59 그림)
      includeQueryParams: true,
      filter,
    })
    const img = new Image()
    img.src = await alignSvg(svg, boxes)
    await img.decode()
    // WebKit은 SVG 안에 든 그림이 풀리기 전에 다 읽었다고 알려, 바로 그리면 그 그림이 빈다
    if (WEBKIT && [...boxes.keys()].some((el) => el.matches('img, iframe[data-still]'))) await new Promise((r) => setTimeout(r, WEBKIT_WAIT))
    const canvas = document.createElement('canvas')
    canvas.width = width; canvas.height = height
    canvas.getContext('2d')?.drawImage(img, 0, 0, width, height)
    return canvas.toDataURL('image/jpeg', 0.8)
  } catch { return null } finally { restore?.() }
}

/** 고른 부위 둘레의 그림. 고른 뒤 화면이 움직였을 수 있어(답이 이어지는 대화 등) 자리는 찍는 순간에 다시 잰다 */
export async function capturePart(measure: () => DOMRect) {
  let rect: DOMRect | null = null
  const shot = await captureScreen(() => { rect = measure() })
  return shot && rect ? cropShot(shot, rect) : null
}

/**
 * 화면 그림에서 한 부위(rect, 화면 좌표) 둘레만 잘라 낸다. 그림은 pixelRatio 1이라 화면 좌표가 그대로 그림 좌표다.
 * 둘레를 조금 넉넉히 남겨 부위가 화면 어디에 있는지 보이게 한다
 */
async function cropShot(url: string, rect: { left: number; top: number; width: number; height: number }, margin = 40, maxWidth = 800): Promise<{ type: 'image/jpeg'; data: string } | null> {
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const x = Math.max(0, Math.floor(rect.left - margin)), y = Math.max(0, Math.floor(rect.top - margin))
    const w = Math.min(img.width, Math.ceil(rect.left + rect.width + margin)) - x, h = Math.min(img.height, Math.ceil(rect.top + rect.height + margin)) - y
    if (w <= 0 || h <= 0) return null
    // 큰 부위는 폭 maxWidth로 줄인다 (대화에 넣는 그림을 작게, 11/30)
    const k = Math.min(1, maxWidth / w)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(w * k); canvas.height = Math.round(h * k)
    canvas.getContext('2d')?.drawImage(img, x, y, w, h, 0, 0, canvas.width, canvas.height)
    const data = canvas.toDataURL('image/jpeg', 0.85).split(',')[1]
    return data ? { type: 'image/jpeg', data } : null
  } catch { return null }
}
