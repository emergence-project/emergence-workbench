import { useState, type PointerEvent } from 'react'
import { circled, type PicMark, type PicSize } from './pictureMarks'
import type { Anchor } from './menuPlace'

/** 그림 위 층: 찍은 위치를 그리고, 켜져 있으면 누르기(점) · 끌기(영역)를 받는다. 꺼져 있으면 그림(시안 html)을 그대로 누른다 */
export function MarkLayer({ marks, on, onAdd }: { marks: PicMark[]; on: boolean; onAdd(m: Omit<PicMark, 'n'>, size: PicSize | undefined, at: Anchor): void }) {
  const [drag, setDrag] = useState<{ x0: number; y0: number; x: number; y: number } | null>(null)
  const frac = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const clamp = (v: number) => Math.min(1, Math.max(0, v))
    return { x: clamp((e.clientX - r.left) / (r.width || 1)), y: clamp((e.clientY - r.top) / (r.height || 1)) }
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag) return
    const img = e.currentTarget.parentElement?.querySelector('img')
    const size = img?.naturalWidth ? { w: img.naturalWidth, h: img.naturalHeight } : undefined
    const w = Math.abs(drag.x - drag.x0), h = Math.abs(drag.y - drag.y0)
    // 1%보다 작게 끌면 점
    const m = w < 0.01 && h < 0.01 ? { x: drag.x0, y: drag.y0, w: 0, h: 0 } : { x: Math.min(drag.x, drag.x0), y: Math.min(drag.y, drag.y0), w, h }
    // 화면에서의 자리: 댓글 칸이 그 옆에 열린다 (점은 동그라미 크기만큼)
    const r = e.currentTarget.getBoundingClientRect(), pad = m.w || m.h ? 4 : 12
    onAdd(m, size, { left: r.left + m.x * r.width - pad, right: r.left + (m.x + m.w) * r.width + pad, top: r.top + m.y * r.height - pad, bottom: r.top + (m.y + m.h) * r.height + pad })
    setDrag(null)
  }
  const box = (m: { x: number; y: number; w: number; h: number }) => ({ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%` })
  return (
    <div className={`pc-marks${on ? ' on' : ''}`} data-ui="찍은 위치"
      onPointerDown={on ? (e) => { e.currentTarget.setPointerCapture(e.pointerId); const f = frac(e); setDrag({ x0: f.x, y0: f.y, ...f }) } : undefined}
      onPointerMove={on && drag ? (e) => { const f = frac(e); setDrag((d) => d && { ...d, ...f }) } : undefined}
      onPointerUp={on ? up : undefined}>
      {marks.map((m) => (
        <span key={m.n} className={`pc-mark${m.w || m.h ? ' area' : ''}`} style={box(m)}>
          <b className="pc-mark-n">{circled(m.n)}</b>
        </span>
      ))}
      {drag && <span className="pc-mark area drawing" style={box({ x: Math.min(drag.x, drag.x0), y: Math.min(drag.y, drag.y0), w: Math.abs(drag.x - drag.x0), h: Math.abs(drag.y - drag.y0) })} />}
    </div>
  )
}
