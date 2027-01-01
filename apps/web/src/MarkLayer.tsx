import { useRef, useState, type PointerEvent } from 'react'
import { circled, type MarkOn, type PicMark } from './pictureMarks'
import { toView, useMarkPage, type Area } from './markPage'
import { cropDrawn, cropPicture, cropStill } from './attachCrop'
import type { Anchor } from './menuPlace'

/** 그림 위 층: 찍은 위치를 그리고, 켜져 있으면 누르기(점) · 끌기(영역)를 받는다. 꺼져 있으면 그림(시안 html)을 그대로 누른다.
 * 시안 html은 틀 안에서 스크롤하므로 자리를 쪽 전체 기준으로 바꿔 적고, 스크롤하면 표시도 따라 움직인다 (markPage.ts) */
/** still: 시안 html과 같은 이름의 그림 파일. onAdd의 crop: 고른 영역을 자른 그림 (attachCrop.ts, 점이거나 자를 수 없으면 없음) */
export function MarkLayer({ marks, on, still, onAdd }: { marks: PicMark[]; on: boolean; still?: string; onAdd(m: Area, size: MarkOn | undefined, at: Anchor, crop?: string): void }) {
  const [drag, setDrag] = useState<{ x0: number; y0: number; x: number; y: number } | null>(null)
  const layer = useRef<HTMLDivElement>(null)
  const page = useMarkPage(layer)
  const frac = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const clamp = (v: number) => Math.min(1, Math.max(0, v))
    return { x: clamp((e.clientX - r.left) / (r.width || 1)), y: clamp((e.clientY - r.top) / (r.height || 1)) }
  }
  const up = async (e: PointerEvent<HTMLDivElement>) => {
    if (!drag) return
    const el = e.currentTarget, img = el.parentElement?.querySelector('img')
    const size = img?.naturalWidth ? { w: img.naturalWidth, h: img.naturalHeight } : undefined
    const w = Math.abs(drag.x - drag.x0), h = Math.abs(drag.y - drag.y0)
    // 1%보다 작게 끌면 점
    const m = w < 0.01 && h < 0.01 ? { x: drag.x0, y: drag.y0, w: 0, h: 0 } : { x: Math.min(drag.x, drag.x0), y: Math.min(drag.y, drag.y0), w, h }
    // 화면에서의 자리: 댓글 칸이 그 옆에 열린다 (점은 동그라미 크기만큼)
    const r = el.getBoundingClientRect(), pad = m.w || m.h ? 4 : 12
    const at = { left: r.left + m.x * r.width - pad, right: r.left + (m.x + m.w) * r.width + pad, top: r.top + m.y * r.height - pad, bottom: r.top + (m.y + m.h) * r.height + pad }
    setDrag(null)
    const frame = page.frame()
    if (!frame) return onAdd(m, size, at, img ? cropPicture(img, m) : undefined)
    const found = await page.place(frame, m)
    // 그림 파일이 쪽과 다른 모양이면(창 높이가 다르면 흔하다) 쪽이 넘긴 지금 모습에서 자른다
    const crop = (found && still ? await cropStill(still, found.mark, found.size) : undefined) ?? (found?.drawn ? await cropDrawn(found.drawn, m) : undefined)
    // 묻는 동안 다른 그림으로 넘겼으면 버린다
    if (el.isConnected) onAdd(found?.mark ?? m, found?.size ?? 'part', at, crop)
  }
  const box = (m: Area) => ({ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%` })
  return (
    <div ref={layer} className={`pc-marks${on ? ' on' : ''}${page.view ? ' scrolls' : ''}`} data-ui="찍은 위치"
      onPointerDown={on ? (e) => { e.currentTarget.setPointerCapture(e.pointerId); const f = frac(e); setDrag({ x0: f.x, y0: f.y, ...f }) } : undefined}
      onPointerMove={on && drag ? (e) => { const f = frac(e); setDrag((d) => d && { ...d, ...f }) } : undefined}
      onPointerUp={on ? (e) => void up(e) : undefined}>
      {marks.map((m) => (
        <span key={m.n} className={`pc-mark${m.w || m.h ? ' area' : ''}`} style={box(page.view ? toView(m, page.view) : m)}>
          <b className="pc-mark-n">{circled(m.n)}</b>
        </span>
      ))}
      {drag && <span className="pc-mark area drawing" style={box({ x: Math.min(drag.x, drag.x0), y: Math.min(drag.y, drag.y0), w: Math.abs(drag.x - drag.x0), h: Math.abs(drag.y - drag.y0) })} />}
    </div>
  )
}
