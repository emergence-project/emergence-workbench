// HTML 슬라이드의 글을 보던 자리에서 고치는 가둔 틀 (12/27 시안 A). 웹 쪽의 틀(outputFrame.ts)과 같은 CSP · sandbox 안에서 돈다.
// - 감싼 쪽은 늘 같다. 앱이 postMessage로 넣은 슬라이드(글마다 번호 data-rw-n, 그 안의 태그마다 data-rw-t를 붙인 사본)를 srcdoc으로 그린다.
// - 틀은 「몇째 글이 어떤 조각들로 바뀌었나」만 돌려준다. 원본은 앱(web slideEdit.ts)이 고친다.
// - 슬라이드의 스크립트도 같은 틀에서 돌아 거짓 말을 보낼 수 있다. 그래서 앱은 받은 말을 믿지 않고(번호 · 색 · 크기만 받는다), 저장은 사용자가 막대에서 누를 때만 한다
import { DOCTYPE, FRAME_HEAD, SLIDES_IN } from './outputFrame.js'

/** 지금 보는 장을 앱에 알리고, 앱이 말한 장(hash)에서 연다: 「보기」와 「수정」을 오가도 같은 장이다 */
const PLACE = String.raw`
const rwPost = (m) => parent.postMessage({ slides: 1, ...m }, '*')
const rwDeck = ${SLIDES_IN}
// 장이 없는 쪽(시안)은 쪽 전체가 한 장이다
const rwSlides = () => { const all = rwDeck(); return all.length || !document.body ? all : [document.body] }
const rwAt = () => { const all = rwSlides(); for (const e of document.elementsFromPoint(innerWidth / 2, innerHeight / 2)) { const i = all.findIndex((s) => s.contains(e)); if (i >= 0) return i + 1 } return 0 }
let rwLast = 0
setInterval(() => { const n = rwAt(); if (n && n !== rwLast) { rwLast = n; rwPost({ at: n }) } }, 400)
addEventListener('message', (e) => {
  const n = e.data && e.data.go
  if (e.source !== parent && e.source !== parent.parent || !Number.isInteger(n) || n < 1) return
  // 이미 그 번호면 hashchange가 오지 않는다 (키보드로 넘긴 뒤): 비웠다가 다시 적는다
  const to = '#' + n
  if (location.hash === to) location.hash = ''
  location.hash = to
  // 번호로 넘기지 않는 쪽(아래로 이어진 슬라이드)은 그 장까지 내린다
  setTimeout(() => { if (rwAt() !== n) rwSlides()[n - 1]?.scrollIntoView({ block: 'center' }) }, 150)
})
`
/** 「보기」의 틀(outputFrame)에 넣는 줄. 그 틀의 감싼 쪽에는 말을 넘겨 줄 스크립트가 없어 바로 앱(parent.parent)에 보낸다 */
export const slidePlace = (at: number): string => `<script>(() => {document.currentScript.remove()${at ? `;location.hash = '#${at}'` : ''}${PLACE.replace('parent.postMessage', 'parent.parent.postMessage')}})()</script>`

/** 글 하나를 앱에 보내는 조각으로: 글, 원본에 있던 태그(번호), 새로 칠한 글, 줄바꿈. 그 밖의 태그는 벗기고 글만 보낸다. 감싼 쪽도 원본의 글을 같은 꼴로 읽는다 (DRAWN) */
const KIDS = String.raw`
const styleOf = (e) => { try { return JSON.parse(e.getAttribute('data-rw-s')) || undefined } catch { return undefined } }
const kids = (e) => [...e.childNodes].flatMap((n) => {
  if (n.nodeType === 3) return n.data ? [n.data] : []
  if (n.nodeType !== 1) return []
  const t = n.getAttribute('data-rw-t'), s = styleOf(n)
  if (t !== null) return [{ t: Number(t), ...(s && { s }), c: kids(n) }]
  if (n.localName === 'br') return n.nextSibling ? [{ br: 1 }] : []
  return s ? [{ s, c: kids(n) }] : kids(n)
})
/** 글의 조각을 한 줄로. 이어진 글은 하나로 본다: 글 마디를 나눈 것은 바뀐 것이 아니다 */
const lineOf = (e) => JSON.stringify(kids(e)).replace(/","/g, '')
`

const EDIT = String.raw`${KIDS}
const TEXT = '[data-rw-n]', CSS = { color: 'color', size: 'fontSize', bold: 'fontWeight' }
let el = null, range = null, typed = 0
const first = new Map(), past = []
const css = document.createElement('style')
css.textContent = TEXT + ':not([data-rw-drawn]):hover{outline:2px dashed #a21caf80;outline-offset:6px;cursor:text}.rw-on{outline:3px solid #a21caf!important;outline-offset:6px}.rw-on::selection,.rw-on *::selection{background:#a21caf40}'
  // 빈 글의 안내는 고칠 때만 보인다 (파일에는 속성으로만 있다)
  + TEXT + '[data-placeholder]:empty::before{content:attr(data-placeholder);color:#9aa3b0;font-weight:400}'
  + '#rw-box{all:initial;position:fixed;z-index:2147483646;pointer-events:none;outline:2px solid #a21caf}#rw-box.same{outline:none}#rw-box i{position:absolute;pointer-events:auto;cursor:move}'
  + '#rw-box i:nth-child(1),#rw-box i:nth-child(2){left:-7px;right:-7px;height:12px}#rw-box i:nth-child(1){top:-7px}#rw-box i:nth-child(2){bottom:-7px}'
  + '#rw-box i:nth-child(3),#rw-box i:nth-child(4){top:-7px;bottom:-7px;width:12px}#rw-box i:nth-child(3){left:-7px}#rw-box i:nth-child(4){right:-7px}'
  + '.rw-guide{all:initial;position:fixed;z-index:2147483645;pointer-events:none;background:#a21caf}'
document.head.append(css)
/** 슬라이드의 스크립트가 원본과 다르게 그린 글인가 (수식 · 쪽 번호). 고치면 그려진 글이 원본을 덮으므로 고치지 않는다. 이미 고치던 글은 다시 보지 않는다 */
const drawn = (e) => { const n = e.getAttribute('data-rw-n'), was = (window.rwWas || {})[n]; return was !== undefined && !first.has(Number(n)) && was !== lineOf(e) }
const pack = (e) => ({ n: Number(e.getAttribute('data-rw-n')), s: styleOf(e), c: kids(e) })
const send = (e) => { const m = pack(e); rwPost({ edit: { ...m, same: JSON.stringify(m) === first.get(m.n), name: e.textContent.trim().replace(/\s+/g, ' ').slice(0, 30) } }) }
function tell() {
  const picked = box ? Number(box.getAttribute('data-rw-b')) : null
  if (!el) { rwPost({ state: null, undo: past.length, box: picked }); return }
  let at = el
  if (range && el.contains(range.startContainer)) {
    let c = range.startContainer
    // 고른 글이 앞 글자의 끝에서 시작하면 그다음 글의 모양을 본다
    if (!range.collapsed) c = texts()[0] || c
    at = c.nodeType === 1 ? c : c.parentElement
  }
  const s = getComputedStyle(at)
  rwPost({ state: { color: s.color, size: Math.round(parseFloat(s.fontSize)), bold: Number(s.fontWeight) >= 600 }, undo: past.length, box: picked })
}
function keep(e) { past.push({ e, html: e.innerHTML, s: e.getAttribute('data-rw-s'), style: e.getAttribute('style') }); if (past.length > 200) past.shift() }
function undo() {
  const p = past.pop()
  // 이 틀에서 되돌릴 것이 없으면 앱이 장 · 상자를 더한 것을 되돌린다
  if (!p) { rwPost({ back: 1 }); return }
  if (p.move) {
    p.move.style.translate = p.was
    const at = rwSlides().findIndex((s) => s.contains(p.move)) + 1
    if (at && at !== rwAt()) location.hash = '#' + at
    sendMove(p.move); pickBox(p.move); tell()
    return
  }
  const put = (k, v) => (v === null ? p.e.removeAttribute(k) : p.e.setAttribute(k, v))
  p.e.innerHTML = p.html; put('data-rw-s', p.s); put('style', p.style)
  range = null; typed = 0
  const i = rwSlides().findIndex((s) => s.contains(p.e)) + 1
  if (i && i !== rwAt()) location.hash = '#' + i
  if (el !== p.e) leave()
  send(p.e); tell()
}
// ---------- 상자 옮기기 (12/28): 글 · 그림 · 상자를 누르면 테두리가 생기고, 테두리(그림은 안쪽도)를 끌면 옮겨진다. 자리는 원본의 translate 하나만 바꾼다 ----------
const BOX = '[data-rw-b]', SNAP = 6
let box = null, drag = null
const frame = document.createElement('div')
frame.id = 'rw-box'; frame.append(...[1, 2, 3, 4].map(() => document.createElement('i')))
const guides = []
const area = (e) => { const r = e.getBoundingClientRect(); return r.width * r.height }
/** 누른 것이 속한 상자: 자리를 스스로 정한(absolute) 가장 안쪽 것, 없으면 장 바로 아래의 것. 장을 거의 덮는 것(바탕)은 아니다 */
function boxOf(e) {
  const s = rwSlides().find((x) => x.contains(e))
  if (!s || s === e) return null
  const t = e.closest(TEXT), big = area(s) * 0.9
  let top = null
  const whole = s === document.body
  for (let b = t && s.contains(t) ? t : e.closest(BOX); b && b !== s && s.contains(b); b = b.parentElement && b.parentElement.closest(BOX)) {
    const c = getComputedStyle(b)
    if ((c.display === 'inline' && !/^(img|svg|video|canvas)$/.test(b.localName)) || area(b) >= big) continue
    if (whole || c.position === 'absolute' || c.position === 'fixed') return b
    top = b
  }
  return top
}
/** 지금 옮겨진 만큼. px가 아니면(비율로 옮긴 것) 끌지 않는다 */
function shift(b) {
  const v = getComputedStyle(b).translate
  if (!v || v === 'none') return [0, 0]
  const m = /^(-?[\d.]+)px(?: (-?[\d.]+)px)?$/.exec(v)
  return m && [Number(m[1]), Number(m[2] || 0)]
}
const starts = new Map()
function sendMove(b) {
  const [x, y] = shift(b), was = starts.get(b)
  rwPost({ move: { b: Number(b.getAttribute('data-rw-b')), x, y, same: !!was && was[0] === x && was[1] === y } })
}
function place() {
  if (!box || !box.isConnected || !box.getClientRects().length) { frame.remove(); return }
  const r = box.getBoundingClientRect(), pad = box === el ? 8 : 2
  frame.className = box === el ? 'same' : ''
  frame.style.cssText = 'left:' + (r.left - pad) + 'px;top:' + (r.top - pad) + 'px;width:' + (r.width + 2 * pad) + 'px;height:' + (r.height + 2 * pad) + 'px'
  if (!frame.isConnected) document.documentElement.append(frame)
}
/** 다른 장으로 넘어가 보이지 않는 상자는 놓는다: 안 보이는 것을 지우거나 옮기지 않게 */
function seen(b) {
  const r = b.getBoundingClientRect()
  return b.isConnected && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight && !!b.getClientRects().length && (!b.checkVisibility || b.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
}
setInterval(() => { if (!box) return; if (!drag && !seen(box)) { pickBox(null); tell() } else place() }, 100)
addEventListener('resize', place)
function pickBox(b) { box = b && shift(b) ? b : null; place() }
function moveTo(b, x, y) { b.style.translate = Math.round(x) + 'px ' + Math.round(y) + 'px' }
function keepMove(b, was) { if (!starts.has(b)) starts.set(b, shift(b)); past.push({ move: b, was }); if (past.length > 200) past.shift(); typed = 0 }
/** 맞출 줄: 같은 장의 다른 상자와 장의 왼쪽 · 가운데 · 오른쪽 (위아래도) */
function linesOf(b) {
  const s = rwSlides().find((x) => x.contains(b)), all = new Set([...s.querySelectorAll(BOX)].slice(0, 400).map(boxOf))
  const rects = [...all].filter((o) => o && o !== b && !o.contains(b) && !b.contains(o)).map((o) => o.getBoundingClientRect()).filter((r) => r.width && r.height)
  const m = s.getBoundingClientRect()
  return { x: [m.left + m.width / 2, ...rects.flatMap((r) => [r.left, r.left + r.width / 2, r.right])], y: [m.top + m.height / 2, ...rects.flatMap((r) => [r.top, r.top + r.height / 2, r.bottom])], m, k: m.width / (s.offsetWidth || m.width) || 1 }
}
const near = (edges, lines) => { let best = null; for (const l of lines) for (const e of edges) if (Math.abs(l - e) <= SNAP && (!best || Math.abs(l - e) < Math.abs(best.d))) best = { d: l - e, l }; return best }
function guide(list) {
  while (guides.length) guides.pop().remove()
  for (const css of list) { const g = document.createElement('div'); g.className = 'rw-guide'; g.style.cssText = css; document.documentElement.append(g); guides.push(g) }
}
function dragStart(b, e) {
  const at = shift(b)
  if (!at) return
  drag = { b, at, was: b.style.translate, x: e.clientX, y: e.clientY, r: b.getBoundingClientRect(), id: e.pointerId, on: false }
}
addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return
  stop(e)
  const d = drag
  let dx = e.clientX - d.x, dy = e.clientY - d.y
  if (!d.on) {
    if (Math.hypot(dx, dy) < 4) return
    d.on = true; d.lines = linesOf(d.b); keepMove(d.b, d.was)
    try { document.documentElement.setPointerCapture(d.id) } catch {}
  }
  e.preventDefault()
  const { x, y, m, k } = d.lines, r = d.r
  const sx = near([r.left + dx, r.left + r.width / 2 + dx, r.right + dx], x), sy = near([r.top + dy, r.top + r.height / 2 + dy, r.bottom + dy], y)
  if (sx) dx += sx.d
  if (sy) dy += sy.d
  moveTo(d.b, d.at[0] + dx / k, d.at[1] + dy / k)
  guide([...(sx ? ['left:' + sx.l + 'px;top:' + m.top + 'px;width:1px;height:' + m.height + 'px'] : []), ...(sy ? ['top:' + sy.l + 'px;left:' + m.left + 'px;height:1px;width:' + m.width + 'px'] : [])])
  place()
}, true)
function dragEnd() {
  const d = drag
  drag = null
  guide([])
  if (d && d.on) { sendMove(d.b); tell() }
}
for (const k of ['pointerup', 'pointercancel']) addEventListener(k, dragEnd, true)
function leave() { if (!el) return; if (!el.textContent && el.innerHTML) el.innerHTML = ''; el.classList.remove('rw-on'); el.contentEditable = 'false'; el.blur(); el = null; range = null; typed = 0; tell() }
function enter(e) {
  if (el === e) return
  leave(); el = e
  const m = pack(e)
  if (!first.has(m.n)) first.set(m.n, JSON.stringify(m))
  try { e.contentEditable = 'plaintext-only' } catch { e.contentEditable = 'true' }
  e.classList.add('rw-on')
}
/** 고른 범위에 든 글 조각들 */
function texts() {
  const w = document.createTreeWalker(el, 4), out = []
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!range.intersectsNode(n)) continue
    const a = n === range.startContainer ? range.startOffset : 0, b = n === range.endContainer ? range.endOffset : n.length
    if (b > a) out.push(n)
  }
  return out
}
function paint(e, k, v) { e.setAttribute('data-rw-s', JSON.stringify({ ...styleOf(e), [k]: v })); e.style[CSS[k]] = k === 'size' ? v + 'px' : k === 'bold' ? (v ? '700' : '400') : v }
function format(k, v) {
  if (!el) return
  keep(el); typed = 0
  if (range && !range.collapsed && el.contains(range.commonAncestorContainer)) {
    const done = texts().map((n) => {
      const a = n === range.startContainer ? range.startOffset : 0, b = n === range.endContainer ? range.endOffset : n.length
      return { n, a, b }
    }).map(({ n, a, b }) => {
      const up = n.parentElement
      if (a === 0 && b === n.length && up !== el && up.childNodes.length === 1 && !up.hasAttribute('data-rw-t')) { paint(up, k, v); return n }
      if (b < n.length) n.splitText(b)
      const mid = a ? n.splitText(a) : n, span = document.createElement('span')
      mid.replaceWith(span); span.append(mid); paint(span, k, v)
      return mid
    })
    if (done.length) {
      const r = document.createRange(), sel = getSelection(), z = done[done.length - 1]
      r.setStart(done[0], 0); r.setEnd(z, z.length)
      sel.removeAllRanges(); sel.addRange(r); range = r.cloneRange()
    }
  } else {
    // 고르지 않았으면 글 전체: 안에서 따로 정한 값도 함께 바꾼다. 위첨자처럼 비율(em)로 적은 크기는 그대로 따라온다
    paint(el, k, v)
    for (const e of el.querySelectorAll('*')) { const own = e.style[CSS[k]]; if (own && (k !== 'size' || /^[\d.]+px$/.test(own))) paint(e, k, v) }
  }
  send(el); tell()
}
const stop = (e) => e.stopImmediatePropagation()
const textAt = (e) => {
  const t = e.target instanceof Element ? e.target.closest(TEXT) : null
  if (!t || t === el) return t
  // 스크립트가 그린 글은 그림처럼 본다: 고치지 않고 상자만 고른다
  t.toggleAttribute('data-rw-drawn', drawn(t))
  return t.hasAttribute('data-rw-drawn') ? null : t
}
addEventListener('pointerover', textAt, true)
let down = false
addEventListener('pointerdown', (e) => {
  down = false
  if (e.button) return
  if (box && frame.contains(e.target)) { down = true; dragStart(box, e); e.preventDefault(); stop(e); return }
  const t = textAt(e)
  if (t) { enter(t); pickBox(boxOf(t)); down = true; stop(e); return }
  const press = e.target instanceof Element && e.target.closest('button, a, input, select, label, [role="button"]') ? null : e.target instanceof Element && boxOf(e.target)
  if (press) { leave(); pickBox(press); if (box) dragStart(box, e); down = true; e.preventDefault(); stop(e); return }
  if (box) { pickBox(null); if (!el && !press) { down = true; stop(e); return } }
  // 고치던 글 밖의 빈 곳을 누르면 고치기만 끝낸다. 장은 넘어가지 않는다 (넘기는 단추 · 링크는 제 일을 한다)
  if (el) { down = !(e.target instanceof Element && e.target.closest('button, a, input, select, label, [role="button"]')); leave(); if (down) stop(e) }
}, true)
for (const k of ['mousedown', 'pointerup', 'mouseup', 'dblclick', 'touchstart', 'touchend']) addEventListener(k, (e) => { if (down || textAt(e)) stop(e) }, true)
addEventListener('click', (e) => { if (down || textAt(e)) { e.preventDefault(); stop(e); tell() } }, true)
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey
  if (mod && k === 's') { e.preventDefault(); stop(e); return }
  if (mod && k === 'z') { e.preventDefault(); stop(e); if (!e.shiftKey) undo(); return }
  if (!el && box) {
    // 고른 상자는 화살표로 1px(⇧ 10px)씩 옮긴다. 장은 넘어가지 않는다
    const by = e.shiftKey ? 10 : 1, d = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[e.key]
    if (e.key === 'Escape') { stop(e); pickBox(null); tell() }
    // 원본에서 빼는 일은 앱이 한다 (되돌리기도 앱의 것)
    else if ((e.key === 'Backspace' || e.key === 'Delete') && !mod && !e.altKey) { e.preventDefault(); stop(e); if (!e.repeat && seen(box)) rwPost({ drop: Number(box.getAttribute('data-rw-b')) }) }
    else if (d && !mod && !e.altKey) { e.preventDefault(); stop(e); const at = shift(box); keepMove(box, box.style.translate); moveTo(box, at[0] + d[0], at[1] + d[1]); place(); sendMove(box); tell() }
    return
  }
  if (!el) return
  stop(e)
  if (e.isComposing) return
  if (e.key === 'Escape') { leave(); place() }
  else if (mod && k === 'b') { e.preventDefault(); const at = range && !range.collapsed ? texts()[0]?.parentElement || el : el; format('bold', Number(getComputedStyle(at).fontWeight) < 600) }
}, true)
for (const k of ['keyup', 'keypress']) addEventListener(k, (e) => { if (el) stop(e) }, true)
addEventListener('beforeinput', (e) => {
  if (!el || !el.contains(e.target)) return
  if (/^history/.test(e.inputType)) { e.preventDefault(); return }
  // 0 = 막 고치기 시작함: 틀을 연 지 1초가 안 됐어도 처음 것을 되돌릴 수 있게 둔다
  if (!typed || e.timeStamp - typed > 1000) keep(el)
  typed = e.timeStamp
}, true)
addEventListener('input', (e) => {
  if (!el) return
  // 다 지우면 브라우저가 줄바꿈 하나를 남긴다: 비워야 안내 글이 다시 보인다
  if (!e.isComposing && !el.textContent && el.children.length === 1 && el.firstElementChild.localName === 'br') el.innerHTML = ''
  send(el); tell()
}, true)
/** 앱이 장을 더하고 복제할 때 쓰는 것: 장마다 원본의 몇째 상자인지, 자리를 정한 장인지, 폭 */
const deck = () => rwPost({ deck: rwDeck().map((s) => { const c = getComputedStyle(s); return { b: Number(s.getAttribute('data-rw-b') ?? -1), flow: c.position === 'static', w: Math.round(s.offsetWidth || parseFloat(c.width) || 0) } }) })
addEventListener('load', () => {
  deck()
  const n = window.rwEnter, t = Number.isInteger(n) && document.querySelector('[data-rw-n="' + n + '"]')
  if (t) { enter(t); pickBox(boxOf(t)); toText(); tell() }
})
/** 막 더한 글에 커서를 둔다: 감싼 쪽이 이 틀에 초점을 넘긴 뒤라야 한다 (틀이 스스로 초점을 가져오는 것은 브라우저가 막는다) */
function toText() { if (el && document.hasFocus() && Number.isInteger(window.rwEnter)) { window.rwEnter = null; el.focus() } }
addEventListener('focus', toText)
document.addEventListener('selectionchange', () => {
  const s = getSelection()
  if (el && s.rangeCount && el.contains(s.getRangeAt(0).commonAncestorContainer)) { range = s.getRangeAt(0).cloneRange(); tell() }
})
addEventListener('message', (e) => {
  if (e.source !== parent || !e.data) return
  if (e.data.undo) undo()
  else if (e.data.set) for (const [k, v] of Object.entries(e.data.set)) if (CSS[k]) format(k, v)
})
`

/** 감싼 쪽의 스크립트: 앱의 말은 안쪽으로, 안쪽의 말은 앱으로 넘긴다 */
const WRAP = String.raw`${KIDS}
/** 스크립트가 돌기 전 원본의 글들. 틀은 이것과 견주어, 스크립트가 그린 글을 가린다 (drawn) */
const wasOf = (page) => Object.fromEntries([...new DOMParser().parseFromString(page, 'text/html').querySelectorAll('[data-rw-n]')].map((e) => [e.getAttribute('data-rw-n'), lineOf(e)]))
const f = document.querySelector('iframe')
addEventListener('message', (e) => {
  if (e.source === f.contentWindow) { if (e.data && e.data.slides === 1) parent.postMessage(e.data, '*'); return }
  if (e.source !== parent || !e.data) return
  if (typeof e.data.page !== 'string') { f.contentWindow.postMessage(e.data, '*'); return }
  const at = Number(e.data.at), doctype = (DOCTYPE.exec(e.data.page) || [''])[0]
  const enter = Number(e.data.enter ?? -1)
  const go = '\x3cscript>' + (Number.isInteger(at) && at > 0 ? 'location.hash="#' + at + '";' : '') + (Number.isInteger(enter) && enter >= 0 ? 'window.rwEnter=' + enter + ';' : '') + 'window.rwWas=' + JSON.stringify(wasOf(e.data.page)).replace(/</g, '\\u003c') + ';document.currentScript.remove()\x3c/script>'
  f.onload = enter >= 0 || e.data.held === true ?() => { f.blur(); f.focus() } : null
  f.srcdoc = doctype + HEAD + go + e.data.page.slice(doctype.length)
})
parent.postMessage({ slides: 1, ready: true }, '*')
`
/** 스크립트 안에 글로 넣는다: 글 속의 `<`(</script>, <!--)를 바깥 스크립트의 끝이나 주석으로 읽지 않게 */
const js = (s: string) => JSON.stringify(s).replace(/</g, '\\u003c')
const HEAD = `${FRAME_HEAD}<script>(() => {document.currentScript.remove()${PLACE}${EDIT}})()</script>`

export const SLIDE_FRAME = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#fff}iframe{display:block;width:100%;height:100%;border:0}</style><iframe sandbox="allow-scripts"></iframe><script>const DOCTYPE = new RegExp(${js(DOCTYPE.source)}, 'i'), HEAD = ${js(HEAD)}\n${WRAP}</script>`

// ---------- 슬라이드 줄 (12/28 시안 A): 이전 · 이후 장의 작은 그림. 「보기」와 「수정」의 아래에 있다 ----------
// 같은 벽 안의 틀 하나에서 장을 모두 줄여 그린다. 슬라이드의 스크립트는 앱이 빼고 넣는다. 앱에는 누른 장의 번호와 장의 수만 알린다
const STRIP = String.raw`
const W = 92, H = 52
const css = document.createElement('style')
css.textContent = 'html,body{all:initial!important;display:block!important;height:100%!important;overflow:hidden!important;background:transparent!important}'
  + '#rw-row{all:initial;display:flex;align-items:center;gap:10px;height:100%;box-sizing:border-box;padding:0 6px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none}'
  + '#rw-row>:first-child{margin-left:auto}#rw-row>:last-child{margin-right:auto}'
  + '.rw-th{all:initial;flex:none;display:flex;gap:5px;cursor:pointer;content-visibility:auto;contain-intrinsic-size:110px 60px;padding:4px 3px}.rw-th em{all:initial;font:11px system-ui,sans-serif;color:#80868f;cursor:pointer}'
  + '.rw-pic{all:initial;position:relative;width:' + W + 'px;height:' + H + 'px;overflow:hidden;background:#fff;border-radius:3px;outline:1px solid #8888;cursor:pointer}.rw-th.cur .rw-pic{outline:2px solid #a21caf;outline-offset:1px}.rw-th:focus-visible .rw-pic{outline:2px solid #1d6fd1;outline-offset:2px}'
  + '.rw-in{all:initial;position:absolute;left:0;top:0;width:1280px;height:720px;transform-origin:0 0;pointer-events:none}'
const over = { position: 'static', transform: 'none', width: 'auto', height: 'auto', margin: '0', padding: '0', opacity: '1', visibility: 'visible', overflow: 'visible' }
const put = (e, o) => { for (const [k, v] of Object.entries(o)) e.style.setProperty(k, v, 'important') }
let slides = []
slides = (${SLIDES_IN})().filter((s) => !s.parentElement.closest('[data-rw-s]') && (s.dataset.rwS = '1'))
const row = document.createElement('div'), pics = []
row.id = 'rw-row'
slides.forEach((s, i) => {
  // 바깥 상자의 모양(글꼴 · 색)이 이어지게 껍데기만 옮긴다
  let inner = s
  const up = []
  for (let p = s.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) up.push(p.cloneNode(false))
  const th = document.createElement('div'), n = document.createElement('em'), pic = document.createElement('div'), box = document.createElement('div')
  th.className = 'rw-th'; pic.className = 'rw-pic'; box.className = 'rw-in'; n.textContent = i + 1
  th.tabIndex = 0; th.setAttribute('role', 'button'); th.setAttribute('aria-label', String(i + 1))
  th.onclick = () => parent.postMessage({ strip: 1, pick: i + 1 }, '*')
  th.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); th.onclick() } }
  pics.push([s, box])
  s.dataset.rwShown = getComputedStyle(s).display === 'none' ? 'block' : ''
  for (const c of up) { put(c, { ...over, display: 'block' }); c.append(inner); inner = c }
  box.append(inner); pic.append(box); th.append(n, pic); row.append(th)
})
document.body.replaceChildren(row); document.body.removeAttribute('style'); document.head.append(css)
for (const [s, box] of pics) {
  put(s, { position: 'relative', left: 'auto', top: 'auto', right: 'auto', bottom: 'auto', margin: '0', transform: 'none', opacity: '1', visibility: 'visible', ...(s.dataset.rwShown && { display: s.dataset.rwShown }) })
  const w = s.offsetWidth || 1280
  box.style.transform = 'scale(' + W / w + ')'
}
const show = (n) => {
  [...row.children].forEach((e, i) => { e.classList.toggle('cur', i + 1 === n); if (i + 1 === n) e.setAttribute('aria-current', 'true'); else e.removeAttribute('aria-current') })
  const e = row.children[n - 1]
  if (!e) return
  const a = e.getBoundingClientRect()
  if (a.left < 0 || a.right > innerWidth) row.scrollLeft += a.left - (innerWidth - a.width) / 2
}
addEventListener('message', (e) => { if (e.source === parent && e.data && Number.isInteger(e.data.cur)) show(e.data.cur) })
addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) row.scrollLeft += e.deltaY }, { passive: true })
show(window.rwCur || 1)
parent.postMessage({ strip: 1, count: slides.length }, '*')
`
/** 고칠 때마다 다시 그리므로 새 틀이 다 그려진 뒤에 바꿔 끼운다 (깜빡이지 않게) */
const STRIP_WRAP = String.raw`
let now = null, next = null
addEventListener('message', (e) => {
  if (!e.data) return
  if (e.source === parent) {
    if (typeof e.data.page !== 'string') { if (now) now.contentWindow.postMessage(e.data, '*'); if (next) next.contentWindow.postMessage(e.data, '*'); return }
    if (next) next.remove()
    next = document.createElement('iframe')
    next.setAttribute('sandbox', 'allow-scripts'); next.style.visibility = 'hidden'
    const cur = Number(e.data.cur), doctype = (DOCTYPE.exec(e.data.page) || [''])[0]
    next.srcdoc = doctype + HEAD + (Number.isInteger(cur) ? '\x3cscript>window.rwCur=' + cur + '\x3c/script>' : '') + e.data.page.slice(doctype.length) + TAIL
    document.body.append(next)
    return
  }
  if (e.data.strip !== 1) return
  if (next && e.source === next.contentWindow) { if (now) now.remove(); now = next; next = null; now.style.visibility = '' }
  if (now && e.source === now.contentWindow) parent.postMessage(e.data, '*')
})
parent.postMessage({ strip: 1, ready: true }, '*')
`
export const SLIDE_STRIP = `<!doctype html><meta charset="utf-8"><meta name="color-scheme" content="light"><style>html,body{margin:0;height:100%;background:transparent;overflow:hidden}iframe{position:absolute;inset:0;width:100%;height:100%;border:0}</style><body><script>const DOCTYPE = new RegExp(${js(DOCTYPE.source)}, 'i'), HEAD = ${js(FRAME_HEAD)}, TAIL = ${js(`<script>(() => {${STRIP}})()</script>`)}\n${STRIP_WRAP}</script>`
