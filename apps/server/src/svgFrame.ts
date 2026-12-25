// svg 작업물의 레전드 · 글을 끄는 가둔 틀 (명세 122). svg에는 스크립트가 들어 있을 수 있어 앱 화면에 직접 심지 않는다.
// - 이 쪽은 늘 같다. svg 글은 앱이 postMessage로 넣고, 틀은 「몇째 요소를 얼마나 옮겼나 · 무슨 글로 바꿨나」만 돌려준다. 원본은 앱(svgEdit.ts)이 고친다.
// - 웹 쪽의 틀(outputFrame.ts)보다 좁다: CSP가 아래 스크립트 하나(해시)만 돌려 svg 안의 스크립트와 on… 속성은 돌지 않는다. sandbox라 앱의 저장소 · API에도 닿지 못한다
import crypto from 'node:crypto'

/** 끌 수 있는 것: 레전드, 글(축의 눈금 글은 뺀다: 옮기면 값이 틀린다), 화살표 달린 주석(글과 화살표를 함께) */
const SCRIPT = String.raw`
'use strict'
const host = document.getElementById('host'), layer = document.getElementById('layer')
let all = [], drag = null, editing = null
const post = (m) => parent.postMessage({ svgFrame: 1, ...m }, '*')
const box = (els) => { const r = els.map((e) => e.getBoundingClientRect()); const l = Math.min(...r.map((b) => b.left)), t = Math.min(...r.map((b) => b.top)); return { l, t, w: Math.max(...r.map((b) => b.right)) - l, h: Math.max(...r.map((b) => b.bottom)) - t } }
const LEGEND = 'g[id^="legend" i], g[class*="legend" i]'
const plain = (e) => e.localName !== 'title' && e.childNodes.length > 0 && [...e.childNodes].every((n) => n.nodeType === 3 || n.nodeType === 4)
const words = (e) => { const c = [...e.childNodes].find((n) => n.nodeType === 8); return ((e.querySelector('text') || e.localName === 'text' ? e.textContent : c ? c.data : '') || '').trim().replace(/\s+/g, ' ').slice(0, 40) || e.id }
const arrowOf = (e) => { const p = e.previousElementSibling; if (!p || !/^patch_/.test(p.id)) return []; const d = p.querySelector('path')?.getAttribute('d') || ''; return /[QC]/.test(d) && !/z/i.test(d) ? [p] : [] }
function find(svg) {
  const out = []
  for (const g of svg.querySelectorAll(LEGEND)) if (!g.parentElement.closest(LEGEND)) out.push({ kind: 'legend', name: g.id, els: [g] })
  const seen = new Set()
  for (const e of svg.querySelectorAll('g[id^="text_"], text')) {
    const g = e.closest('g[id^="text_"]') || e
    if (seen.has(g) || g.closest(LEGEND) || g.closest('[id*="tick"]') || g.closest('defs')) continue
    seen.add(g); out.push({ kind: 'text', name: words(g), els: [g, ...arrowOf(g)] })
  }
  return out.filter((x) => { const b = box(x.els); return b.w > 0 && b.h > 0 })
}
function place(b, x) { const r = box(x.els); Object.assign(b.style, { left: r.l + scrollX - 3 + 'px', top: r.t + scrollY - 3 + 'px', width: r.w + 6 + 'px', height: r.h + 6 + 'px' }) }
/** 화면의 (sx, sy)px가 그 요소의 부모 좌표로 얼마인가 */
function units(e, sx, sy) { const m = e.parentNode.getScreenCTM(), d = m.a * m.d - m.b * m.c; return { x: (m.d * sx - m.c * sy) / d, y: (m.a * sy - m.b * sx) / d } }
const moved = (x, sx, sy) => { const u = units(x.els[0], sx, sy); if (Math.hypot(sx, sy) >= 1) post({ move: x.els.map((e) => all.indexOf(e)), dx: u.x, dy: u.y, kind: x.kind, name: x.name }) }
function edit(x, at) {
  const texts = x.els.flatMap((e) => [e, ...e.querySelectorAll('*')]).filter((e) => e.closest('text') && plain(e))
  const hit = texts.length < 2 || !at ? texts[0] : texts.find((e) => { const r = e.getBoundingClientRect(); return at.y >= r.top - 2 && at.y <= r.bottom + 2 && at.x >= r.left - 2 && at.x <= r.right + 2 })
  if (!hit) return
  editing?.remove()
  const r = hit.getBoundingClientRect(), i = document.createElement('input')
  editing = i; i.value = hit.textContent; layer.append(i)
  Object.assign(i.style, { left: r.left + scrollX - 5 + 'px', top: r.top + scrollY - 4 + 'px', width: Math.max(90, r.width + 30) + 'px', height: r.height + 8 + 'px', fontSize: Math.max(12, r.height * 0.75) + 'px' })
  const end = (keep) => { if (editing !== i) return; editing = null; const v = i.value; i.remove(); if (keep && v.trim() && v !== hit.textContent) post({ text: all.indexOf(hit), value: v, name: v.slice(0, 40) }) }
  i.addEventListener('blur', () => end(true))
  i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.isComposing) return; if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false) })
  i.focus(); i.select()
}
function show(src) {
  const doc = new DOMParser().parseFromString(src, 'image/svg+xml')
  const focus = document.activeElement?.dataset?.at
  if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'svg') { post({ bad: true }); return }
  all = [...doc.querySelectorAll('*')]
  const count = all.length
  for (const e of doc.querySelectorAll('script, iframe, object, embed, meta, base, link')) e.remove()
  // 옮겨 심어도 같은 요소라 차례(all)가 그대로다
  const root = doc.documentElement
  document.adoptNode(root); host.replaceChildren(root)
  if (!root.getAttribute('viewBox')) { const w = parseFloat(root.getAttribute('width')), h = parseFloat(root.getAttribute('height')); if (w && h) root.setAttribute('viewBox', '0 0 ' + w + ' ' + h) }
  root.style.width = '100%'; root.style.height = 'auto'; root.style.maxHeight = 'calc(100vh - 24px)'
  editing = null; layer.replaceChildren()
  const items = find(root)
  items.forEach((x, n) => {
    const b = document.createElement('button')
    b.type = 'button'; b.dataset.at = n; b.dataset.kind = x.kind; b.title = x.name; b.setAttribute('aria-label', x.name); place(b, x)
    b.addEventListener('pointerdown', (e) => { if (e.button) return; b.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, was: x.els.map((g) => g.getAttribute('transform')) } })
    b.addEventListener('pointermove', (e) => { if (!drag) return; const u = units(x.els[0], e.clientX - drag.x, e.clientY - drag.y); x.els.forEach((g, k) => g.setAttribute('transform', 'translate(' + u.x + ' ' + u.y + ') ' + (drag.was[k] || ''))); place(b, x) })
    b.addEventListener('pointerup', (e) => { if (!drag) return; const d = drag; drag = null; x.els.forEach((g, k) => (d.was[k] === null ? g.removeAttribute('transform') : g.setAttribute('transform', d.was[k]))); const sx = e.clientX - d.x, sy = e.clientY - d.y; if (Math.hypot(sx, sy) < 1) place(b, x); else moved(x, sx, sy) })
    b.addEventListener('pointercancel', () => { if (!drag) return; x.els.forEach((g, k) => (drag.was[k] === null ? g.removeAttribute('transform') : g.setAttribute('transform', drag.was[k]))); drag = null; place(b, x) })
    b.addEventListener('dblclick', (e) => edit(x, { x: e.clientX, y: e.clientY }))
    b.addEventListener('keydown', (e) => {
      const s = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], k = e.shiftKey ? 10 : 1
      if (s) { e.preventDefault(); moved(x, s[0] * k, s[1] * k) } else if (e.key === 'Enter') { e.preventDefault(); edit(x) }
    })
    layer.append(b)
    if (String(n) === focus) b.focus()
  })
  post({ count, items: items.length, shapes: !root.querySelector('text') && !!root.querySelector('g[id^="text_"]') })
}
let last = ''
addEventListener('message', (e) => { if (e.source === parent && typeof e.data?.svg === 'string') { last = e.data.svg; show(last) } })
addEventListener('resize', () => { if (last && !drag && !editing) show(last) })
addEventListener('click', (e) => e.preventDefault(), true)
addEventListener('keydown', (e) => { const k = e.key.toLowerCase(); if ((e.metaKey || e.ctrlKey) && (k === 's' || k === 'z')) { e.preventDefault(); post({ key: k, shift: e.shiftKey }) } })
post({ ready: true })
`

const STYLE = 'html,body{margin:0;background:#fff}body{padding:12px;box-sizing:border-box;min-height:100vh;display:flex;align-items:center}#host{width:100%}#host svg{display:block;margin:auto}#layer button{position:absolute;padding:0;border:1px dashed #a21caf80;border-radius:3px;background:none;cursor:grab;touch-action:none}#layer button:is(:hover,:focus-visible){border:1.5px solid #a21caf;background:#a21caf14;outline:0}#layer button:active{cursor:grabbing}#layer input{position:absolute;z-index:2;box-sizing:border-box;padding:0 4px;border:2px solid #a21caf;background:#fff;color:#111}'

export const SVG_FRAME = `<!doctype html><meta charset="utf-8"><style>${STYLE}</style><div id="host"></div><div id="layer"></div><script>${SCRIPT}</script>`
export const SVG_FRAME_CSP = [
  "default-src 'none'",
  `script-src 'sha256-${crypto.createHash('sha256').update(SCRIPT).digest('base64')}'`,
  "style-src 'unsafe-inline'", 'img-src data:', 'font-src data:', "form-action 'none'", "frame-ancestors 'self'", 'sandbox allow-scripts',
].join('; ')
