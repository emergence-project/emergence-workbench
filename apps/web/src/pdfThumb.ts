import { loadPdfjs } from './pdfjs'

/**
 * PDF 첫 쪽의 작은 그림 (문서 카드 미리보기, DocCard.tsx). 그린 그림은 이 탭의 메모리에 주소마다 하나 두고(화면을 오가도 다시 그리지 않음),
 * 한 번에 둘까지만 그린다(카드가 많아도 화면이 느려지지 않게). 기다리는 동안 카드가 사라지면(signal) 차례에서 빠지고, 그리는 중이면 멈춘다.
 * 그리지 못하면 null: 카드는 글 미리보기로 남는다.
 */
const MAX_RUNNING = 2
/** 주소 → 그림(data URL). 오래된 것부터 버린다 */
const MAX_CACHED = 60
const cache = new Map<string, string | null>()
let running = 0
const waiting: (() => void)[] = []

export function cachedPdfThumb(url: string): string | null | undefined {
  return cache.get(url)
}

export async function pdfThumb(url: string, cssWidth: number, signal: AbortSignal): Promise<string | null> {
  if (cache.has(url)) return cache.get(url)!
  await turn(signal)
  try {
    if (cache.has(url)) return cache.get(url)!
    const img = await draw(url, cssWidth, signal)
    if (!signal.aborted) remember(url, img)
    return img
  } finally {
    running--
    waiting.shift()?.()
  }
}

/** 차례가 올 때까지 기다린다. 기다리다 그만두면 AbortError */
function turn(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(abortError())
  if (running < MAX_RUNNING) { running++; return Promise.resolve() }
  return new Promise((resolve, reject) => {
    const go = () => { signal.removeEventListener('abort', quit); running++; resolve() }
    const quit = () => {
      const i = waiting.indexOf(go)
      if (i >= 0) waiting.splice(i, 1)
      reject(abortError())
    }
    waiting.push(go)
    signal.addEventListener('abort', quit, { once: true })
  })
}

async function draw(url: string, cssWidth: number, signal: AbortSignal): Promise<string | null> {
  // pdf.js를 불러오지 못하면 글 미리보기로 (카드가 「읽는 중」으로 남지 않게, 11/30 검토)
  let pdfjs: Awaited<ReturnType<typeof loadPdfjs>>
  try { pdfjs = await loadPdfjs() } catch { if (signal.aborted) throw abortError(); return null }
  if (signal.aborted) throw abortError()
  const loading = pdfjs.getDocument({ url })
  const stop = () => { void loading.destroy().catch(() => { /* 이미 닫힘 */ }) }
  signal.addEventListener('abort', stop, { once: true })
  try {
    const doc = await loading.promise
    const page = await doc.getPage(1)
    const vp0 = page.getViewport({ scale: 1 })
    // 카드 폭의 두 배까지만 (선명하되 크지 않게)
    const scale = (Math.max(1, cssWidth) * Math.min(2, window.devicePixelRatio || 1)) / vp0.width
    const vp = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height)
    const g = canvas.getContext('2d')
    if (!g) return null
    const task = page.render({ canvasContext: g, viewport: vp, canvas })
    const cancel = () => task.cancel()
    signal.addEventListener('abort', cancel, { once: true })
    try { await task.promise } finally { signal.removeEventListener('abort', cancel) }
    return canvas.toDataURL('image/jpeg', 0.82)
  } catch {
    if (signal.aborted) throw abortError()
    // 읽지 못하는 PDF (없음 · 깨짐): 다시 그리려 하지 않는다
    return null
  } finally {
    signal.removeEventListener('abort', stop)
    stop()
  }
}

function remember(url: string, img: string | null) {
  cache.set(url, img)
  while (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!)
}

function abortError() { return new DOMException('aborted', 'AbortError') }
