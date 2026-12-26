// tikz 작업물 편집의 그림 쪽 (명세 122): 고친 글을 바로 다시 그리고, 이름 붙인 자리를 끌면 원본의 그 숫자만 바꾼다
// 라이브러리의 tikz 그림은 같은 그림을 보기만 한다 (TikzPreview, 명세 92 PR 4)
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { moveTikzPoint } from '@rw/core'
import type { OutputDrawing } from '@rw/core/contract/outputs'
import { figuresApi, outputsApi, type OutputRow } from './api'
import { dragTo, drawTikz, handlesOf, type DrawnTikz, type Handle } from './tikzDrawing'
import { t } from './i18n'

/** 글을 멈추고 이만큼 뒤에 다시 그린다 */
const WAIT = 350
/** 화살표 키 한 번에 옮기는 만큼 (⇧는 열 배) */
const STEP = 0.05

/** 글을 멈추면 다시 그린 그림. 오류가 나면 앞 그림을 두고 까닭을 함께 준다. draw는 바뀌지 않는 함수여야 한다 */
function useDrawnTikz(text: string, draw: (text: string) => Promise<OutputDrawing>) {
  const [pic, setPic] = useState<(DrawnTikz & { from: string }) | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const first = useRef(true)
  useEffect(() => {
    let live = true
    const work = async () => {
      try {
        const next = await drawTikz(await draw(text))
        if (live) { setPic({ ...next, from: text }); setErr(null) }
      } catch (e) { if (live) setErr(e instanceof Error ? e.message : String(e)) }
    }
    const wait = window.setTimeout(() => void work(), first.current ? 0 : WAIT)
    first.current = false
    return () => { live = false; window.clearTimeout(wait) }
  }, [draw, text])
  return { pic, err }
}

/** 보기만 하는 미리 보기: 라이브러리 그림의 원본 수정 창 */
export function TikzPreview({ name, text }: { name: string; text: string }) {
  const { pic, err } = useDrawnTikz(text, figuresApi.preview)
  return <div className="text-edit-pv tikz-pv" data-ui="그림 원본 고치기 미리 보기">
    {pic ? <div className="tikz-pic" style={{ width: `min(100%, ${pic.width}px)` }}><img src={pic.src} alt={name} draggable={false} /></div>
      : !err && <p className="muted">{t('그리는 중…', 'Drawing…')}</p>}
    {err && <p className="err tikz-note" role="alert">{err}</p>}
  </div>
}

export function TikzCanvas({ rid, o, text, onMove }: { rid: string; o: OutputRow; text: string; onMove(name: string, next: string): void }) {
  const { pic, err } = useDrawnTikz(text, useCallback((v: string) => outputsApi(rid).drawing(o.id, { text: v }), [rid, o.id]))
  const [drag, setDrag] = useState<{ name: string; dl: number; dt: number } | null>(null)
  const start = useRef<{ x: number; y: number; w: number; h: number } | null>(null)

  const put = (h: Handle, x: number, y: number) => { const next = moveTikzPoint(text, h.name, x, y); if (next !== text) onMove(h.name, next) }
  const down = (h: Handle) => (e: PointerEvent<HTMLButtonElement>) => {
    const box = e.currentTarget.parentElement?.getBoundingClientRect()
    if (e.button !== 0 || !box?.width || !box.height) return
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = { x: e.clientX, y: e.clientY, w: box.width, h: box.height }
    setDrag({ name: h.name, dl: 0, dt: 0 })
  }
  const moved = (e: PointerEvent) => { const s = start.current; return s && { dl: (e.clientX - s.x) / s.w, dt: (e.clientY - s.y) / s.h } }
  const move = (e: PointerEvent) => { const m = moved(e); if (m) setDrag((d) => d && { ...d, ...m }) }
  const up = (h: Handle) => (e: PointerEvent) => {
    const m = moved(e)
    start.current = null; setDrag(null)
    if (m && (m.dl || m.dt)) { const to = dragTo(h, m.dl, m.dt); put(h, to.x, to.y) }
  }
  const key = (h: Handle) => (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key], k = STEP * (e.shiftKey ? 10 : 1)
    if (d) { e.preventDefault(); put(h, h.x + (d[0] ?? 0) * k, h.y + (d[1] ?? 0) * k) }
  }
  const handles = pic ? handlesOf(pic.points, pic.from, text) : []
  return <div className="text-edit-pv tikz-pv" data-ui="작업물 원본 미리 보기">
    {pic ? <div className="tikz-pic" style={{ width: `min(100%, ${pic.width}px)` }}>
      <img src={pic.src} alt={o.name} draggable={false} />
      {handles.map((h) => {
        const by = drag?.name === h.name ? drag : { dl: 0, dt: 0 }, at = by.dl || by.dt ? dragTo(h, by.dl, by.dt) : h
        return <button key={h.name} type="button" className={`tikz-handle${drag?.name === h.name ? ' on' : ''}`} data-ui="끌 자리" data-tip={h.name}
          aria-label={t(`${h.name} 자리 (${at.x.toFixed(2)}, ${at.y.toFixed(2)})`, `${h.name} at (${at.x.toFixed(2)}, ${at.y.toFixed(2)})`)}
          style={{ left: `${(h.left + by.dl) * 100}%`, top: `${(h.top + by.dt) * 100}%` }}
          onPointerDown={down(h)} onPointerMove={move} onPointerUp={up(h)} onPointerCancel={() => { start.current = null; setDrag(null) }} onKeyDown={key(h)} />
      })}
    </div> : !err && <p className="muted">{t('그리는 중…', 'Drawing…')}</p>}
    {err ? <p className="err tikz-note" role="alert">{err}</p>
      : pic && <p className="muted tikz-note">{handles.length ? t('동그라미를 끌면 원본의 그 숫자만 바뀝니다', 'Drag a circle to change only its numbers in the source')
        : t('끌 자리가 없습니다. 원본에 \\coordinate (이름) at (x,y); 꼴로 적은 자리만 끕니다', 'Nothing to drag. Only places written as \\coordinate (name) at (x,y); can be dragged')}</p>}
  </div>
}
