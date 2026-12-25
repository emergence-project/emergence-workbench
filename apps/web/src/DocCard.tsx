import katex from 'katex'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { docPreviewHtml } from './docPreviewHtml'
import { docPreviewText, guessFormat, type PreviewFormat } from './docPreviewText'
import { cachedPdfThumb, pdfThumb } from './pdfThumb'
import { conceptsApi, req } from './api'
import { Card, CardActions } from './parts/Card'
import { useConceptMacros } from './conceptMacros'

/**
 * 문서 카드 (11/30 피드백 「노트/문서/논문 카드 디자인 통일」 안 A, 디자인 시스템 3절 `.doc-card`).
 * 위는 문서를 열었을 때의 모습을 줄인 미리보기(11/30 피드백 「텍스트가 아니라 렌더링 된 모습으로」):
 * Markdown 개념노트 · 노트는 앞부분을 읽기 화면과 같은 렌더러로 그려 줄이고, LaTeX 노트는 컴파일된 PDF가 있으면 첫 쪽(없으면 원문 앞 400자 글), 논문은 PDF 첫 쪽.
 * 아래는 제목 한 줄과 속성 한 줄(종류 · 날짜). 개념노트 · 노트 · 논문이 같은 카드를 쓴다.
 * 미리보기는 카드가 화면 가까이 올 때 읽고(IntersectionObserver), 읽은 글 · 그림은 이 탭의 메모리에 둔다. 누르는 곳이 아니라 inert · aria-hidden이다.
 */
export type DocPreview =
  /** 이미 가진 글 (원문이면 format을 적는다. plain이면 글자 그대로) */
  | { text: string; format?: PreviewFormat; plain?: boolean }
  /**
   * 화면에 들어올 때 읽는 원문. key가 같으면 다시 읽지 않는다(고친 때를 key에 넣는다).
   * numbered: 노트처럼 식 · 절 번호를 붙여 그린다. pdf: 컴파일된 PDF가 있으면 그 주소(첫 쪽을 그리고, 못 그리면 원문으로)
   */
  | { key: string; load(): Promise<string>; format?: PreviewFormat; numbered?: boolean; pdf?: string }
  /** PDF 첫 쪽. 그리기 전 · 그리지 못하면 text(제목 · 저자 같은 글)를 보인다 */
  | { pdf: string; text: string }
type LoadedPreview = Extract<DocPreview, { load: unknown }>

export function DocCard({ preview, title, titleTip, meta, metaTip, aside, turn, on, onOpen, onDoubleClick, ui, item, className = '' }: {
  preview: DocPreview
  /** 제목 (수식 · 강조가 든 부품이어도 된다) */
  title: ReactNode
  /** 제목에 마우스를 올리면 보이는 전체 제목 */
  titleTip?: string
  /** 속성 한 줄: 종류 · 날짜 (앞에 상태 점을 둘 수 있다) */
  meta: ReactNode
  metaTip?: string
  /** 상단줄 끝 자리 (☆ 즐겨찾기) */
  aside?: ReactNode
  /** 상단줄 맨 앞 차례 점 (답이 온 질문이 있을 때, CardTurn) */
  turn?: ReactNode
  on?: boolean
  onOpen(): void
  onDoubleClick?(): void
  ui: string
  item?: string
  className?: string
}) {
  const ref = useRef<HTMLElement>(null)
  const seen = useSeen(ref)
  // 카드 틀 (12/1 「카드 통일」 가 여는 카드): 미리보기 칸 · 상단줄(제목 + ☆) · 하단줄(종류 · 시각). 카드 전체가 열기
  return (
    <Card ref={ref} link on={on} className={`doc-card${className ? ` ${className}` : ''}`} role="link" tabIndex={0} data-ui={ui} data-ui-item={item}
      onClick={onOpen} onDoubleClick={onDoubleClick}
      onKeyDown={(e: KeyboardEvent) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen() } }}
      preview={<PreviewPane preview={preview} seen={seen} title={titleTip} card={ref} />}
      top={<>{turn}<span className="kcard-title doc-card-title" title={titleTip}>{title}</span>{aside && <CardActions>{aside}</CardActions>}</>}
      bottom={meta} bottomTip={metaTip} />
  )
}

function PreviewPane({ preview, seen, title, card }: { preview: DocPreview; seen: boolean; title?: string; card: RefObject<HTMLElement | null> }) {
  if ('load' in preview) {
    const doc = (on: boolean) => <LoadedDoc preview={preview} seen={on} title={title} />
    // 컴파일된 PDF가 있는 노트: 첫 쪽을 그리는 동안은 빈 칸, 그리지 못하면 원문으로
    return preview.pdf ? <PdfPane url={preview.pdf} seen={seen} card={card} or={(drawing, failed) => (drawing ? <TextPane text="" busy /> : doc(failed))} /> : doc(seen)
  }
  if ('pdf' in preview) return <PdfPane url={preview.pdf} seen={seen} card={card} or={(drawing) => <TextPane text={preview.text} busy={drawing} />} />
  return preview.plain ? <TextPane text={preview.text} /> : <DocPane src={preview.text} format={preview.format} title={title} />
}

function TextPane({ text, math = false, busy = false }: { text: string; math?: boolean; busy?: boolean }) {
  return <div className="doc-pv" aria-hidden inert data-loading={busy || undefined}><p className="doc-pv-text">{math ? <PreviewMath text={text} /> : text}</p></div>
}

/** 미리보기 글의 `$…$`를 KaTeX로 (공유 기호 파일의 정의와 함께). 그리지 못하는 수식은 원문 글자 그대로 둔다 */
function PreviewMath({ text }: { text: string }) {
  const macros = useConceptMacros()
  const parts = useMemo(() => text.split(/(\$[^$\n]+\$)/).map((s, i) => {
    if (i % 2 === 0) return { s, html: null }
    // KaTeX는 macros 객체에 \gdef를 적어 넣을 수 있어 조각마다 새로 복사한다
    try { return { s, html: katex.renderToString(s.slice(1, -1), { throwOnError: true, ...(macros && { macros: { ...macros } }) }) } } catch { return { s, html: null } }
  }), [text, macros])
  return <>{parts.map((p, i) => (p.html === null ? p.s : <span key={i} className="doc-pv-math" dangerouslySetInnerHTML={{ __html: p.html }} />))}</>
}

/**
 * 원문 → 미리보기. Markdown은 읽기 화면과 같은 렌더러로 그린 것을 줄여서(`.doc-pv-sheet`, 비율 `--doc-pv-scale`),
 * LaTeX 원문은 앱에 그리는 렌더러가 없어 표시 없는 글(docPreviewText)로 보인다.
 */
function DocPane({ src, format, numbered, title, busy = false }: { src: string | undefined; format?: PreviewFormat; numbered?: boolean; title?: string; busy?: boolean }) {
  const macros = useConceptMacros()
  const shown = useMemo(() => {
    if (!src) return { text: '' }
    if ((format ?? guessFormat(src)) === 'tex') return { text: docPreviewText(src, { format: 'tex', title }) }
    // 그리지 못하면(렌더러가 던지면) 카드는 글 미리보기로 남는다
    try { return { html: docPreviewHtml(src, { title, numbered, options: { macros, ...(!numbered && { assetUrl: conceptsApi.assetUrl }) } }) } } catch { return { text: docPreviewText(src, { format: 'md', title }) } }
  }, [src, format, numbered, title, macros])
  if (shown.html === undefined) return <TextPane math text={shown.text} busy={busy} />
  return <div className="doc-pv doc" aria-hidden inert data-toc-off><div className="doc-pv-sheet ob-md" dangerouslySetInnerHTML={{ __html: shown.html }} /></div>
}

/** 읽은 원문 앞부분 (key → 원문). 오래된 것부터 버린다 */
const sources = new Map<string, string>()
const reading = new Map<string, Promise<string>>()
const MAX_SOURCES = 200
/** 원문에서 쥐고 있는 글자 수 (미리보기는 그 앞부분만 그린다) */
const SOURCE_CHARS = 8192

function LoadedDoc({ preview, seen, title }: { preview: LoadedPreview; seen: boolean; title?: string }) {
  const { key } = preview
  const [src, setSrc] = useState(() => sources.get(key))
  const load = useRef(preview.load)
  load.current = preview.load
  useEffect(() => {
    setSrc(sources.get(key))
    if (!seen || sources.has(key)) return
    let live = true
    let p = reading.get(key)
    if (!p) {
      // 읽지 못하면 이 카드는 빈 미리보기로 두되 기억하지 않는다: 한 번 실패한 것이 다시 켤 때까지 남지 않게 (11/30 검토)
      p = load.current().then((s) => {
        const head = s.slice(0, SOURCE_CHARS)
        sources.set(key, head); reading.delete(key)
        while (sources.size > MAX_SOURCES) sources.delete(sources.keys().next().value!)
        return head
      }, () => { reading.delete(key); return '' })
      reading.set(key, p)
    }
    void p.then((s) => { if (live) setSrc(s) })
    return () => { live = false }
  }, [key, seen])
  return <DocPane src={src} format={preview.format} numbered={preview.numbered} title={title} busy={seen && src === undefined} />
}

/** PDF 첫 쪽. 그림이 없으면 or(그리는 중인가, 그리지 못했는가)가 그 자리를 그린다. 그림 폭은 카드 폭에서 잰다 */
function PdfPane({ url, seen, card, or }: { url: string; seen: boolean; card: RefObject<HTMLElement | null>; or(drawing: boolean, failed: boolean): ReactNode }) {
  const [img, setImg] = useState(() => cachedPdfThumb(url))
  useEffect(() => {
    setImg(cachedPdfThumb(url))
    if (!seen || cachedPdfThumb(url) !== undefined) return
    const stop = new AbortController()
    pdfThumb(url, card.current?.clientWidth ?? 200, stop.signal).then((d) => setImg(d)).catch(() => { /* 카드가 사라짐 */ })
    return () => stop.abort()
  }, [url, seen, card])
  if (!img) return or(seen && img === undefined, img === null)
  return <div className="doc-pv page" aria-hidden inert><img className="doc-pv-page" src={img} alt="" draggable={false} /></div>
}

/** 글 파일의 앞부분만 읽는다 (미리보기에는 앞 몇 KB면 된다. 긴 노트 전체를 받지 않게 다 읽기 전에 끊는다) */
export async function readTextHead(url: string, bytes = 8192): Promise<string> {
  const r = await req(url)
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  if (!r.body) return (await r.text()).slice(0, bytes)
  const reader = r.body.getReader()
  const dec = new TextDecoder()
  let out = ''
  let got = 0
  try {
    while (got < bytes) {
      const { done, value } = await reader.read()
      if (done) break
      got += value.byteLength
      out += dec.decode(value, { stream: true })
    }
  } finally { void reader.cancel().catch(() => { /* 이미 끝남 */ }) }
  return out
}

/** 카드가 화면 가까이(위아래 한 화면 반쯤) 한 번이라도 오면 true */
export function useSeen(ref: RefObject<HTMLElement | null>): boolean {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect() } }, { rootMargin: '400px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, seen])
  return seen
}
