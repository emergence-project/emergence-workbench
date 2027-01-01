// 크게 본 시안 html의 자리 (12/27 피드백): 시안은 출처 없는 틀에서 스스로 스크롤하므로 앱은 어디를 보고 있는지 알 수 없다.
// 그래서 앱이 여는 주소(?place=1)에만 짧은 스크립트를 넣어, 쪽이 스크롤한 거리와 쪽 전체 크기, 표시한 영역 안의 글과 그때의 모습(svg 글)을 앱에 알린다.
// 새 창으로 여는 시안과 파일은 그대로다. 시안의 스크립트도 같은 틀에서 돌아 거짓 말을 보낼 수 있으니, 받는 쪽(web markPage.ts)은 수와 글만 골라 받는다.
// svg는 그림(img)으로만 연다: 그 안의 스크립트와 밖의 주소는 돌지 않는다
import { DOCTYPE } from './outputFrame.js'

const PLACE = String.raw`<script>(() => {
document.currentScript.remove()
if (parent === window) return
const place = () => {
  const e = document.scrollingElement || document.documentElement
  return { x: scrollX, y: scrollY, vw: innerWidth, vh: innerHeight, w: Math.max(e.scrollWidth, innerWidth), h: Math.max(e.scrollHeight, innerHeight) }
}
// 영역(보이는 창의 px)과 겹치는 글: 줄 높이의 반 넘게 든 글만, 가려지거나 잘린 글은 뺀다
const textIn = (l, t, r, b) => {
  const out = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), range = document.createRange()
  for (let n; out.length < 40 && (n = walk.nextNode());) {
    const p = n.parentElement
    if (!n.data.trim() || !p) continue
    range.selectNodeContents(n)
    for (const q of range.getClientRects()) {
      const x0 = Math.max(l, q.left), x1 = Math.min(r, q.right), y0 = Math.max(t, q.top), y1 = Math.min(b, q.bottom)
      if (x1 <= x0 || y1 - y0 < q.height / 2) continue
      if (getComputedStyle(p).pointerEvents !== 'none' && !document.elementsFromPoint((x0 + x1) / 2, (y0 + y1) / 2).includes(p)) continue
      out.push(n.data.trim().slice(0, 120))
      break
    }
  }
  return out.join(' / ').slice(0, 400)
}
// 보이는 창을 그린 svg: 앱은 틀 안을 찍을 수 없어 쪽이 제 모습을 글로 넘긴다. 똑같이 그릴 수 없으면(안쪽만 스크롤한 칸, 스크롤한 쪽의 고정된 칸, 밖의 그림) 넘기지 않는다
const draw = () => {
  const root = document.documentElement, page = document.scrollingElement || root, all = [...root.querySelectorAll('*')]
  if (all.some((e) => e !== page && (e.scrollTop || e.scrollLeft))) return
  if ((scrollX || scrollY) && all.some((e) => /fixed|sticky/.test(getComputedStyle(e).position))) return
  if (root.querySelector('img:not([src^="data:"]), canvas, iframe, video')) return
  const copy = root.cloneNode(true), drop = [...copy.querySelectorAll('script, noscript')], walk = document.createTreeWalker(copy, NodeFilter.SHOW_COMMENT)
  while (walk.nextNode()) drop.push(walk.currentNode)
  for (const n of drop) n.remove()
  const make = (name, at, css) => { const e = document.createElementNS('http://www.w3.org/2000/svg', name); for (const k in at) e.setAttribute(k, at[k]); e.style.cssText += css; return e }
  // svg가 :root가 된다: 시안의 :root[data-theme] · rem이 그대로 먹게 속성과 글자 크기를 옮기고, 시안의 svg 규칙(아이콘 크기 등)은 막는다
  const size = 'width:' + innerWidth + 'px!important;height:' + innerHeight + 'px!important;'
  const own = Object.fromEntries([...root.attributes].filter((a) => !/^(xmlns|on)/.test(a.name)).map((a) => [a.name, a.value]))
  const svg = make('svg', { ...own, width: innerWidth, height: innerHeight },';' + size + 'max-width:none!important;max-height:none!important;min-width:0!important;min-height:0!important;display:block!important;margin:0!important;padding:0!important;border:0!important;transform:none!important;opacity:1!important;font-size:' + getComputedStyle(root).fontSize + '!important')
  const color = getComputedStyle(root).backgroundColor, back = color !== 'rgba(0, 0, 0, 0)' || !document.body ? color : getComputedStyle(document.body).backgroundColor
  svg.append(make('rect', { width: innerWidth, height: innerHeight }, 'stroke:none!important;fill:' + back + '!important'))
  const box = make('foreignObject', { x: -scrollX, y: -scrollY, width: root.clientWidth, height: innerHeight }, 'overflow:visible!important')
  box.append(copy); svg.append(box)
  const text = new XMLSerializer().serializeToString(svg)
  return text.length < 8e6 ? text : undefined
}
let last = ''
const tell = () => { const p = place(), s = JSON.stringify(p); if (s !== last) { last = s; parent.postMessage({ rwPlace: p }, '*') } }
addEventListener('scroll', tell, { passive: true })
addEventListener('resize', tell)
addEventListener('load', tell)
addEventListener('DOMContentLoaded', () => { tell(); new ResizeObserver(tell).observe(document.documentElement) })
addEventListener('message', (e) => {
  const m = e.source === parent && e.data && e.data.rwMark
  if (!m) return
  // 점은 둘레 12px 안의 글
  const pad = m.w || m.h ? 0 : 12, l = m.x * innerWidth, t = m.y * innerHeight
  let text = '', drawn
  try { text = textIn(l - pad, t - pad, l + m.w * innerWidth + pad, t + m.h * innerHeight + pad) } catch {}
  try { if (!pad) drawn = draw() } catch {}
  parent.postMessage({ rwPlace: place(), id: m.id, text, drawn }, '*')
})
})()</script>`

/** 시안 html에 위 스크립트를 넣은 것. doctype 바로 뒤에 넣는다: 앞에 두면 옛 방식(quirks)으로 그려진다 */
export function withMockupPlace(html: string): string {
  const doctype = DOCTYPE.exec(html)?.[0] ?? ''
  return `${doctype}${PLACE}${html.slice(doctype.length)}`
}
