// tikz 작업물의 그림 (명세 122): 서버가 TeX로 그린 PDF 한 쪽을 그림으로 바꾸고, 끌 수 있는 자리의 화면 위치를 셈한다
import { tikzPoints } from '@rw/core'
import type { OutputDrawing } from '@rw/core/contract/outputs'
import { loadPdfjs } from './pdfjs'

export interface DrawnTikz { src: string; /** 화면에서의 원래 폭(px): 종이 크기의 두 배 */ width: number; points: OutputDrawing['points'] }

export async function drawTikz(d: OutputDrawing): Promise<DrawnTikz> {
  const pdfjs = await loadPdfjs()
  const loading = pdfjs.getDocument({ data: Uint8Array.from(atob(d.pdf), (c) => c.charCodeAt(0)) })
  try {
    const page = await (await loading.promise).getPage(1)
    const paper = page.getViewport({ scale: 1 })
    // 확대해도 흐리지 않게 넉넉히 (긴 쪽 4096px까지)
    const vp = page.getViewport({ scale: Math.min(6, 4096 / Math.max(paper.width, paper.height)) })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height)
    const g = canvas.getContext('2d')
    if (!g) throw new Error('canvas')
    await page.render({ canvasContext: g, viewport: vp, canvas }).promise
    return { src: canvas.toDataURL('image/png'), width: Math.round(paper.width * 2), points: d.points }
  } finally { void loading.destroy().catch(() => { /* 이미 닫힘 */ }) }
}

export interface Handle { name: string; x: number; y: number; left: number; top: number; unit: [number, number, number, number] }

/** 지금 글의 숫자로 손잡이 자리를 셈한다. 그림은 조금 늦게 다시 그려지므로, 그린 때(from)와 달라진 만큼 옮겨 둔다 */
export function handlesOf(points: OutputDrawing['points'], from: string, now: string): Handle[] {
  const was = new Map(tikzPoints(from).map((p) => [p.name, p])), is = new Map(tikzPoints(now).map((p) => [p.name, p]))
  return points.flatMap((p) => {
    const a = was.get(p.name), b = is.get(p.name)
    if (!a || !b) return []
    const dx = b.x - a.x, dy = b.y - a.y, [xl, xt, yl, yt] = p.unit
    return [{ name: p.name, x: b.x, y: b.y, left: p.left + dx * xl + dy * yl, top: p.top + dx * xt + dy * yt, unit: p.unit }]
  })
}

/** 그림에서 (dl, dt)(폭 · 높이의 몫)만큼 끌면 숫자가 얼마가 되나. 늘리거나 돌린 그림도 맞다 */
export function dragTo(h: Handle, dl: number, dt: number): { x: number; y: number } {
  const [a, b, c, d] = h.unit, det = a * d - b * c
  return { x: h.x + (d * dl - c * dt) / det, y: h.y + (a * dt - b * dl) / det }
}
