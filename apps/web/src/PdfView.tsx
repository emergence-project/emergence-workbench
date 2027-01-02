import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode, type Ref } from 'react'
import type { PdfBox } from './api'
import { Icon } from './icons'
import { loadPdfjs } from './pdfjs'
import { RecordMenu } from './RecordMenus'
import { t } from './i18n'
import { findInPage, readLinks, readOutline, type FindHit, type OutlineItem, type PdfLink, type TextPiece } from './pdfNav'
import { PdfFind, PdfToc } from './PdfNavPanels'
import { publishToc, showSideToc, useSideShown } from './noteScreen'
import { useFindKey } from './useFindKey'
import { store } from './store'
import { keepPdfPlace, pdfPlace } from './pdfPlace'
import { onTouchPick } from './touchPick'
import { stepZoom, ZOOM_MAX, ZOOM_MIN, ZOOMS } from './viewZoom'
import { type Annotation, textAt, mergeLines, type PdfNote, NO_NOTES, NoteLayer, measureContext, TextLayer, serverReason } from './pdfLayers'
import { Empty } from './parts/Empty'
import { Button, IconButton } from './parts/Button'
import { PaneHead } from './parts/PageHead'
import type { MoreItem } from './parts/MoreMenu'
import { PillBar } from './parts/PillBar'
import { circled } from './pictureMarks'
import { nextN, pdfAreaSpot, pdfTextSpot, type PdfPlace, type Spot } from './viewSpots'
import { draftBox, pagePoint, usePdfTouch, type AreaDraft, type PageBox } from './pdfTouch'
import { usePhone } from './phoneLayout'
import { BarAct } from './phone/BarAct'
import { PdfPages } from './phone/PdfPages'
import { PickedArea } from './phone/PickedArea'
import { useScreenBar } from './phone/screen'
import type { ViewComments } from './ViewComments'

/** 끌어서 고른 글: 쪽, 줄마다 사각형 [x, y, w, h] (PDF 포인트, 쪽 왼쪽 위 원점), 글자 */
export interface PdfSelection {
  page: number; rects: number[][]; text: string; /** 그 쪽의 높이 (PDF 포인트) */ pageHeight?: number
  /** 폰에서 끌어 잡은 영역(쪽에 대한 비율). text는 그 안의 글이고 없을 수 있다 */
  area?: PageBox
  /** 에이전트에게 댓글로 보낼 자리 */
  spot: Spot
}
/** 칠한 곳 (논문 하이라이트). 색 이름은 tokens.css의 --paint-<색> */
export interface PdfPaint { id: string; page: number; rects: number[][]; color: string }
/** PDF 위에 표시할 코멘트·질문 자리 */
export interface PdfMark { id: string; page: number; rects: number[][]; kind: 'comment' | 'question'; color?: string; on?: boolean; title?: string }

interface Props {
  rootRef?: Ref<HTMLDivElement>
  url: string | null
  /** url이 없을 때 보일 것. 없으면 컴파일하라는 안내 (원고) */
  empty?: ReactNode
  /** 원고 → PDF 이동으로 표시할 영역 */
  highlight: PdfBox[]
  /** PDF를 눌렀을 때: 쪽 번호, 쪽 왼쪽 위 기준 좌표(PDF 포인트), 누른 곳의 글자 */
  onPick(page: number, x: number, y: number, text: string): void
  /** 코멘트·질문 자리 */
  marks?: PdfMark[]
  onMark?(id: string): void
  /** 에이전트에게 보내는 댓글 (명세 122). 없으면 막대에 댓글 자리가 없다. 댓글 칸(CommentBox)은 쓰는 곳이 그린다 */
  ask?: ViewComments
  /** 댓글을 지금은 못 쓰는 까닭 (넣기 전 논문): 「댓글」을 옅게 두고 가리키면 이 글을 띄운다 */
  askOff?: string
  /** 막대 끝의 ⋯ (작업물) */
  more?: MoreItem[]
  /** 막대의 셋째 자리에 넣을 단추들 (하이라이트 · 코멘트). 지금 쪽과 고른 글을 받는다 */
  tools?(ctx: { page: number; sel: PdfSelection | null; clearSel(): void }): ReactNode
  /** 글을 끌어 고르면 그 곁에 띄울 작은 메뉴 */
  selectionMenu?(sel: PdfSelection, clear: () => void): ReactNode
  /** 처음 색으로 칠하기 (고른 글 메뉴의 Enter) */
  onSelectionDefault?(sel: PdfSelection, clear: () => void): void
  /** 도구 막대 아래에 띄울 것 (코멘트 쓰는 칸 등) */
  overlay?: ReactNode
  /** 칠한 곳. 누르면 paintMenu를 그 곁에 띄운다 */
  paints?: PdfPaint[]
  paintMenu?(paint: PdfPaint, close: () => void): ReactNode
  /** 이 쪽의 이 높이(PDF 포인트)로 스크롤. nonce가 바뀔 때마다 */
  reveal?: { page: number; y: number; nonce: number } | null
  /** 다시 열면 읽던 쪽과 배율로 (논문은 bib 키). 이 브라우저가 기억한다 */
  remember?: string
  /** PDF 목차를 왼쪽 사이드바 「목차」 탭에 알릴 때 그 이름 (논문 열기, 11/9 22:50 진행). 사이드바가 보이면 도구 막대의 목차 단추 · 칸은 뺀다 */
  sideToc?: string
  /**
   * 이 PDF가 화면의 본문일 때(논문 · 노트와 자료의 PDF): 폰에서는 도구 막대 없이 쪽이 폭을 다 쓰고, 쪽 번호만 떠 있다 (2027-01-02 사용자 승인 시안 phone-pdf-menu).
   * 찾기는 폰 머리줄의 단추가 된다. find가 more면 ⋯의 줄로 (머리줄에 다른 일이 있을 때). items = ⋯의 줄
   */
  reader?: { find?: 'more'; items?(page: number): (MoreItem | null | false | undefined)[] }
}

interface RenderedPage { page: number; widthPt: number; heightPt: number }

const NO_TEXT: TextPiece[] = []
const TOC_KEY = 'rw-pdf-toc'
/** 쪽으로 옮길 때 쪽 위에 남기는 틈 (px). 머리줄은 PDF 칸 위의 한 줄이라 가리지 않는다 (11/30, 전에는 떠 있던 막대 높이까지 56) */
const PAGE_GAP = 16
/** 폰에서 쪽 하나에 그리는 점의 한도 (사파리의 그림 한도 1677만 아래) */
const PHONE_PIXELS = 12_000_000
/**
 * PDF를 폭에 맞춰 그린다. 맨 위 한 줄: 왼쪽 목차 · 쪽, 가운데 알약 막대(댓글 | 확대/축소 | 하이라이트 · 코멘트), 오른쪽 찾기.
 * SyncTeX 좌표는 PDF 포인트(1/72인치)·왼쪽 위 원점이므로, 화면 좌표 = 포인트 × scale.
 */
export function PdfView({ rootRef, url, empty, highlight, onPick, marks = [], onMark, tools, selectionMenu, onSelectionDefault, overlay, reveal, paints, paintMenu, remember, sideToc, ask, askOff, more, reader }: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const reading = usePhone() && !!reader
  /** 두 손가락으로 벌리는 중: 그동안은 그려 둔 그림을 늘여 보이고, 떼면 다시 그린다 */
  const [pinching, setPinching] = useState(false)
  const tapPick = useRef(0)
  /** 지금 누르기가 떠 있던 메뉴를 닫는가: 그 누르기로 다른 일(원고의 그 줄로 가기)을 하지 않는다 */
  const tapClosed = useRef(false)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [pages, setPages] = useState<RenderedPage[]>([])
  const [texts, setTexts] = useState<Map<number, TextPiece[]>>(new Map())
  const [notes, setNotes] = useState<Map<number, PdfNote[]>>(new Map())
  /** 열린 PDF 주석: 쪽과 그 쪽의 번호 */
  const [noteOpen, setNoteOpen] = useState<{ page: number; i: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [error, setError] = useState<string | null>(null)
  // 「다시 시도」: 같은 주소를 다시 받는다 (11/9 피드백: 클라우드에서 받는 동안 실패한 PDF)
  const [attempt, setAttempt] = useState(0)
  const [retrying, setRetrying] = useState(false)
  useEffect(() => { setAttempt(0); setRetrying(false) }, [url])
  const canvases = useRef(new Map<number, HTMLCanvasElement>())
  const pageEls = useRef(new Map<number, HTMLDivElement>())
  const [width, setWidth] = useState(0)
  const [current, setCurrent] = useState(1)
  const [pageInput, setPageInput] = useState<string | null>(null)
  const [sel, setSel] = useState<PdfSelection | null>(null)
  const [paintOpen, setPaintOpen] = useState<string | null>(null)
  const [menuAnchor, setMenuAnchor] = useState<{ x: number; y: number } | null>(null)
  /** 끄는 중인 영역 (맥은 댓글을 켠 동안, 폰은 길게 누른 뒤) */
  const [area, setArea] = useState<AreaDraft | null>(null)
  // PDF 안에서 이동: 목차 · 링크 · 찾기 · 돌아가기
  const [outline, setOutline] = useState<OutlineItem[]>([])
  const [tocOpen, setTocOpenState] = useState(() => store.get<boolean>(TOC_KEY, false))
  const setTocOpen = (v: boolean) => { setTocOpenState(v); store.set(TOC_KEY, v) }
  const [links, setLinks] = useState<Map<number, PdfLink[]>>(new Map())
  const [find, setFind] = useState<{ q: string; i: number } | null>(null)
  const [back, setBack] = useState<{ page: number; top: number }[]>([])

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [url])

  // 문서 읽기: 쪽 크기와 글자 조각
  useEffect(() => {
    if (!url) { setDoc(null); setPages([]); return }
    let cancelled = false
    let task: PDFDocumentLoadingTask | undefined
    ;(async () => {
      try {
        const pdfjs = await loadPdfjs()
        if (cancelled) return
        task = pdfjs.getDocument({ url })
        const d = await task.promise
        // 쪽 크기만 먼저 읽는다. 글자 조각은 화면 가까이 온 쪽만 (아래)
        const info: RenderedPage[] = []
        for (let n = 1; n <= d.numPages; n++) {
          const vp = (await d.getPage(n)).getViewport({ scale: 1 })
          info.push({ page: n, widthPt: vp.width, heightPt: vp.height })
        }
        if (cancelled) return
        setTexts(new Map())
        setNotes(new Map())
        setNoteOpen(null)
        setPages(info)
        setDoc(d)
        setSel(null)
        setPaintOpen(null)
        setError(null)
        setRetrying(false)
        setLinks(new Map())
        setBack([])
        setOutline([])
        readOutline(d, info.map((p) => p.heightPt)).then((o) => { if (!cancelled) setOutline(o) }, () => undefined)
      } catch (e) {
        const msg = await serverReason(url, e)
        if (!cancelled) { setError(msg); setRetrying(false) }
      }
    })()
    return () => { cancelled = true; void task?.destroy() }
  }, [url, attempt])

  const fit = pages.length && width ? Math.min(1.6, (reading ? width : width - 48) / Math.max(...pages.map((p) => p.widthPt))) : 1
  const scale = fit * zoom
  // 벌리는 동안 글자 칸을 다시 그리거나 떼지 않는다: 손가락이 닿은 글자가 없어지면 브라우저가 그 터치를 더 알려 주지 않는다
  const textScale = useRef(scale)
  if (!pinching) textScale.current = scale

  // 화면 가까이(위아래로 한 화면 안) 있는 쪽만 그린다. 긴 원고(수십 쪽)를 한꺼번에 그리면
  // 캔버스 메모리가 1GB를 넘고 여는 순간 화면이 멈춘다. 멀어진 쪽은 캔버스와 글자 층을 내려놓는다
  const [near, setNear] = useState<Set<number>>(() => new Set([1, 2]))
  useEffect(() => {
    const root = wrap.current
    if (!root || !pages.length) return
    const io = new IntersectionObserver((entries) => {
      setNear((prev) => {
        const next = new Set(prev)
        for (const e of entries) {
          const n = Number((e.target as HTMLElement).dataset.page)
          if (e.isIntersecting) next.add(n)
          else next.delete(n)
        }
        return next.size === prev.size && [...next].every((n) => prev.has(n)) ? prev : next
      })
    }, { root, rootMargin: '100% 0px' })
    for (const el of pageEls.current.values()) io.observe(el)
    return () => io.disconnect()
  }, [pages])

  // 가까이 온 쪽의 글자 조각 (고르기·누른 곳 찾기용)과 주석. 찾기를 열면 모든 쪽
  const textLoading = useRef(new Set<number>())
  useEffect(() => { textLoading.current.clear() }, [doc])
  const searching = !!find?.q.trim()
  useEffect(() => {
    if (!doc) return
    const heights = pages.map((p) => p.heightPt)
    for (const n of searching ? pages.map((p) => p.page) : near) {
      const info = pages.find((p) => p.page === n)
      if (!info || texts.has(n) || textLoading.current.has(n)) continue
      textLoading.current.add(n)
      void (async () => {
        try {
          const tc = await (await doc.getPage(n)).getTextContent()
          const pieces = tc.items.flatMap((it) => ('str' in it
            ? [{ str: it.str, x: it.transform[4] as number, y: info.heightPt - (it.transform[5] as number), w: it.width, h: it.height || Math.hypot(it.transform[2] as number, it.transform[3] as number) }]
            : []))
          setTexts((prev) => new Map(prev).set(n, pieces))
          // 쪽지(Text) · 하이라이트(Highlight) 주석: 글이 있는 것만
          const annots: Annotation[] = await (await doc.getPage(n)).getAnnotations()
          const found = annots.flatMap((a): PdfNote[] => {
            const text = (a.contentsObj?.str ?? '').replace(/\r\n?/g, '\n').trim()
            if ((a.subtype !== 'Text' && a.subtype !== 'Highlight') || !text || !a.rect) return []
            const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = a.rect
            const [title, ...rest] = text.split('\n')
            return [{ kind: a.subtype === 'Text' ? 'note' : 'mark', x: x1, y: info.heightPt - y2, w: x2 - x1, h: y2 - y1, title: title ?? a.titleObj?.str ?? '', text: rest.join('\n').trim() }]
          })
          if (found.length) setNotes((prev) => new Map(prev).set(n, found))
          // 링크: 인용 · 식 · 그림 번호(PDF 안 자리)와 바깥 주소
          const pageLinks = await readLinks(doc, annots, info.heightPt, heights)
          if (pageLinks.length) setLinks((prev) => new Map(prev).set(n, pageLinks))
        } catch { /* 문서가 바뀌어 닫힘 */ }
      })()
    }
  }, [doc, near, pages, texts, searching])

  // 캔버스 그리기. 선명하게 기기 픽셀 비율만큼 크게 그린다. 배율이 바뀌면 다시 그린다.
  // 같은 캔버스에 두 번 동시에 그릴 수 없으므로, 앞 그리기가 취소되어 끝난 뒤에 시작한다
  const drawing = useRef<Promise<void>>(Promise.resolve())
  /** 캔버스마다 그린 배율. 새로 붙은 캔버스나 배율이 바뀐 캔버스만 다시 그린다 */
  const drawn = useRef(new WeakMap<HTMLCanvasElement, number>())
  useEffect(() => { drawn.current = new WeakMap() }, [doc])
  useEffect(() => {
    if (!doc || !pages.length || !width || pinching) return
    let cancelled = false
    let task: { cancel(): void } | null = null
    const before = drawing.current
    drawing.current = (async () => {
      await before
      await new Promise((r) => requestAnimationFrame(r))
      const dpr = window.devicePixelRatio || 1
      // 보고 있는 쪽부터
      const order = [...near].sort((a, b) => Math.abs(a - current) - Math.abs(b - current))
      for (const page of order) {
        const canvas = canvases.current.get(page)
        if (cancelled) return
        if (!canvas || !canvas.isConnected || drawn.current.get(canvas) === scale * dpr) continue
        try {
          const p = await doc.getPage(page)
          if (cancelled) return
          // 폰에서 크게 벌리면 그림 하나가 기기의 한도를 넘는다: 넓이를 묶고 늘여 보인다
          const size = p.getViewport({ scale: scale * dpr }), over = reading ? Math.sqrt(size.width * size.height / PHONE_PIXELS) : 1
          const vp = over > 1 ? p.getViewport({ scale: scale * dpr / over }) : size
          canvas.width = Math.floor(vp.width)
          canvas.height = Math.floor(vp.height)
          const t = p.render({ canvas, viewport: vp })
          task = t
          await t.promise
          drawn.current.set(canvas, scale * dpr)
        } catch { /* 다시 그리느라 취소됨 */ } finally { task = null }
      }
    })()
    return () => { cancelled = true; task?.cancel() }
  }, [doc, pages, scale, width, near, pinching]) // eslint-disable-line react-hooks/exhaustive-deps

  const scrollToPage = (page: number, y = 0, mid = false) => {
    const pageEl = pageEls.current.get(page)
    const container = wrap.current
    if (!pageEl || !container) return
    container.scrollTo({ top: pageEl.offsetTop + y * scale - (mid ? container.clientHeight / 3 : reading ? 0 : PAGE_GAP), behavior: 'smooth' })
  }

  // 링크 · 목차로 옮기기 전 자리를 쌓아 두고 "돌아가기"로 되돌린다
  const jumpTo = (page: number, y: number | null) => {
    const c = wrap.current
    if (c) setBack((b) => [...b.slice(-19), { page: current, top: c.scrollTop }])
    setCurrent(page)
    scrollToPage(page, y === null ? 0 : Math.max(0, y - 12))
  }  // 왼쪽 사이드바 「목차」: 노트와 같은 자리 (11/9 22:50 진행 "디자인은 일관되게"). 사이드바를 접으면 PDF 안 목차 칸으로
  const sideShown = useSideShown()
  const inSide = !!sideToc && sideShown
  const tocJump = useRef(jumpTo)
  tocJump.current = jumpTo
  const outlineNow = useRef(outline)
  outlineNow.current = outline
  const sideJump = useMemo(() => (i: number) => { const it = outlineNow.current[i]; if (it) tocJump.current(it.page, it.y) }, [])
  const tocHere = outline.reduce((at, it, i) => (it.page <= current ? i : at), -1)
  useEffect(() => {
    if (!sideToc) return
    publishToc(inSide && outline.length ? { owner: sideToc, sections: outline.map((o) => ({ title: o.title, level: o.depth ? 3 : 2 })), current: tocHere, jump: sideJump } : null, sideToc)
  }, [sideToc, inSide, outline, tocHere, sideJump])
  useEffect(() => () => { if (sideToc) publishToc(null, sideToc) }, [sideToc])
  const tocShown = tocOpen && outline.length > 0 && !inSide && !reading

  const goBack = () => {
    const last = back.at(-1)
    if (!last) return
    setBack(back.slice(0, -1))
    wrap.current?.scrollTo({ top: last.top, behavior: 'smooth' })
  }

  // 찾기: 글자를 다 읽은 쪽부터 찾은 곳이 늘어난다. 새 찾기 글은 지금 쪽부터
  const hits: FindHit[] = useMemo(() => {
    if (!find?.q.trim()) return []
    // 글자 층과 같은 글꼴로 재어 찾은 곳의 가로 자리를 맞춘다
    const mc = measureContext()
    if (mc) mc.font = '100px sans-serif'
    const measure = (str: string) => mc?.measureText(str).width ?? 0
    return pages.flatMap((p) => findInPage(texts.get(p.page) ?? NO_TEXT, find.q, p.page, measure))
  }, [find?.q, texts, pages])
  const findLoading = searching && pages.some((p) => !texts.has(p.page))
  const showHit = (i: number) => { const h = hits[i]; if (h) scrollToPage(h.page, h.rects[0]![1]!, true) }
  useEffect(() => {
    if (!find || find.i >= 0 || !hits.length) return
    const i = Math.max(0, hits.findIndex((h) => h.page >= current))
    setFind({ q: find.q, i })
    showHit(i)
  }, [hits, find]) // eslint-disable-line react-hooks/exhaustive-deps
  const stepFind = (dir: 1 | -1) => {
    if (!find || !hits.length) return
    const i = ((find.i < 0 ? 0 : find.i + dir) + hits.length) % hits.length
    setFind({ q: find.q, i })
    showHit(i)
  }
  useFindKey(() => wrap.current?.parentElement, pages.length > 0, () => setFind((f) => f ? { ...f } : { q: '', i: -1 }))

  // 읽던 자리: 처음 그릴 때 한 번 되돌리고, 그 뒤로 쪽 · 배율이 바뀌면 적어 둔다
  const restored = useRef('')
  useEffect(() => {
    const id = `${remember}|${url}`
    if (!remember || !pages.length || !width || restored.current === id) return
    restored.current = id
    const place = pdfPlace(remember)
    if (!place || place.page > pages.length) return
    if (ZOOMS.includes(place.zoom) || reading && place.zoom >= 1 && place.zoom <= ZOOM_MAX) setZoom(place.zoom)
    if (place.page <= 1) return
    setCurrent(place.page)
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = pageEls.current.get(place.page)
      if (el && wrap.current) wrap.current.scrollTop = el.offsetTop - PAGE_GAP
    }))
  }, [remember, url, pages.length, width])
  useEffect(() => {
    if (!remember || restored.current !== `${remember}|${url}`) return
    keepPdfPlace(remember, { page: current, zoom })
  }, [current, zoom]) // eslint-disable-line react-hooks/exhaustive-deps

  // 표시할 영역이 생기면 그 쪽의 해당 위치로 스크롤
  useEffect(() => {
    const box = highlight[0]
    if (box && !touch.focused()) scrollToPage(box.page, box.v - box.height, true)
  }, [highlight, scale]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (reveal && pages.length) scrollToPage(reveal.page, reveal.y, true)
  }, [reveal?.nonce, pages.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const insideOf = (p: RenderedPage, m: PageBox) => {
    const box = [m.x * p.widthPt, m.y * p.heightPt, (m.x + m.w) * p.widthPt, (m.y + m.h) * p.heightPt] as const
    return (texts.get(p.page) ?? NO_TEXT).filter((s) => s.x + s.w / 2 >= box[0] && s.x + s.w / 2 <= box[2] && s.y - s.h / 2 >= box[1] && s.y - s.h / 2 <= box[3]).map((s) => s.str).join(' ')
  }
  const takeArea = (page: number, m: PageBox) => {
    const p = pages.find((x) => x.page === page)
    if (!p) return
    const text = insideOf(p, m).replace(/\s+/g, ' ').trim(), spot = pdfAreaSpot(p, m, text)
    setPaintOpen(null)
    setMenuAnchor({ x: 0, y: 0 })
    setSel({ page, rects: spot.pdf?.rects.map((r) => r.map((n) => Math.round(n * 10) / 10)) ?? [], text, pageHeight: p.heightPt, area: m, spot })
  }
  const touch = usePdfTouch(wrap, reading && !!url, scale, {
    zoom, setZoom: (z) => { window.clearTimeout(tapPick.current); setZoom(z) }, setPinching,
    blank: (at) => !!selectionMenu && at instanceof Element && !!at.closest('.pdf-page') && !at.closest('.pdf-text span, a, button, .pdf-note-card'),
    draw: setArea, take: takeArea,
  })

  // 배율이나 칸 폭(목차 칸 · 창 크기)이 바뀌어도 보던 쪽에 머문다
  const keepPage = useRef(1)
  useEffect(() => { keepPage.current = current }, [current])
  useEffect(() => {
    if (touch.focused()) return // 손가락 아래를 지킨다 (pdfTouch.ts)
    const el = pageEls.current.get(keepPage.current)
    if (el && wrap.current && keepPage.current > 1) wrap.current.scrollTop = el.offsetTop - (reading ? 0 : PAGE_GAP)
  }, [scale])

  const onScroll = () => {
    setSel(null)
    setPaintOpen(null)
    const c = wrap.current
    if (!c) return
    const mark = c.scrollTop + c.clientHeight / 3
    let n = 1
    for (const p of pages) { const el = pageEls.current.get(p.page); if (el && el.offsetTop <= mark) n = p.page }
    if (n !== current) setCurrent(n)
  }

  /** 끌어 고른 글을 읽는다 (한 쪽 안에서만) */
  const readSelection = () => {
    const s = window.getSelection()
    if (!s || s.isCollapsed || s.rangeCount === 0) return setSel(null)
    const range = s.getRangeAt(0)
    const node = range.startContainer
    const pageEl = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('.pdf-page')
    if (!pageEl || !wrap.current?.contains(pageEl)) return setSel(null)
    const page = Number(pageEl.dataset.page)
    const box = pageEl.getBoundingClientRect()
    const rects = [...range.getClientRects()]
      .filter((r) => r.width > 1 && r.height > 1 && r.top < box.bottom && r.bottom > box.top)
      .map((r) => [(r.left - box.left) / scale, (r.top - box.top) / scale, r.width / scale, r.height / scale])
    const text = s.toString().replace(/\s+/g, ' ').trim()
    if (!text || !rects.length) return setSel(null)
    const lines = mergeLines(rects).slice(0, 60), spot = pdfTextSpot(page, lines, text)
    if (ask?.on) {
      const all = range.getBoundingClientRect()
      return ask.place(spot, { left: all.left, right: all.right, top: all.top, bottom: all.bottom }, text)
    }
    const last = rects.at(-1)!
    setMenuAnchor({ x: box.left + (last[0]! + last[2]!) * scale, y: box.top + (last[1]! + last[3]!) * scale })
    setPaintOpen(null)
    setSel({ page, rects: lines, text, pageHeight: pages.find((x) => x.page === page)?.heightPt, spot })
  }
  // 댓글을 켜면: 이미 고른 글이 있으면 바로 그 글에 단다
  const readNow = useRef(readSelection)
  readNow.current = readSelection
  useEffect(() => onTouchPick(() => { if (wrap.current?.contains(window.getSelection()?.anchorNode ?? null)) readNow.current() }), [])
  useEffect(() => { if (ask?.on) { setSel(null); setPaintOpen(null); readSelection() } }, [ask?.on]) // eslint-disable-line react-hooks/exhaustive-deps
  // 켜 둔 동안 글이 없는 곳을 끌면 영역, 누르면 점. 글 위에서 끌면 글을 고른다
  const areaBox = area && draftBox(area)
  const inPage = (e: PointerEvent<HTMLDivElement>) => pagePoint(e.currentTarget, e.clientX, e.clientY)
  const blank = (at: EventTarget) => at instanceof Element && !at.closest('.pdf-text span, button, .record-menu')
  const areaDown = (page: number, e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !blank(e.target)) return
    window.getSelection()?.removeAllRanges()
    if (e.pointerType !== 'touch') e.currentTarget.setPointerCapture(e.pointerId)
    const at = inPage(e)
    setArea({ page, x0: at.x, y0: at.y, ...at })
  }
  const areaUp = (p: RenderedPage, e: PointerEvent<HTMLDivElement>) => {
    if (!areaBox || !ask) return
    setArea(null)
    // 1%보다 작게 끌면 점
    const m = areaBox.w < 0.01 && areaBox.h < 0.01 ? { x: area.x0, y: area.y0, w: 0, h: 0 } : areaBox
    const r = e.currentTarget.getBoundingClientRect(), pad = m.w || m.h ? 4 : 12
    ask.place(pdfAreaSpot(p, m, insideOf(p, m)), { left: r.left + m.x * r.width - pad, right: r.left + (m.x + m.w) * r.width + pad, top: r.top + m.y * r.height - pad, bottom: r.top + (m.y + m.h) * r.height + pad })
  }
  const asked: { n: number; pdf: PdfPlace }[] = ask ? [...ask.kept, ...(ask.open ? [{ n: nextN(ask.kept), spot: ask.open.spot }] : [])].flatMap((c) => (c.spot?.pdf ? [{ n: c.n, pdf: c.spot.pdf }] : [])) : []
  const clearSel = () => { setSel(null); window.getSelection()?.removeAllRanges() }

  useScreenBar(reading && url ? { items: [...(reader?.items?.(current) ?? []), reader?.find === 'more' && { label: t('PDF에서 찾기', 'Find in PDF'), ui: '찾기 단추', lead: Icon.search, onClick: () => setFind({ q: '', i: -1 }) }] } : null)

  if (!url) return <div className="pdf-area" data-ui="PDF" ref={wrap}>{empty ?? <Empty center className="pdf-empty">{t('아직 컴파일하지 않았습니다. ', 'Not compiled yet. Press ')}<kbd>⌘↵</kbd>{t('로 컴파일하세요.', ' to compile.')}</Empty>}</div>

  const zoomStep = (dir: 1 | -1) => setZoom(stepZoom(zoom, dir))
  const goPage = (n: number) => { const p = Math.max(1, Math.min(pages.length, n)); setCurrent(p); scrollToPage(p) }

  return (
    <div className={`pdf-shell${tocShown ? ' toc-open' : ''}${ask?.on ? ' asking' : ''}${reading ? ' reading' : ''}${reading && area ? ' picking' : ''}`} ref={rootRef}>
      {reading && <>
        {reader?.find !== 'more' && <BarAct><IconButton on={!!find} data-ui="찾기 단추" aria-label={t('PDF에서 찾기', 'Find in PDF')} aria-pressed={!!find} disabled={!pages.length} onClick={() => setFind(find ? null : { q: '', i: -1 })}>{Icon.search}</IconButton></BarAct>}
        {pages.length > 0 && <PdfPages area={wrap} current={current} count={pages.length} outline={outline} onPage={goPage} onGo={(it) => jumpTo(it.page, it.y)} />}
      </>}
      {/* 머리줄 (11/30 피드백 「떠 있는 툴바」 안 A): PDF 위에 뜬 둥근 막대 대신 맨 위 36px 한 줄. 왼쪽 어디(목차 · 쪽), 오른쪽 행동(찾기 · 기록 · 확대) */}
      {!reading && <PaneHead className="pdf-tools" ui="PDF 도구 막대" onMouseDown={(e) => { if ((e.target as HTMLElement).tagName !== 'INPUT') e.preventDefault() }}>
        <div className="pdf-tools-where">
          {/* 사이드바가 보이면 목차 단추는 왼쪽 사이드바를 「목차」 탭으로 (시안 11절) */}
          <IconButton on={tocShown} data-ui="목차 단추" aria-label={t('목차', 'Contents')} aria-pressed={inSide ? undefined : tocShown} disabled={!outline.length}
            title={!outline.length ? t('이 PDF에는 목차가 없습니다', 'This PDF has no contents') : inSide ? t('왼쪽 사이드바에 목차', 'Contents in the left sidebar') : t('목차', 'Contents')}
            onClick={() => (inSide ? showSideToc() : setTocOpen(!tocOpen))}>{Icon.list}</IconButton>
          <IconButton data-ui="이전 쪽" title={t('이전 쪽', 'Previous page')} aria-label={t('이전 쪽', 'Previous page')} disabled={current <= 1} onClick={() => goPage(current - 1)}>{Icon.back}</IconButton>
          <span className="pdf-pageno" data-ui="쪽 번호">
            <input aria-label={t('쪽', 'Page')} value={pageInput ?? String(current)} onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ''))}
              onFocus={(e) => e.target.select()} onBlur={() => setPageInput(null)}
              onKeyDown={(e) => { if (e.key === 'Enter') { goPage(Number(pageInput) || current); setPageInput(null); (e.target as HTMLInputElement).blur() } }} />
            <span className="muted">/ {pages.length || '–'}</span>
          </span>
          <IconButton data-ui="다음 쪽" title={t('다음 쪽', 'Next page')} aria-label={t('다음 쪽', 'Next page')} disabled={current >= pages.length} onClick={() => goPage(current + 1)}>{Icon.forward}</IconButton>
        </div>
        <PillBar flat comment={askOff ? { on: false, off: true, count: 0, tip: askOff, onToggle: () => undefined } : pages.length ? ask?.pill : undefined} zoom={{ label: `${Math.round(scale * 100)}%`, canOut: zoom > ZOOM_MIN, canIn: zoom < ZOOM_MAX, onStep: zoomStep, onFit: () => setZoom(1) }} more={more}>
          {tools?.({ page: current, sel, clearSel })}
        </PillBar>
        <div className="pdf-tools-act">
          <IconButton on={!!find} data-ui="찾기 단추" aria-label={t('PDF에서 찾기', 'Find in PDF')} aria-pressed={!!find} disabled={!pages.length}
            title={t('PDF에서 찾기 (⌘F)', 'Find in PDF (⌘F)')} onClick={() => setFind(find ? null : { q: '', i: -1 })}>{Icon.search}</IconButton>
        </div>
      </PaneHead>}
      {overlay}
      {tocShown && <PdfToc items={outline} current={current} onGo={(it) => jumpTo(it.page, it.y)} onClose={() => setTocOpen(false)} />}
      {find && <PdfFind query={find.q} onQuery={(q) => setFind({ q, i: -1 })} count={hits.length} index={find.i} loading={findLoading} onStep={stepFind} onClose={() => setFind(null)} />}
      {back.length > 0 && <button className="pdf-back" data-ui="돌아가기" title={t('링크 · 목차로 옮기기 전 자리로', 'Back to where you were before the link or contents jump')} onClick={goBack}>
        ← {t(`돌아가기 · ${back.at(-1)!.page}쪽`, `Back · p. ${back.at(-1)!.page}`)}</button>}
      <div className="pdf-area" data-ui="PDF" ref={wrap} onScroll={onScroll}
        onPointerDownCapture={reading ? () => { tapClosed.current = !!menuAnchor && (!!sel || !!paintOpen) } : undefined}
        onMouseUp={() => { window.setTimeout(readSelection, 0) }}
        onKeyUp={(e) => { if (e.key === 'Shift' || e.key.startsWith('Arrow')) readSelection() }}
        onMouseDown={(e) => { if (!(e.target as HTMLElement).closest('.record-menu, .pdf-selmenu')) { setSel(null); setPaintOpen(null) } }}>
        {retrying && <Empty center className="pdf-empty">{t('PDF를 다시 받는 중…', 'Downloading the PDF again…')}</Empty>}
        {error && !retrying && <Empty center className="pdf-empty">{t('PDF를 열지 못했습니다', 'Could not open the PDF')}: {error}{attempt > 0 && t(` (다시 시도 ${attempt}번 모두 같은 오류)`, ` (tried again ${attempt}×, same error)`)} <Button sm onClick={() => { setRetrying(true); setAttempt((n) => n + 1) }}>{t('다시 시도', 'Try again')}</Button></Empty>}
        {pages.map((p) => (
          <div
            key={p.page}
            className="pdf-page"
            data-page={p.page}
            ref={(el) => { if (el) pageEls.current.set(p.page, el) }}
            style={{ width: p.widthPt * scale, height: p.heightPt * scale }}
            onMouseDown={ask?.on ? (e) => { if (blank(e.target)) e.preventDefault() } : undefined /* 빈 곳에서 끌 때 글이 함께 골라지지 않게 */}
            onPointerDown={ask?.on ? (e) => areaDown(p.page, e) : undefined}
            onPointerMove={!reading && area?.page === p.page ? (e) => { const at = inPage(e); setArea((a) => a && { ...a, ...at }) } : undefined}
            onPointerUp={!reading && area?.page === p.page ? (e) => areaUp(p, e) : undefined}
            onPointerCancel={!reading && area ? () => setArea(null) : undefined}
            onClick={(e) => {
              if (ask?.on) return // 고칠 곳을 고르는 중
              if (!window.getSelection()?.isCollapsed) return // 글을 고르는 중
              if (reading && tapClosed.current) return // 아래 칸을 닫은 누르기
              if ((e.target as HTMLElement).closest('.pdf-pin, .pdf-selmenu, .record-menu, .pdf-note, .pdf-note-card, .pdf-link')) return
              const rect = e.currentTarget.getBoundingClientRect()
              const x = (e.clientX - rect.left) / scale
              const y = (e.clientY - rect.top) / scale
              // PDF에 넣은 하이라이트를 누르면 그 글 상자 (10/19 "기록 넣기")
              const mark = (notes.get(p.page) ?? []).findIndex((q) => q.kind === 'mark' && x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h)
              if (mark >= 0) { setNoteOpen({ page: p.page, i: mark }); return }
              if (noteOpen) setNoteOpen(null)
              const hit = paints?.find((q) => q.page === p.page && q.rects.some((r) => x >= r[0]! && x <= r[0]! + r[2]! && y >= r[1]! && y <= r[1]! + r[3]!))
              if (hit && paintMenu) { setMenuAnchor({ x: e.clientX, y: e.clientY }); setPaintOpen(hit.id); return }
              const pick = () => onPick(p.page, x, y, textAt(texts.get(p.page) ?? [], x, y))
              if (!reading) return pick()
              // 두 번 누르기(폭에 맞춤)를 기다린다
              window.clearTimeout(tapPick.current)
              tapPick.current = window.setTimeout(pick, 320)
            }}
          >
            {near.has(p.page) && <canvas ref={(el) => { if (el) canvases.current.set(p.page, el) }} style={{ width: '100%', height: '100%' }} />}
            {paints?.filter((q) => q.page === p.page).map((q) => (
              <div key={q.id} className={`pdf-paint-group${paintOpen === q.id ? ' on' : ''}`}>
                {q.rects.map((r, i) => <div key={i} className="pdf-paint" style={{ left: r[0]! * scale, top: r[1]! * scale, width: r[2]! * scale, height: r[3]! * scale, background: `var(--paint-${q.color})` }} />)}
              </div>
            ))}
            {marks.filter((m) => m.page === p.page).map((m) => (
              <div key={m.id} className={`pdf-mark-group ${m.kind}${m.on ? ' on' : ''}`}>
                {m.rects.map((r, i) => <div key={i} className="pdf-mark" style={{ left: r[0]! * scale - 1, top: r[1]! * scale - 1, width: r[2]! * scale + 2, height: r[3]! * scale + 2, ...(m.color && { background: `var(--paint-${m.color})` }) }} />)}
                <button className="pdf-pin" title={m.title} aria-label={m.kind === 'question' ? t('질문 보기', 'View question') : t('코멘트 보기', 'View comment')}
                  style={{ top: (m.rects[0]?.[1] ?? 8) * scale - 2 }} onClick={() => onMark?.(m.id)}>{m.kind === 'question' ? '?' : <span className="ico">{Icon.comment}</span>}</button>
              </div>
            ))}
            {near.has(p.page) && <TextLayer pieces={texts.get(p.page) ?? NO_TEXT} scale={textScale.current} />}
            {find && hits.map((h, i) => h.page === p.page && h.rects.map((r, k) => (
              <div key={`${i}-${k}`} className={`pdf-find-hit${i === find.i ? ' on' : ''}`} style={{ left: r[0]! * scale, top: r[1]! * scale, width: r[2]! * scale, height: r[3]! * scale }} />
            )))}
            {near.has(p.page) && links.get(p.page)?.map((l, i) => (
              <a key={i} className="pdf-link" data-ui="PDF 링크" href={l.url ?? '#'} target={l.url ? '_blank' : undefined} rel={l.url ? 'noreferrer' : undefined}
                title={l.url ?? t(`${l.to!.page}쪽으로`, `Go to p. ${l.to!.page}`)} style={{ left: l.rect[0]! * scale, top: l.rect[1]! * scale, width: l.rect[2]! * scale, height: l.rect[3]! * scale }}
                onClick={(e) => { if (l.to) { e.preventDefault(); jumpTo(l.to.page, l.to.y) } }} />
            ))}
            {near.has(p.page) && notes.has(p.page) && <NoteLayer notes={notes.get(p.page) ?? NO_NOTES} scale={scale} open={noteOpen?.page === p.page ? noteOpen.i : null} onOpen={(i) => setNoteOpen(i === null ? null : { page: p.page, i })} />}
            {highlight.filter((b) => b.page === p.page).map((b, i) => (
              <div
                key={i}
                className="pdf-highlight"
                style={{ left: b.h * scale - 3, top: (b.v - b.height) * scale - 3, width: b.width * scale + 6, height: b.height * scale + 6 }}
              />
            ))}
            {asked.filter((c) => c.pdf.page === p.page).map((c) => c.pdf.rects.map((r, i) => (
              <span key={`${c.n}-${i}`} className={`pc-mark${c.pdf.text ? ' text' : r[2] || r[3] ? ' area' : ''}`} style={{ left: r[0]! * scale, top: r[1]! * scale, width: r[2]! * scale, height: r[3]! * scale }}>{i === 0 && <b className="pc-mark-n">{circled(c.n)}</b>}</span>
            )))}
            {reading && (area?.page === p.page && areaBox ? <PickedArea box={areaBox} /> : sel?.area && menuAnchor && sel.page === p.page && <PickedArea box={sel.area} onChange={(m) => takeArea(p.page, m)} />)}
            {!reading && area?.page === p.page && areaBox && <span className="pc-mark area drawing" style={{ left: `${areaBox.x * 100}%`, top: `${areaBox.y * 100}%`, width: `${areaBox.w * 100}%`, height: `${areaBox.h * 100}%` }} />}
            {sel && menuAnchor && sel.page === p.page && selectionMenu && (
              <RecordMenu anchor={menuAnchor} owner={wrap.current} onClose={() => setMenuAnchor(null)} label={sel.area && t('영역', 'Area')} where={sel.area && t(`${sel.page}쪽`, `p. ${sel.page}`)} quote={sel.text}
                onDefault={onSelectionDefault ? () => onSelectionDefault(sel, clearSel) : undefined}>
                {selectionMenu(sel, clearSel)}
              </RecordMenu>
            )}
            {paintMenu && menuAnchor && paints?.filter((q) => q.id === paintOpen && q.page === p.page).map((q) => (
              <RecordMenu key={q.id} anchor={menuAnchor} owner={wrap.current} highlight onClose={() => setPaintOpen(null)}>
                <span className="pdf-paint-menu" data-ui="칠한 곳 메뉴">
                  {paintMenu(q, () => setPaintOpen(null))}
                </span>
              </RecordMenu>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
