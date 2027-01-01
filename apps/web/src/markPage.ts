import { useEffect, useState, type RefObject } from 'react'
import type { PicMark, PicSize } from './pictureMarks'

/**
 * 크게 본 시안 html의 자리 (12/27 피드백): 시안은 출처 없는 틀 안에서 스스로 스크롤한다. 틀 안의 쪽이 알려 준 거리와 크기(서버 mockupPlace.ts)로
 * 보이는 창의 자리를 쪽 전체의 자리로 바꾼다. 시안의 스크립트도 같은 틀에서 말할 수 있으니 수와 글만 받는다
 */
export type Area = Omit<PicMark, 'n'>
/** 보이는 창이 쪽 전체에서 차지하는 자리(0–1)와 쪽 전체의 px 크기 */
export interface PageView extends Area { size: { w: number; h: number } }

/** 모르는 값의 한 칸 (없으면 undefined) */
const field = (o: unknown, k: string): unknown => (typeof o === 'object' && o !== null ? Reflect.get(o, k) : undefined)

/** 틀이 보낸 말에서 자리를 읽는다. 모양이 틀리면 없음 */
export function pageView(data: unknown): PageView | undefined {
  const p = field(data, 'rwPlace')
  const num = (k: string) => { const v = field(p, k); return typeof v === 'number' && Number.isFinite(v) ? v : NaN }
  const x = num('x'), y = num('y'), vw = num('vw'), vh = num('vh'), w = num('w'), h = num('h')
  if (!(vw > 0 && vh > 0 && w > 0 && h > 0) || Number.isNaN(x + y)) return undefined
  return { x: x / w, y: y / h, w: vw / w, h: vh / h, size: { w: Math.round(w), h: Math.round(h) } }
}

const clamp = (v: number) => Math.min(1, Math.max(0, v))
/** 보이는 창 안의 자리 → 쪽 전체의 자리 */
export function toPage(m: Area, v: PageView): Area {
  const x = clamp(v.x + m.x * v.w), y = clamp(v.y + m.y * v.h)
  return { x, y, w: clamp(v.x + (m.x + m.w) * v.w) - x, h: clamp(v.y + (m.y + m.h) * v.h) - y }
}
/** 쪽 전체의 자리 → 지금 보이는 창 안의 자리 (스크롤해 벗어났으면 0–1 밖) */
export const toView = (m: Area, v: PageView): Area => ({ x: (m.x - v.x) / v.w, y: (m.y - v.y) / v.h, w: m.w / v.w, h: m.h / v.h })

/** 답을 기다리는 한도(ms): 보통은 바로 온다. 느린 컴퓨터에서 헛되이 포기하지 않게 넉넉히 둔다 */
const WAIT = 1500
let asks = 0

/** 틀의 답. drawn: 보이는 창을 그린 svg 글 (영역일 때만, 쪽이 그리지 못하면 없음). 그림으로만 연다 (attachCrop.ts cropDrawn) */
interface Placed { view: PageView; mark: Area; size: PicSize; drawn?: string }

/** 표시한 자리(보이는 창 안)를 틀에 물어 쪽 전체의 자리 · 크기 · 그 안의 글로 바꾼다. 답이 없으면(스크립트가 없는 쪽으로 옮겨 감) 없음 */
function ask(frame: HTMLIFrameElement, m: Area): Promise<Placed | undefined> {
  return new Promise((done) => {
    const id = ++asks
    const end = (r?: Placed) => { clearTimeout(timer); window.removeEventListener('message', hear); done(r) }
    const hear = (e: MessageEvent<unknown>) => {
      if (e.source !== frame.contentWindow) return
      const view = pageView(e.data), text = field(e.data, 'text'), drawn = field(e.data, 'drawn')
      if (!view || field(e.data, 'id') !== id) return
      end({ view, ...(typeof drawn === 'string' && { drawn }), mark: toPage(m, view), size: { ...view.size, page: true, ...(typeof text === 'string' && text && { text: text.replace(/\s+/g, ' ').slice(0, 400) }) } })
    }
    const timer = setTimeout(() => end(), WAIT)
    window.addEventListener('message', hear)
    frame.contentWindow?.postMessage({ rwMark: m.w || m.h ? { ...m, id } : { x: m.x, y: m.y, w: 0, h: 0, id } }, '*')
  })
}

/** 표시 층(layer) 옆의 시안 html. 그림이면 frame()이 없다 */
export function useMarkPage(layer: RefObject<HTMLElement | null>) {
  const [view, setView] = useState<PageView>()
  const frame = () => layer.current?.parentElement?.querySelector<HTMLIFrameElement>('.gallery-html iframe') ?? undefined
  useEffect(() => {
    const hear = (e: MessageEvent<unknown>) => {
      const f = frame()
      if (!f || e.source !== f.contentWindow) return
      const v = pageView(e.data)
      if (v) setView(v)
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- frame은 ref만 읽는다
  return {
    view, frame,
    place: async (f: HTMLIFrameElement, m: Area) => { const r = await ask(f, m); setView(r?.view); return r },
  }
}
