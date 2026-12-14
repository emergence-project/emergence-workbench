/**
 * 툴팁 (11/21, 12/14 띄움 층): data-tip을 단 요소를 가리키거나 초점이 가면 body에 띄운 툴팁 하나(.tip-layer)에 글을 넣어 요소 옆에 둔다.
 * 전에는 CSS ::after로 요소 안에 그려, 넘친 것을 자르는 패널 · 목록 · sticky 머리줄(맥 앱 WKWebView)에 잘렸다.
 * 띄울지는 CSS가 정한다(styles/parts/tooltip.css): 요소에 --tip: off가 걸리면(폰, 메뉴를 연 버튼, 넓은 카드의 단추) 띄우지 않는다.
 * 자리: 아래 가운데(.tip-start · .tip-end 끝 맞춤, .tip-right · 레일은 오른쪽 옆, .tip-left 왼쪽 옆). 창 끝을 넘으면 위로 올리거나 끝에 맞춘다(tipPlace).
 */
export type Box = { top: number; bottom: number; left: number; right: number }

/** 보이는 칸: 창과, 넘친 것을 자르는 조상(패널 등)이 겹치는 곳 */
export function visibleBox(el: Element): Box {
  // 폰에서는 넘친 메뉴 자체가 innerWidth를 넓힌다(화면이 축소된다). 넘쳐도 그대로인 문서 폭으로 잰다
  const b: Box = { top: 0, left: 0, bottom: window.innerHeight, right: Math.min(window.innerWidth, document.documentElement.clientWidth || window.innerWidth) }
  for (let p = el.parentElement; p; p = p.parentElement) {
    const s = getComputedStyle(p)
    if (s.overflowX === 'visible' && s.overflowY === 'visible') continue
    const r = p.getBoundingClientRect()
    b.top = Math.max(b.top, r.top); b.left = Math.max(b.left, r.left); b.bottom = Math.min(b.bottom, r.bottom); b.right = Math.min(b.right, r.right)
  }
  return b
}

/**
 * 툴팁을 어디에 둘지. up: 아래에 안 들어가고 위에는 들어갈 때만 위로.
 * x: 지금 맞춤(want: 가운데 · start · end)이 칸을 벗어나면 벗어난 쪽 끝에 맞춘다(안 들어가면 반대쪽, 칸보다 넓으면 왼쪽 끝).
 */
export function tipPlace(el: Box, tip: { width: number; height: number }, box: Box, want: 'center' | 'start' | 'end' = 'center', gap = 2): { up: boolean; x: 'start' | 'end' | null } {
  const below = el.bottom + gap + tip.height <= box.bottom
  const above = el.top - gap - tip.height >= box.top
  const leftOf = (at: 'center' | 'start' | 'end') => at === 'start' ? el.left : at === 'end' ? el.right - tip.width : (el.left + el.right) / 2 - tip.width / 2
  const fits = (at: 'center' | 'start' | 'end') => leftOf(at) >= box.left && leftOf(at) + tip.width <= box.right
  const prefer = leftOf(want) + tip.width > box.right ? (['end', 'start'] as const) : (['start', 'end'] as const)
  const x = fits(want) ? null : prefer.find(fits) ?? 'start'
  return { up: !below && above, x: x === want ? null : x }
}

type Side = 'below' | 'right' | 'left'
const GAP = 2, SIDE_GAP = 4, EDGE = 4

/** 띄운 툴팁의 왼쪽 위 (창 기준). 옆(right · left)은 세로 가운데, 창 끝을 넘으면 안으로 민다 */
export function tipLayerAt(el: Box, tip: { width: number; height: number }, view: { width: number; height: number }, want: 'center' | 'start' | 'end' = 'center', side: Side = 'below'): { left: number; top: number } {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi))
  if (side !== 'below') {
    const top = clamp((el.top + el.bottom) / 2 - tip.height / 2, EDGE, view.height - EDGE - tip.height)
    const left = side === 'right' ? el.right + SIDE_GAP : el.left - SIDE_GAP - tip.width
    return { left: clamp(left, EDGE, view.width - EDGE - tip.width), top }
  }
  const box = { top: 0, left: 0, bottom: view.height, right: view.width }
  const at = tipPlace(el, tip, box, want, GAP)
  const align = at.x ?? want
  const left = align === 'start' ? el.left : align === 'end' ? el.right - tip.width : (el.left + el.right) / 2 - tip.width / 2
  return { left: clamp(left, EDGE, view.width - EDGE - tip.width), top: at.up ? el.top - GAP - tip.height : el.bottom + GAP }
}

let layer: HTMLDivElement | null = null
let shown: HTMLElement | null = null
const viewSize = () => ({ width: Math.min(window.innerWidth, document.documentElement.clientWidth || window.innerWidth), height: window.innerHeight })

const off = (el: Element) => getComputedStyle(el).getPropertyValue('--tip').trim() === 'off'

function hide() {
  shown = null
  if (layer) layer.hidden = true
}

function show(target: EventTarget | null) {
  const el = target instanceof Element ? target.closest<HTMLElement>('[data-tip]') : null
  const text = el?.getAttribute('data-tip')
  // CSS가 이 요소의 툴팁을 껐으면(--tip: off) 띄우지 않는다
  if (!el || !text || off(el)) return hide()
  if (!layer) { layer = document.createElement('div'); layer.className = 'tip-layer'; layer.setAttribute('aria-hidden', 'true'); layer.hidden = true; document.body.append(layer) }
  layer.textContent = text
  layer.classList.toggle('wrap', el.classList.contains('tip-wrap'))
  layer.style.visibility = 'hidden'
  layer.hidden = false
  const c = el.classList
  const side: Side = c.contains('tip-right') || c.contains('rail-proj') ? 'right' : c.contains('tip-left') ? 'left' : 'below'
  const want = c.contains('tip-start') ? 'start' : c.contains('tip-end') ? 'end' : 'center'
  const at = tipLayerAt(el.getBoundingClientRect(), { width: layer.offsetWidth, height: layer.offsetHeight }, viewSize(), want, side)
  layer.style.left = `${at.left}px`
  layer.style.top = `${at.top}px`
  layer.style.visibility = ''
  if (shown === el) return
  shown = el
  // 가리킴 · 초점이 떠나거나 요소가 사라지면(누른 뒤 화면이 바뀜) 거둔다. 띄운 동안만 프레임마다 본다
  const watch = () => {
    if (shown !== el) return
    const now = el.getAttribute('data-tip')
    if (!now || !el.isConnected || !el.matches(':hover, :focus-visible') || off(el)) return hide()
    // 글이 바뀌면(수 · 상태) 다시 재어 둔다
    if (now !== layer?.textContent) { shown = null; return show(el) }
    requestAnimationFrame(watch)
  }
  requestAnimationFrame(watch)
}

/** 앱을 켤 때 한 번: 가리킴과 초점에서 툴팁을 띄운다 */
export function watchTips() {
  document.addEventListener('pointerover', (e) => show(e.target), true)
  document.addEventListener('focusin', (e) => show(e.target), true)
  document.addEventListener('pointerdown', hide, true)
  document.addEventListener('scroll', hide, true)
}
