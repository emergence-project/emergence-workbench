import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { PDFDocumentLoadingTask, RenderTask } from 'pdfjs-dist'
import { figuresApi, type FigureRow } from './api/figures'
import { figuresMaybeChanged, forgetFigures } from './figureEmbed'
import { t } from './i18n'
import { loadPdfjs } from './pdfjs'

export type FigurePreviewData = Pick<FigureRow, 'id' | 'kind' | 'name'> & Partial<Pick<FigureRow, 'mtime'>>

// tikz 다시 그리기 (12/14 시안): 그림 화면의 묻는 줄로 TeX 패키지를 설치한 뒤, 못 그렸던 tikz의 주소를 바꿔 다시 받는다.
// 서버는 실패 표시(.err)가 있어도 SVG가 없으면 다시 그리니, 브라우저가 같은 주소를 다시 부르게만 하면 된다
const TIKZ_REDRAW = 'rw-tikz-redraw'
let tikzRound = 0
/** 모든 tikz 미리보기를 다시 받고 그림 목록(못 그린 표시)을 다시 읽는다 */
export function redrawTikz(): void {
  tikzRound++
  forgetFigures()
  window.dispatchEvent(new Event(TIKZ_REDRAW))
}
const onTikzRedraw = (cb: () => void) => { window.addEventListener(TIKZ_REDRAW, cb); return () => window.removeEventListener(TIKZ_REDRAW, cb) }
const tikzRoundNow = () => tikzRound

/** 그림 주소. tikz는 다시 그리기 차례(redraw)를 붙인다 */
export function figurePreviewUrl(fig: Pick<FigurePreviewData, 'id' | 'kind' | 'mtime'>, round: number): string {
  const url = figuresApi.fileUrl(fig.id, fig.mtime)
  return fig.kind === 'tikz' && round ? `${url}&redraw=${round}` : url
}

/** 그림 라이브러리와 카드가 함께 쓰는 미리보기. PDF는 첫 쪽, tikz는 서버가 만든 SVG. */
export function FigurePreview({ fig, big, className = '' }: { fig: FigurePreviewData; big?: boolean; className?: string }) {
  const round = useSyncExternalStore(onTikzRedraw, tikzRoundNow, tikzRoundNow)
  const url = figurePreviewUrl(fig, round)
  // 그림을 바꾸면 이전 그림의 오류·canvas·비동기 작업도 함께 버린다.
  return <FigurePreviewContent key={`${fig.kind}/${url}`} fig={fig} url={url} big={big} className={className} />
}

/** 주소만 아는 그림 (노트 폴더의 그림 · 라이브러리의 작업물 카드): PDF는 첫 쪽을 그린다. 그림 크게 보기가 쓴다 (big=false면 카드 칸) */
export function FigureUrlPreview({ url, pdf, name, page = 1, big = true, className = '' }: { url: string; pdf: boolean; name: string; /** PDF의 몇째 쪽 (넘으면 마지막 쪽) */ page?: number; big?: boolean; className?: string }) {
  return <FigurePreviewContent key={`${url} ${page}`} fig={{ id: url, kind: pdf ? 'pdf' : 'png', name }} url={url} at={page} big={big} className={className} />
}

function FigurePreviewContent({ fig, url, at = 1, big, className }: { fig: FigurePreviewData; url: string; at?: number; big?: boolean; className: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const errorRequest = useRef<AbortController | null>(null)
  useEffect(() => () => errorRequest.current?.abort(), [])
  useEffect(() => {
    const el = canvas.current
    if (fig.kind !== 'pdf' || !el) return
    let live = true
    let loading: PDFDocumentLoadingTask | undefined
    let rendering: RenderTask | undefined
    const destroy = () => {
      const task = loading
      loading = undefined
      if (task) void task.destroy().catch(() => { /* 이미 닫힌 작업 */ })
    }
    void (async () => {
      try {
        const pdfjs = await loadPdfjs()
        if (!live) return
        loading = pdfjs.getDocument({ url })
        const doc = await loading.promise
        if (!live) return
        const page = await doc.getPage(Math.min(at, doc.numPages))
        if (!live) return
        const vp0 = page.getViewport({ scale: 1 })
        const vp = page.getViewport({ scale: ((el.clientWidth || el.width) * window.devicePixelRatio) / vp0.width })
        el.width = vp.width; el.height = vp.height
        const g = el.getContext('2d')
        if (g) {
          rendering = page.render({ canvasContext: g, viewport: vp, canvas: el })
          await rendering.promise
        }
      } catch (e) { if (live) setFailed((e as Error).message) }
      finally { destroy() }
    })()
    return () => { live = false; rendering?.cancel(); destroy() }
  }, [fig.kind, url, at])
  const onError = () => {
    if (fig.kind !== 'tikz') { setFailed(t('그림을 읽지 못했습니다', 'Could not read the figure')); return }
    // 서버가 못 그린 표시를 남겼으니 그림 목록을 다시 읽는다: 그림 화면의 TeX 묻는 줄이 못 그린 tikz(broken)를 보고 뜬다
    figuresMaybeChanged()
    errorRequest.current?.abort()
    const request = new AbortController()
    errorRequest.current = request
    void fetch(url, { signal: request.signal }).then((r) => r.json()).then((b: { error?: string }) => {
      if (!request.signal.aborted) setFailed(b.error ?? t('tikz 그림을 그리지 못했습니다', 'Could not draw the TikZ figure'))
    }).catch(() => { if (!request.signal.aborted) setFailed(t('tikz 그림을 그리지 못했습니다', 'Could not draw the TikZ figure')) })
  }
  return (
    <span className={`fg-pv${big ? ' big' : ''}${className ? ` ${className}` : ''}`} aria-hidden={!big}>
      {failed
        ? <span className="fg-pv-fail" title={failed}>{big ? failed : t('미리보기 없음', 'No preview')}</span>
        : fig.kind === 'pdf' ? <canvas ref={canvas} /> : <img src={url} alt={big ? fig.name : ''} loading="lazy" draggable={false} onError={onError} />}
    </span>
  )
}
