import { useEffect, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../i18n'
import { Icon } from '../icons'
import type { OutlineItem } from '../pdfNav'
import { Sheet } from './Sheet'

/** 폰의 PDF 위에 뜬 쪽 번호 (2027-01-02 사용자 승인 시안 phone-pdf-menu). 넘기는 동안 뚜렷하고 멈추면 옅다. 누르면 쪽으로 가기와 목차 */
export function PdfPages({ area, current, count, outline, onPage, onGo }: {
  area: RefObject<HTMLElement | null>; current: number; count: number; outline: OutlineItem[]; onPage(n: number): void; onGo(it: OutlineItem): void
}) {
  const [open, setOpen] = useState(false), [moving, setMoving] = useState(true), [typed, setTyped] = useState<string | null>(null)
  useEffect(() => {
    const el = area.current
    let timer = window.setTimeout(() => setMoving(false), 2000)
    const scroll = () => { setMoving(true); window.clearTimeout(timer); timer = window.setTimeout(() => setMoving(false), 1500) }
    el?.addEventListener('scroll', scroll, { passive: true })
    return () => { window.clearTimeout(timer); el?.removeEventListener('scroll', scroll) }
  }, [area])
  const here = outline.reduce((at, it, i) => (it.page <= current ? i : at), -1)
  const close = () => { setOpen(false); setTyped(null) }
  return <>
    <button type="button" className={`pdf-page-pill${moving ? '' : ' still'}`} data-ui="쪽 번호" aria-label={t(`${current}쪽, 모두 ${count}쪽. 쪽으로 가기와 목차`, `Page ${current} of ${count}. Go to page and contents`)} onClick={() => setOpen(true)}>{Icon.list}{current} / {count}</button>
    {open && createPortal(<Sheet head={t('쪽 · 목차', 'Pages · contents')} ui="쪽 시트" onClose={close}>
      <div className="pdf-page-go">
        {count > 1 && <input type="range" min={1} max={count} value={current} aria-label={t('쪽 넘기기', 'Turn pages')} onChange={(e) => onPage(Number(e.target.value))} />}
        <input inputMode="numeric" enterKeyHint="go" aria-label={t('쪽', 'Page')} value={typed ?? String(current)} onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value.replace(/\D/g, ''))} onBlur={() => setTyped(null)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); /* 닫으며 초점이 돌아간 쪽 번호를 같은 Enter가 다시 누르지 않게 */ onPage(Number(typed) || current); close() } }} />
        <span className="muted">/ {count}</span>
      </div>
      {outline.length > 0
        ? <div className="ph-lines-box" data-ui="목차">{outline.map((it, i) => <button key={i} type="button" className={`ph-line pdf-page-toc${i === here ? ' on' : ''}`} aria-current={i === here || undefined} style={{ paddingInlineStart: `calc(14px + ${it.depth} * var(--sp-4))` }} onClick={() => { onGo(it); close() }}><span>{it.title}</span><span className="muted">{it.page}</span></button>)}</div>
        : <p className="muted">{t('이 PDF에는 목차가 없습니다', 'This PDF has no contents')}</p>}
    </Sheet>, document.body)}
  </>
}
