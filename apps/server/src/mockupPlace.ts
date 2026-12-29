// 크게 본 시안 html의 자리 (12/27 피드백): 시안은 출처 없는 틀에서 스스로 스크롤하므로 앱은 어디를 보고 있는지 알 수 없다.
// 그래서 앱이 여는 주소(?place=1)에만 짧은 스크립트를 넣어, 쪽이 스크롤한 거리와 쪽 전체 크기, 표시한 영역 안의 글을 앱에 알린다.
// 새 창으로 여는 시안과 파일은 그대로다. 시안의 스크립트도 같은 틀에서 돌아 거짓 말을 보낼 수 있으니, 받는 쪽(web markPage.ts)은 수와 글만 골라 받는다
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
  let text = ''
  try { text = textIn(l - pad, t - pad, l + m.w * innerWidth + pad, t + m.h * innerHeight + pad) } catch {}
  parent.postMessage({ rwPlace: place(), id: m.id, text }, '*')
})
})()</script>`

/** 시안 html에 위 스크립트를 넣은 것. doctype 바로 뒤에 넣는다: 앞에 두면 옛 방식(quirks)으로 그려진다 */
export function withMockupPlace(html: string): string {
  const doctype = DOCTYPE.exec(html)?.[0] ?? ''
  return `${doctype}${PLACE}${html.slice(doctype.length)}`
}
