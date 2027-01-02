import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { PaintColor } from './api/papers'
import { isDialogHostDisplayed } from './dialogVisibility'
import { josa, t } from './i18n'
import { DockHead } from './phone/DockHead'
import { usePhoneBack } from './phoneBack'
import { usePhone } from './phoneLayout'
import { useDismiss } from './useDismiss'

const PAINTS: { color: PaintColor; label: string; en: string }[] = [
  { color: 'yellow', label: '노랑', en: 'yellow' }, { color: 'green', label: '초록', en: 'green' },
  { color: 'blue', label: '파랑', en: 'blue' }, { color: 'pink', label: '분홍', en: 'pink' },
]

const paintTip = (paint: { label: string; en: string }, action: '하이라이트' | '바꾸기') =>
  t(`${paint.label}${josa(paint.label, '로')} ${action}`, action === '하이라이트' ? `Highlight ${paint.en}` : `Change to ${paint.en}`)

export function PaintDots({ color, onChange, onClear, disabled, action = '하이라이트' }: {
  color: PaintColor | null; onChange(color: PaintColor): void; disabled?: boolean; action?: '하이라이트' | '바꾸기'
  /** 주면 맨 앞에 회색(색 없음)을 둔다 (노트 블록의 하이라이트, 명세 123) */
  onClear?(): void
}) {
  return <div className="record-colors" role="group" aria-label={t('하이라이트 색', 'Highlight color')}>
    {onClear && <button type="button" className="record-swatch" style={{ background: 'var(--bg-hover)' }} title={t('색 없음', 'No color')} aria-label={t('색 없음', 'No color')}
      aria-pressed={color === null} disabled={disabled} onClick={onClear} />}
    {PAINTS.map((paint) => <button key={paint.color} type="button" className="record-swatch"
      style={{ background: `linear-gradient(var(--paint-${paint.color}), var(--paint-${paint.color})), var(--paper)` }}
      title={paintTip(paint, action)} aria-label={paintTip(paint, action)}
      aria-pressed={color === paint.color} disabled={disabled} onClick={() => onChange(paint.color)} />)}
  </div>
}

/**
 * 고른 글 앞의 색 동그라미: 지금 색을 보이고, 누르면 네 색 중에서 바꾼다 (10/19 피드백 10:09 반려 "고른 글과 그 색을 한 줄로").
 */
export function PaintPicker({ color, onChange, disabled }: { color: PaintColor; onChange(color: PaintColor): void; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useDismiss(open, box, () => setOpen(false))
  const now = PAINTS.find((p) => p.color === color) ?? PAINTS[0]!
  const tip = t(`고른 글 색: ${now.label} (눌러서 바꾸기)`, `Selection color: ${now.en} (click to change)`)
  return <div ref={box} className="record-paint-pick">
    <button type="button" className="record-swatch" style={{ background: `linear-gradient(var(--paint-${color}), var(--paint-${color})), var(--paper)` }}
      title={tip} aria-label={tip} aria-expanded={open} disabled={disabled} onClick={() => setOpen((v) => !v)} />
    {open && <div className="record-paint-pop"><PaintDots color={color} action="바꾸기" disabled={disabled} onChange={(next) => { onChange(next); setOpen(false) }} /></div>}
  </div>
}

/**
 * 글 선택을 유지하면서 스크롤 칸 밖에 띄우는 공용 기록 메뉴. anchor는 뷰포트 좌표다.
 * 폰에서는 고른 곳 옆 대신 화면 맨 아래의 칸으로 선다 (2027-01-02 사용자 승인 시안 phone-pdf-menu B): 읽던 글을 가리지 않고, 한 줄에 다 들어가지 않던 「기록」이 잘리지 않는다
 */
export function RecordMenu({ anchor, highlight = false, owner, label, where, quote, onClose, onDefault, children }: {
  anchor: { x: number; y: number }; highlight?: boolean; owner?: HTMLElement | null
  /** 폰의 아래 칸 첫 줄: 무엇을 골랐는지(없으면 「고른 글」), 어디인지(영역의 쪽), 그 글 */
  label?: string; where?: string; quote?: string
  onClose?(): void; onDefault?(): void; children: ReactNode
}) {
  const host = useRef<HTMLSpanElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [displayed, setDisplayed] = useState(false)
  const [position, setPosition] = useState(anchor)
  const callbacks = useRef({ onClose, onDefault })
  callbacks.current = { onClose, onDefault }
  const phone = usePhone()
  // 고른 글을 두고 닫으면 손을 뗄 때 메뉴가 다시 뜬다
  const shut = () => { window.getSelection()?.removeAllRanges(); callbacks.current.onClose?.() }
  usePhoneBack(shut, { on: phone && displayed })

  useLayoutEffect(() => {
    const element = owner ?? host.current
    if (!element) return
    const refresh = () => setDisplayed(isDialogHostDisplayed(element))
    refresh()
    const resize = new ResizeObserver(refresh)
    resize.observe(element)
    const changes = new MutationObserver(refresh)
    for (let ancestor: HTMLElement | null = element; ancestor; ancestor = ancestor.parentElement) {
      changes.observe(ancestor, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] })
    }
    return () => { resize.disconnect(); changes.disconnect() }
  }, [owner])

  useLayoutEffect(() => {
    const element = menu.current
    if (!displayed || !element || phone) return
    const positionMenu = () => {
      const rect = element.getBoundingClientRect()
      const gap = parseFloat(getComputedStyle(element).paddingLeft) || 0
      const x = Math.max(gap, Math.min(anchor.x, window.innerWidth - rect.width - gap))
      const preferredY = anchor.y + gap
      const y = Math.max(gap, Math.min(preferredY + rect.height <= window.innerHeight - gap ? preferredY : anchor.y - rect.height - gap, window.innerHeight - rect.height - gap))
      setPosition((current) => current.x === x && current.y === y ? current : { x, y })
    }
    positionMenu()
    const resize = new ResizeObserver(positionMenu)
    resize.observe(element)
    window.addEventListener('resize', positionMenu)
    return () => { resize.disconnect(); window.removeEventListener('resize', positionMenu) }
  }, [anchor.x, anchor.y, displayed, phone])

  useEffect(() => {
    if (!displayed) return
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) callbacks.current.onClose?.()
    }
    const scroll = (event: Event) => {
      const target = event.target
      const element = owner ?? host.current
      if (target instanceof Node && element && !menu.current?.contains(target) && (target.contains(element) || element.contains(target))) callbacks.current.onClose?.()
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || !isDialogHostDisplayed(owner ?? host.current)) return
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); callbacks.current.onClose?.() }
      const target = event.target
      const interactive = target instanceof Element && target.closest('button, input, textarea, select, [contenteditable="true"]')
      if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey && !event.altKey && !interactive && callbacks.current.onDefault) {
        event.preventDefault(); event.stopPropagation(); callbacks.current.onDefault()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', keydown, true)
    document.addEventListener('scroll', scroll, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', keydown, true)
      document.removeEventListener('scroll', scroll, true)
    }
  }, [displayed, owner])

  return <>
    <span ref={host} className="record-menu-host" aria-hidden="true" />
    {displayed && createPortal(<div ref={menu} className={`record-menu${phone ? ' docked' : highlight ? ' record-menu-highlight' : ''}`}
      data-ui={highlight ? '하이라이트 메뉴' : '고른 글 메뉴'} role="toolbar" aria-label={highlight ? t('하이라이트 메뉴', 'Highlight menu') : t('고른 글 메뉴', 'Selection menu')}
      style={phone ? undefined : { left: position.x, top: position.y }} onMouseDown={(event) => event.preventDefault()}>
      {phone ? <><DockHead label={label ?? (highlight ? t('하이라이트', 'Highlight') : t('고른 글', 'Selected'))} quote={where && quote ? `${where} · ${quote}` : where ?? quote} copy={quote} onClose={shut} /><div className="dock-row">{children}</div></> : children}
    </div>, document.body)}
  </>
}
