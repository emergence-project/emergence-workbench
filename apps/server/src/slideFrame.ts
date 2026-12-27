// HTML 슬라이드의 글을 보던 자리에서 고치는 가둔 틀 (12/27 시안 A). 웹 쪽의 틀(outputFrame.ts)과 같은 CSP · sandbox 안에서 돈다.
// - 감싼 쪽은 늘 같다. 앱이 postMessage로 넣은 슬라이드(글마다 번호 data-rw-n, 그 안의 태그마다 data-rw-t를 붙인 사본)를 srcdoc으로 그린다.
// - 틀은 「몇째 글이 어떤 조각들로 바뀌었나」만 돌려준다. 원본은 앱(web slideEdit.ts)이 고친다.
// - 슬라이드의 스크립트도 같은 틀에서 돌아 거짓 말을 보낼 수 있다. 그래서 앱은 받은 말을 믿지 않고(번호 · 색 · 크기만 받는다), 저장은 사용자가 막대에서 누를 때만 한다
import { DOCTYPE, FRAME_HEAD } from './outputFrame.js'

/** 지금 보는 장을 앱에 알리고, 앱이 말한 장(hash)에서 연다: 「보기」와 「수정」을 오가도 같은 장이다 */
const PLACE = String.raw`
const rwPost = (m) => parent.postMessage({ slides: 1, ...m }, '*')
const rwSlides = () => { try { return [...document.querySelectorAll(document.querySelector('meta[name="hz:slide-selector"]').content)] } catch { return [] } }
const rwAt = () => { const all = rwSlides(); for (const e of document.elementsFromPoint(innerWidth / 2, innerHeight / 2)) { const i = all.findIndex((s) => s.contains(e)); if (i >= 0) return i + 1 } return 0 }
let rwLast = 0
setInterval(() => { const n = rwAt(); if (n && n !== rwLast) { rwLast = n; rwPost({ at: n }) } }, 400)
`
/** 「보기」의 틀(outputFrame)에 넣는 줄. 그 틀의 감싼 쪽에는 말을 넘겨 줄 스크립트가 없어 바로 앱(parent.parent)에 보낸다 */
export const slidePlace = (at: number): string => `<script>(() => {document.currentScript.remove()${at ? `;location.hash = '#${at}'` : ''}${PLACE.replace('parent.postMessage', 'parent.parent.postMessage')}})()</script>`

const EDIT = String.raw`
const TEXT = '[data-rw-n]', CSS = { color: 'color', size: 'fontSize', bold: 'fontWeight' }
let el = null, range = null, typed = 0
const first = new Map(), past = []
const css = document.createElement('style')
css.textContent = TEXT + ':hover{outline:2px dashed #a21caf80;outline-offset:6px;cursor:text}.rw-on{outline:3px solid #a21caf!important;outline-offset:6px}.rw-on::selection,.rw-on *::selection{background:#a21caf40}'
document.head.append(css)
const styleOf = (e) => { try { return JSON.parse(e.getAttribute('data-rw-s')) || undefined } catch { return undefined } }
/** 앱에 보내는 조각: 글, 원본에 있던 태그(번호), 새로 칠한 글, 줄바꿈. 그 밖의 태그는 벗기고 글만 보낸다 */
const kids = (e) => [...e.childNodes].flatMap((n) => {
  if (n.nodeType === 3) return n.data ? [n.data] : []
  if (n.nodeType !== 1) return []
  const t = n.getAttribute('data-rw-t'), s = styleOf(n)
  if (t !== null) return [{ t: Number(t), ...(s && { s }), c: kids(n) }]
  if (n.localName === 'br') return n.nextSibling ? [{ br: 1 }] : []
  return s ? [{ s, c: kids(n) }] : kids(n)
})
const pack = (e) => ({ n: Number(e.getAttribute('data-rw-n')), s: styleOf(e), c: kids(e) })
const send = (e) => { const m = pack(e); rwPost({ edit: { ...m, same: JSON.stringify(m) === first.get(m.n), name: e.textContent.trim().replace(/\s+/g, ' ').slice(0, 30) } }) }
function tell() {
  if (!el) { rwPost({ state: null, undo: past.length }); return }
  let at = el
  if (range && el.contains(range.startContainer)) {
    let c = range.startContainer
    // 고른 글이 앞 글자의 끝에서 시작하면 그다음 글의 모양을 본다
    if (!range.collapsed) c = texts()[0] || c
    at = c.nodeType === 1 ? c : c.parentElement
  }
  const s = getComputedStyle(at)
  rwPost({ state: { color: s.color, size: Math.round(parseFloat(s.fontSize)), bold: Number(s.fontWeight) >= 600 }, undo: past.length })
}
function keep(e) { past.push({ e, html: e.innerHTML, s: e.getAttribute('data-rw-s'), style: e.getAttribute('style') }); if (past.length > 200) past.shift() }
function undo() {
  const p = past.pop()
  if (!p) return
  const put = (k, v) => (v === null ? p.e.removeAttribute(k) : p.e.setAttribute(k, v))
  p.e.innerHTML = p.html; put('data-rw-s', p.s); put('style', p.style)
  range = null; typed = 0
  const i = rwSlides().findIndex((s) => s.contains(p.e)) + 1
  if (i && i !== rwAt()) location.hash = '#' + i
  if (el !== p.e) leave()
  send(p.e); tell()
}
function leave() { if (!el) return; el.classList.remove('rw-on'); el.contentEditable = 'false'; el.blur(); el = null; range = null; typed = 0; tell() }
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
const textAt = (e) => (e.target instanceof Element ? e.target.closest(TEXT) : null)
let down = false
addEventListener('pointerdown', (e) => {
  down = false
  const t = textAt(e)
  if (t) { enter(t); down = true; stop(e); return }
  // 고치던 글 밖의 빈 곳을 누르면 고치기만 끝낸다. 장은 넘어가지 않는다 (넘기는 단추 · 링크는 제 일을 한다)
  if (el) { down = !(e.target instanceof Element && e.target.closest('button, a, input, select, label, [role="button"]')); leave(); if (down) stop(e) }
}, true)
for (const k of ['mousedown', 'pointerup', 'mouseup', 'dblclick', 'touchstart', 'touchend']) addEventListener(k, (e) => { if (down || textAt(e)) stop(e) }, true)
addEventListener('click', (e) => { if (down || textAt(e)) { e.preventDefault(); stop(e); tell() } }, true)
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey
  if (mod && k === 's') { e.preventDefault(); stop(e); return }
  if (mod && k === 'z') { e.preventDefault(); stop(e); if (!e.shiftKey) undo(); return }
  if (!el) return
  stop(e)
  if (e.isComposing) return
  if (e.key === 'Escape') leave()
  else if (mod && k === 'b') { e.preventDefault(); const at = range && !range.collapsed ? texts()[0]?.parentElement || el : el; format('bold', Number(getComputedStyle(at).fontWeight) < 600) }
}, true)
for (const k of ['keyup', 'keypress']) addEventListener(k, (e) => { if (el) stop(e) }, true)
addEventListener('beforeinput', (e) => {
  if (!el || !el.contains(e.target)) return
  if (/^history/.test(e.inputType)) { e.preventDefault(); return }
  if (e.timeStamp - typed > 1000) keep(el)
  typed = e.timeStamp
}, true)
addEventListener('input', () => { if (el) { send(el); tell() } }, true)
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
const WRAP = String.raw`
const f = document.querySelector('iframe')
addEventListener('message', (e) => {
  if (e.source === f.contentWindow) { if (e.data && e.data.slides === 1) parent.postMessage(e.data, '*'); return }
  if (e.source !== parent || !e.data) return
  if (typeof e.data.page !== 'string') { f.contentWindow.postMessage(e.data, '*'); return }
  const at = Number(e.data.at), doctype = (DOCTYPE.exec(e.data.page) || [''])[0]
  const go = Number.isInteger(at) && at > 0 ? '\x3cscript>location.hash="#' + at + '";document.currentScript.remove()\x3c/script>' : ''
  f.srcdoc = doctype + HEAD + go + e.data.page.slice(doctype.length)
})
parent.postMessage({ slides: 1, ready: true }, '*')
`
/** 스크립트 안에 글로 넣는다: 글 속의 `<`(</script>, <!--)를 바깥 스크립트의 끝이나 주석으로 읽지 않게 */
const js = (s: string) => JSON.stringify(s).replace(/</g, '\\u003c')
const HEAD = `${FRAME_HEAD}<script>(() => {document.currentScript.remove()${PLACE}${EDIT}})()</script>`

export const SLIDE_FRAME = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#fff}iframe{display:block;width:100%;height:100%;border:0}</style><iframe sandbox="allow-scripts"></iframe><script>const DOCTYPE = new RegExp(${js(DOCTYPE.source)}, 'i'), HEAD = ${js(HEAD)}\n${WRAP}</script>`
