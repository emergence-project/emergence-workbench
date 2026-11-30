import katex from 'katex'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { docPreviewText, type PreviewFormat } from './docPreviewText'
import { cachedPdfThumb, pdfThumb } from './pdfThumb'
import { req } from './api'
import { useConceptMacros } from './conceptMacros'

/**
 * 문서 카드 (11/30 피드백 「노트/문서/논문 카드 디자인 통일」 안 A, 디자인 시스템 3절 `.doc-card`).
 * 위는 문서 자신의 첫 부분을 옅게 그린 미리보기(노트 · 개념노트는 원문 앞 400자를 표시 없는 글로, 논문은 PDF 첫 쪽),
 * 아래는 제목 한 줄과 속성 한 줄(종류 · 날짜). 개념노트 · 노트 · 논문이 같은 카드를 쓴다.
 * 미리보기는 카드가 화면 가까이 올 때 읽고(IntersectionObserver), 읽은 글 · 그림은 이 탭의 메모리에 둔다.
 */
export type DocPreview =
  /** 이미 가진 글 (원문이면 format을 적는다. 미리보기 글로 바꿔 보인다) */
  | { text: string; format?: PreviewFormat; plain?: boolean }
  /** 화면에 들어올 때 읽는 원문. key가 같으면 다시 읽지 않는다(고친 때를 key에 넣는다) */
  | { key: string; load(): Promise<string>; format?: PreviewFormat }
  /** PDF 첫 쪽. 그리기 전 · 그리지 못하면 text(제목 · 저자 같은 글)를 보인다 */
  | { pdf: string; text: string }

export function DocCard({ preview, title, titleTip, meta, metaTip, aside, on, onOpen, onDoubleClick, ui, item, className = '' }: {
  preview: DocPreview
  /** 제목 (수식 · 강조가 든 부품이어도 된다) */
  title: ReactNode
  /** 제목에 마우스를 올리면 보이는 전체 제목 */
  titleTip?: string
  /** 속성 한 줄: 종류 · 날짜 (앞에 상태 점을 둘 수 있다) */
  meta: ReactNode
  metaTip?: string
  /** 제목 오른쪽 (☆ 즐겨찾기) */
  aside?: ReactNode
  on?: boolean
  onOpen(): void
  onDoubleClick?(): void
  ui: string
  item?: string
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const seen = useSeen(ref)
  return (
    <div ref={ref} className={`doc-card card-link${on ? ' on' : ''}${className ? ` ${className}` : ''}`} role="link" tabIndex={0} data-ui={ui} data-ui-item={item}
      onClick={onOpen} onDoubleClick={onDoubleClick}
      onKeyDown={(e: KeyboardEvent) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen() } }}>
      <PreviewPane preview={preview} seen={seen} title={titleTip} />
      <div className="doc-card-text">
        <div className="doc-card-head"><span className="doc-card-title" title={titleTip}>{title}</span>{aside}</div>
        <span className="doc-card-meta" title={metaTip}>{meta}</span>
      </div>
    </div>
  )
}

function PreviewPane({ preview, seen, title }: { preview: DocPreview; seen: boolean; title?: string }) {
  if ('pdf' in preview) return <PdfPane url={preview.pdf} text={preview.text} seen={seen} />
  if ('load' in preview) return <LoadedText preview={preview} seen={seen} title={title} />
  return preview.plain ? <TextPane text={preview.text} /> : <TextPane math text={docPreviewText(preview.text, { format: preview.format, title })} />
}

function TextPane({ text, math = false, busy = false }: { text: string; math?: boolean; busy?: boolean }) {
  return <div className="doc-pv" aria-hidden data-loading={busy || undefined}><p className="doc-pv-text">{math ? <PreviewMath text={text} /> : text}</p></div>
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

/** 읽은 원문 (key → 미리보기 글). 오래된 것부터 버린다 */
const texts = new Map<string, string>()
const reading = new Map<string, Promise<string>>()
const MAX_TEXTS = 200

function LoadedText({ preview, seen, title }: { preview: { key: string; load(): Promise<string>; format?: PreviewFormat }; seen: boolean; title?: string }) {
  const { key } = preview
  const [text, setText] = useState(() => texts.get(key))
  const load = useRef(preview.load)
  load.current = preview.load
  useEffect(() => {
    setText(texts.get(key))
    if (!seen || texts.has(key)) return
    let live = true
    let p = reading.get(key)
    if (!p) {
      // 읽지 못하면 이 카드는 빈 미리보기로 두되 기억하지 않는다: 한 번 실패한 것이 다시 켤 때까지 남지 않게 (11/30 검토)
      p = load.current().then((src) => docPreviewText(src, { format: preview.format, title }))
        .then((s) => {
          texts.set(key, s); reading.delete(key)
          while (texts.size > MAX_TEXTS) texts.delete(texts.keys().next().value!)
          return s
        }, () => { reading.delete(key); return '' })
      reading.set(key, p)
    }
    void p.then((s) => { if (live) setText(s) })
    return () => { live = false }
  }, [key, seen, preview.format, title])
  return <TextPane math text={text ?? ''} busy={seen && text === undefined} />
}

function PdfPane({ url, text, seen }: { url: string; text: string; seen: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [img, setImg] = useState(() => cachedPdfThumb(url))
  useEffect(() => {
    setImg(cachedPdfThumb(url))
    if (!seen || cachedPdfThumb(url) !== undefined) return
    const stop = new AbortController()
    pdfThumb(url, ref.current?.clientWidth ?? 200, stop.signal).then((d) => setImg(d)).catch(() => { /* 카드가 사라짐 */ })
    return () => stop.abort()
  }, [url, seen])
  return (
    <div ref={ref} className={`doc-pv${img ? ' page' : ''}`} aria-hidden data-loading={(seen && img === undefined) || undefined}>
      {img ? <img className="doc-pv-page" src={img} alt="" draggable={false} /> : <p className="doc-pv-text">{text}</p>}
    </div>
  )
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
function useSeen(ref: React.RefObject<HTMLElement | null>): boolean {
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
