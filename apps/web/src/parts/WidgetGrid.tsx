import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import {
  addWidget, foldLayout, GRID_COLS, GRID_GAP_PX, GRID_ROW_PX, GRID_WIDE_COLS, gridColsFor, moveWidget, nudgeWidget, removeWidget, resizeWidget, overlaps, settle,
  type WidgetAmount, type WidgetPeriod, type WidgetPlace, type WidgetSize, type WidgetView,
} from '@rw/core'
import { Icon } from '../icons'
import { t } from '../i18n'
import { useDismiss } from '../useDismiss'
import { Button, IconButton, TextButton } from './Button'
import { MoreMenu, type MoreItem } from './MoreMenu'
import { cx } from './cx'
import { Tag } from './Tag'
import { Empty } from './Empty'

/**
 * 위젯 격자 (12/5 사용자 결정, .agents/goals/archive/2026-12-05-grid-home.md): 가로 4칸 · 줄 높이 96px · 간격 16px로 고정한 첫 화면 틀.
 * 본문이 좁으면 2칸, 폰 폭이면 1칸으로 접는다(@rw/core foldLayout, CSS 컨테이너 쿼리와 같은 폭). 「배치 고치기」를 켜면 위젯마다
 * ⋮⋮(옮기기) · 오른쪽 아래 모서리(크기) · ⋯(고르기, 있는 위젯만) · ×(제거)와 크기 표시 「3 × 2」가 보인다. 옮기고 바꾼 것은 칸에 붙고,
 * 겹치면 아래 위젯이 밀려 내려간다. 고칠 때마다 onLayout으로 알린다(키보드는 잠깐 모아서). 배치를 고치는 일은 4 · 5칸일 때만 한다.
 * 5칸 (12/6 사용자 결정): wide를 받은 화면은 본문이 넓으면(GRID_WIDE_PX) 칸 폭을 늘리지 않고 5칸으로 펴고, 5칸 배치를 따로 쓰고 남긴다.
 */

/** 위젯 고르기 값과 그 이름 */
export const PERIOD_LABEL: Record<WidgetPeriod, string> = { today: t('오늘', 'Today'), week: t('이번 주', 'This week'), month: t('이번 달', 'This month'), all: t('전체', 'All') }
const amountLabel = (a: WidgetAmount) => a === 'fit' ? t('크기에 맞춤', 'Fit to size') : t(`${a}개`, `${a}`)
const VIEW_LABEL: Record<WidgetView, string> = { cards: t('카드', 'Cards'), list: t('목록', 'List') }

/** 위젯 하나의 정의. at이 있으면 기본 배치에 들고, 없으면 「+ 위젯」에서 더한다 */
export interface WidgetDef {
  id: string
  title: string
  /** 「+ 위젯」 목록의 한 줄 설명 */
  desc: string
  /** 피드백 부위 이름 (data-ui) */
  ui: string
  size: WidgetSize
  min: WidgetSize
  at?: { x: number; y: number }
  /** 5칸 격자의 처음 크기와 자리 (wide를 받은 화면만). at이 없으면 5칸 기본 배치에 들지 않는다 */
  wide?: { size: WidgetSize; at?: { x: number; y: number } }
  /** 저장한 배치에 새로 끼울 때 밀지 않을 위젯 (명세 114): 기본 자리가 이 위젯과 겹치면 그 바로 아래에 격자 폭 전체로 놓는다 */
  under?: string
  /** 위젯 밖으로 떠 나오는 판(찾기 결과 등)을 자르지 않는다. 내용은 제 칸 안에 맞춰야 한다 */
  spill?: boolean
  /** 한 줄 높이일 때 내용 높이만 쓴다 (찾기 칸, 12/12): 그 줄에 이런 위젯만 있으면 보기에서 줄 높이를 내용에 맞춘다 (rowTracks) */
  fit?: boolean
  /** 위젯이 받는 고르기와 처음 값 (⋯ 메뉴). 둘 이상 고를 수 있는 것만 메뉴에 나온다 */
  options?: { period?: readonly WidgetPeriod[]; amount?: readonly WidgetAmount[]; view?: readonly WidgetView[] }
  defaults?: { period?: WidgetPeriod; amount?: WidgetAmount; view?: WidgetView }
  render(place: Required<Pick<WidgetPlace, 'period' | 'amount' | 'view'>> & WidgetPlace): ReactNode
}

/** 배치 계산에 쓰는 위젯 정의의 부분 (그리는 함수 없이) */
export type WidgetShape = Pick<WidgetDef, 'id' | 'size' | 'min' | 'at' | 'wide' | 'under'>

/**
 * 4 · 5칸 격자의 줄 높이 (grid-template-rows). 줄은 96px이다. 보기에서 한 줄을 한 줄 높이의 fit 위젯(찾기 칸)만 차지하면 그 줄은 내용 높이다:
 * 찾기 칸 아래에 빈 곳(46px쯤)이 남아 아래 위젯이 내려가지 않게 (12/6 남은 것). 빈 줄과 배치 고치기에서는 96px 그대로다(끌기 계산이 칸 높이를 쓴다)
 */
export function rowTracks(shown: readonly WidgetPlace[], rows: number, fits: (id: string) => boolean, editing: boolean, grown: readonly string[] = []): string {
  return Array.from({ length: rows }, (_, y) => {
    const here = shown.filter((p) => p.y <= y && y < p.y + p.h)
    if (editing) return `${GRID_ROW_PX}px`
    // 펼친 위젯(useWidgetGrow)이 걸친 줄은 내용만큼 늘어 아래 위젯을 민다 (12/12 22:44 피드백)
    if (here.some((p) => grown.includes(p.id))) return `minmax(${GRID_ROW_PX}px, auto)`
    return here.length > 0 && here.every((p) => p.h === 1 && fits(p.id)) ? 'auto' : `${GRID_ROW_PX}px`
  }).join(' ')
}

/** 펼친 위젯이 격자에 알리는 곳 (useWidgetGrow) */
const GrowContext = createContext<{ id: string; set(id: string, on: boolean): void } | null>(null)

/**
 * 「n개 더 보기」로 편 위젯이 칸 안에서 굴리지 않고 내용만큼 늘어 아래 위젯을 민다 (12/12 22:44 피드백 「주제 더 보기로 펼치면 노트가 밀리면서 다 보여주면」).
 * 이 위젯이 걸친 격자 줄이 내용 높이가 되고, 위젯에 is-grown이 붙어 자르지 않는다. 격자 밖에서 부르면 아무것도 하지 않는다
 */
export function useWidgetGrow(on: boolean): void {
  const ctx = useContext(GrowContext)
  const id = ctx?.id, set = ctx?.set
  useEffect(() => {
    if (!id || !set) return
    set(id, on)
    return () => set(id, false)
  }, [id, set, on])
}

/** 칸 수에 맞는 처음 크기와 자리: 5칸은 wide, 없으면 4칸 것 */
const shapeFor = (d: WidgetShape, cols: number) => cols === GRID_WIDE_COLS ? { size: d.wide?.size ?? d.size, at: d.wide?.at } : { size: d.size, at: d.at }

/** 코드의 기본 배치: 그 칸 수의 자리(at)가 있는 위젯 */
export const defaultLayout = (defs: readonly WidgetShape[], cols = GRID_COLS): WidgetPlace[] =>
  settle(defs.flatMap((d) => { const { size, at } = shapeFor(d, cols); return at ? [{ id: d.id, x: at.x, y: at.y, w: size.w, h: size.h }] : [] }))

/**
 * 저장된 배치를 이 화면의 위젯에 맞춘다: 없으면 기본 배치, 모르는 위젯은 빼고, 최소 크기보다 작으면 늘린다.
 * known(배치를 저장할 때 알던 위젯, 12/8 @rw/core knownOf)을 받으면, 기본 배치에 드는 위젯 가운데 그 목록에 없던 것(저장한 뒤 새로 생긴 위젯)을
 * 기본 자리에 더하고 겹치는 위젯은 아래로 민다(under로 적은 위젯은 밀지 않고 그 아래에 놓는다). 목록에 있는데 배치에 없는 위젯은 사용자가 뺀 것이라 더하지 않는다
 */
export function resolveLayout(defs: readonly WidgetShape[], stored: readonly WidgetPlace[] | undefined, cols = GRID_COLS, known?: readonly string[]): WidgetPlace[] {
  if (!stored) return defaultLayout(defs, cols)
  let list = settle(stored.flatMap((p) => {
    const d = defs.find((x) => x.id === p.id)
    if (!d) return []
    const w = Math.min(cols, Math.max(p.w, d.min.w))
    return [{ ...p, w, x: Math.min(p.x, cols - w), h: Math.max(p.h, d.min.h) }]
  }))
  if (!known) return list
  for (const d of defs) {
    if (known.includes(d.id) || list.some((p) => p.id === d.id)) continue
    const { size, at } = shapeFor(d, cols)
    if (!at) continue
    const place: WidgetPlace = { id: d.id, x: Math.min(at.x, cols - size.w), y: at.y, w: size.w, h: size.h }
    const keep = list.find((p) => p.id === d.under)
    list = settle([...list, keep && overlaps(place, keep) ? { ...place, x: 0, y: keep.y + keep.h, w: cols } : place], d.id)
  }
  return list
}

const sameLayout = (a: readonly WidgetPlace[], b: readonly WidgetPlace[]) => JSON.stringify(a) === JSON.stringify(b)

/** 폰 폭(1칸)에서는 위젯이 내용 높이를 쓰되 제 줄 수를 넘지 않는다 */
const capStyle = (h: number): Record<string, string> => ({ '--wg-max': `${h * GRID_ROW_PX + (h - 1) * GRID_GAP_PX}px` })
const ARROWS: Record<string, readonly [number, number] | undefined> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

interface Drag { id: string; mode: 'move' | 'resize'; x: number; y: number; start: WidgetPlace[]; cell: { w: number; h: number } }

type SaveLayout = (next: WidgetPlace[] | undefined) => void
/** 배치를 저장할 곳: 5칸 배치는 wide의 것, 아니면 4칸 것. 칸 수는 고친 때의 것을 넘긴다(저장이 늦어도 그 사이 칸 수가 바뀐 배치에 넣지 않게, 12/7) */
export const layoutTarget = (cols: number, onLayout4: SaveLayout, wide?: { onLayout: SaveLayout }): SaveLayout =>
  cols === GRID_WIDE_COLS && wide ? wide.onLayout : onLayout4

export function WidgetGrid({ defs, layout: layout4, known: known4, onLayout: onLayout4, wide, ui, className }: {
  defs: readonly WidgetDef[]
  /** 설정에 남은 이 화면 종류의 배치 (없으면 기본 배치) */
  layout: readonly WidgetPlace[] | undefined
  /** 그 배치를 저장할 때 알던 위젯 (12/8, @rw/core knownOf). 없으면 새 위젯을 저절로 더하지 않는다 */
  known?: readonly string[]
  /** 바뀐 배치. undefined면 기본으로 */
  onLayout(next: WidgetPlace[] | undefined): void
  /** 넓은 본문의 5칸 배치와 바꾸기 (12/6). 없으면 넓어도 4칸 */
  wide?: { layout: readonly WidgetPlace[] | undefined; known?: readonly string[]; onLayout(next: WidgetPlace[] | undefined): void }
  ui: string
  className?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const [cols, setCols] = useState<1 | 2 | 4 | 5>(4)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<WidgetPlace[] | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [grown, setGrown] = useState<string[]>([])
  const growKeys = useRef(new Map<string, { id: string; set(id: string, on: boolean): void }>())
  const grow = useCallback((id: string, on: boolean) => setGrown((g) => on === g.includes(id) ? g : on ? [...g, id] : g.filter((x) => x !== id)), [])
  // 배치의 칸 수: 5칸 본문이면 5칸 배치, 아니면(접힌 화면 포함) 4칸 배치
  const full = cols === GRID_WIDE_COLS ? GRID_WIDE_COLS : GRID_COLS
  const layout = full === GRID_WIDE_COLS ? wide?.layout : layout4
  const onLayout = layoutTarget(full, onLayout4, wide)
  const known = full === GRID_WIDE_COLS ? wide?.known : known4
  const saved = resolveLayout(defs, layout, full, known)
  const list = draft ?? saved
  const save = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** 저장을 기다리는 배치와 그 칸 수 (키보드로 잇달아 옮길 때 잠깐 모은다) */
  const pending = useRef<{ next: WidgetPlace[]; cols: number } | null>(null)
  // 저장 함수는 늘 지금 그린 것을 쓴다: 화면을 떠날 때(정리 함수)나 0.5초 뒤에 저장해도 처음 그린 때의 함수(옛 설정 값)를 쓰지 않게 (12/7)
  const targets = useRef({ onLayout4, wide })
  targets.current = { onLayout4, wide }

  // 컨테이너 쿼리와 같은 폭에서 접는다 (CSS가 칸 수를, 여기서 자리를 정한다)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => { if (el.clientWidth) setCols(gridColsFor(el.clientWidth, !!wide)) }
    measure()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [!!wide]) // eslint-disable-line react-hooks/exhaustive-deps
  // 4칸 ↔ 5칸이 바뀌면 다른 배치이므로 고치던 사본을 버린다. 기다리던 저장은 고친 칸 수의 배치에 먼저 한다
  useEffect(() => { flush(); setDraft(null); setDrag(null) }, [full])
  // 폰 폭이면 고치기를 끝낸다. 2칸으로 접힌 화면에서는 고치는 동안만 4칸으로 펼쳐 보인다 (12/6)
  useEffect(() => { if (cols === 1) setEditing(false) }, [cols])
  const view: 1 | 2 | 4 | 5 = editing && cols < GRID_COLS ? GRID_COLS : cols
  // 설정이 다른 곳에서 바뀌면(다른 맥 · 다른 창) 고치던 사본을 버린다. 저장을 기다리는 중이면 그대로
  const layoutKey = JSON.stringify(layout ?? null)
  useEffect(() => { if (!pending.current && !drag) setDraft(null) }, [layoutKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => flush(), [])

  /** 기다리던 저장을 곧바로 한다. ref만 읽어 어느 때 그린 함수로 불러도 같다 */
  function flush() {
    if (save.current) clearTimeout(save.current)
    save.current = null
    const p = pending.current
    pending.current = null
    if (p) layoutTarget(p.cols, targets.current.onLayout4, targets.current.wide)(p.next)
  }
  /** 바뀐 배치를 보이고 저장한다. later면 잠깐 모아서(키보드로 잇달아 옮길 때) */
  const commit = (next: WidgetPlace[], later = false) => {
    setDraft(next)
    if (sameLayout(next, saved) && !pending.current) return
    pending.current = { next, cols: full }
    if (save.current) clearTimeout(save.current)
    save.current = later ? setTimeout(flush, 500) : null
    if (!later) flush()
  }

  const shown = foldLayout(list, view, full)
  // 2칸으로 접으면 접은 줄 하나가 격자 한 줄: 높이는 내용만큼(줄 수가 최대), 나란한 둘은 키 큰 쪽에 맞춘다
  const foldRows = [...new Set(shown.map((p) => p.y))].sort((a, b) => a - b)
  const hidden = defs.filter((d) => !list.some((p) => p.id === d.id))
  const rows = Math.max(1, ...shown.map((p) => p.y + p.h))
  const defOf = (id: string) => defs.find((d) => d.id === id)!

  const startDrag = (e: ReactPointerEvent<HTMLElement>, id: string, mode: Drag['mode']) => {
    const el = box.current
    if (!el || e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const width = el.getBoundingClientRect().width
    setDrag({ id, mode, x: e.clientX, y: e.clientY, start: list, cell: { w: (width - (full - 1) * GRID_GAP_PX) / full + GRID_GAP_PX, h: GRID_ROW_PX + GRID_GAP_PX } })
  }
  const dragTo = (e: ReactPointerEvent<HTMLElement>) => {
    if (!drag) return
    const p = drag.start.find((x) => x.id === drag.id)
    if (!p) return
    const dx = Math.round((e.clientX - drag.x) / drag.cell.w), dy = Math.round((e.clientY - drag.y) / drag.cell.h)
    const next = drag.mode === 'move' ? moveWidget(drag.start, drag.id, p.x + dx, p.y + dy, full) : resizeWidget(drag.start, drag.id, p.w + dx, p.h + dy, defOf(drag.id).min, full)
    if (!sameLayout(next, list)) setDraft(next)
  }
  const endDrag = () => { if (!drag) return; setDrag(null); commit(list) }
  const cancelDrag = () => { if (!drag) return; setDraft(drag.start); setDrag(null) }

  // 끄는 중 Esc: 끌기 전 배치로 (누른 단추에 초점이 없어도)
  useEffect(() => {
    if (!drag) return
    const onEsc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setDraft(drag.start); setDrag(null) } }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [drag])

  /** ⋮⋮ · 모서리의 키보드: 화살표로 옮기고, shift+화살표(모서리는 화살표만)로 크기를 바꾼다. Esc는 끌기를 멈춘다 */
  const onKey = (e: KeyboardEvent, id: string, resize: boolean) => {
    if (e.key === 'Escape') { cancelDrag(); return }
    const dir = ARROWS[e.key]
    const p = list.find((x) => x.id === id)
    if (!dir || !p) return
    e.preventDefault()
    const [dx, dy] = dir
    if (resize || e.shiftKey) commit(resizeWidget(list, id, p.w + dx, p.h + dy, defOf(id).min, full), true)
    else if (dy) commit(nudgeWidget(list, id, dy === 1 ? 1 : -1, full), true)
    else commit(moveWidget(list, id, p.x + dx, p.y, full), true)
  }

  const setOption = (id: string, patch: Partial<Pick<WidgetPlace, 'period' | 'amount' | 'view'>>) => commit(list.map((p) => p.id === id ? { ...p, ...patch } : p))
  const optionItems = (d: WidgetDef, p: WidgetPlace): MoreItem[] => {
    const o = d.options ?? {}
    const v = { period: p.period ?? d.defaults?.period, amount: p.amount ?? d.defaults?.amount, view: p.view ?? d.defaults?.view }
    return [
      ...(o.period && o.period.length > 1 ? o.period.map((x) => ({ label: PERIOD_LABEL[x], checked: v.period === x, radio: { group: t('기간', 'Period'), ui: '위젯 기간' }, onClick: () => setOption(d.id, { period: x }) })) : []),
      ...(o.amount && o.amount.length > 1 ? o.amount.map((x, i) => ({ label: amountLabel(x), checked: v.amount === x, divider: i === 0 && !!o.period, radio: { group: t('보이는 양', 'Amount'), ui: '위젯 보이는 양' }, onClick: () => setOption(d.id, { amount: x }) })) : []),
      ...(o.view && o.view.length > 1 ? o.view.map((x, i) => ({ label: VIEW_LABEL[x], checked: v.view === x, divider: i === 0 && !!(o.period || o.amount), radio: { group: t('보기', 'View'), ui: '위젯 보기' }, onClick: () => setOption(d.id, { view: x }) })) : []),
    ]
  }

  /** 위젯마다 같은 값(바뀌지 않는 객체)을 넘겨 펼침 알림이 다시 돌지 않게 */
  const growFor = (id: string) => {
    let v = growKeys.current.get(id)
    if (!v) { v = { id, set: grow }; growKeys.current.set(id, v) }
    return v
  }
  const canEdit = cols !== 1
  return (
    <div className={`wg${editing ? ' is-editing' : ''}${drag ? ' is-dragging' : ''}${className ? ` ${className}` : ''}`} data-ui={ui}>
      <div ref={box} className="wg-grid" data-cols={view} style={view >= GRID_COLS ? { gridTemplateRows: rowTracks(shown, rows, (id) => !!defOf(id).fit, editing, grown) } : undefined}
        onPointerMove={dragTo} onPointerUp={endDrag} onPointerCancel={cancelDrag}>
        {drag && <div className="wg-guides" aria-hidden style={{ gridRow: `1 / span ${rows + 1}` }}>{Array.from({ length: (rows + 1) * full }, (_, i) => <span key={i} />)}</div>}
        {shown.map((p) => {
          const d = defOf(p.id)
          const items = editing ? optionItems(d, p) : []
          const place = { ...p, period: p.period ?? d.defaults?.period ?? 'all', amount: p.amount ?? d.defaults?.amount ?? 'fit', view: p.view ?? d.defaults?.view ?? 'cards' }
          return (
            <section key={p.id} className={`wg-item${d.spill ? ' wg-spill' : ''}${drag?.id === p.id ? ' is-drag' : ''}${!editing && grown.includes(p.id) ? ' is-grown' : ''}`} data-ui={d.ui} data-widget={p.id}
              style={view === 1
                ? capStyle(p.h)
                : view === 2
                  ? { ...capStyle(p.h), gridColumn: `${p.x + 1} / span ${p.w}`, gridRow: `${foldRows.indexOf(p.y) + 1}` }
                  : { gridColumn: `${p.x + 1} / span ${p.w}`, gridRow: `${p.y + 1} / span ${p.h}` }}>
              <GrowContext.Provider value={growFor(p.id)}><div className="wg-body" inert={editing}>{d.render(place)}</div></GrowContext.Provider>
              {editing && <>
                <div className="wg-edit" data-ui="위젯 고치기 줄">
                  <IconButton sm className="wg-handle" data-ui="위젯 옮기기" data-tip={t('끌어 옮기기 · 화살표 · shift+화살표로 크기', 'Drag to move · arrows · shift+arrows resize')} aria-label={t(`옮기기 — ${d.title}`, `Move: ${d.title}`)}
                    onPointerDown={(e) => startDrag(e, p.id, 'move')} onKeyDown={(e) => onKey(e, p.id, false)}>⋮⋮</IconButton>
                  <b className="wg-name">{d.title}</b>
                  <Tag className="wg-size" data-ui="위젯 크기">{`${p.w} × ${p.h}`}</Tag>
                  {items.length > 0 && <MoreMenu small items={items} ui="위젯 고르기" tip={t('위젯 고르기', 'Widget options')} />}
                  <IconButton sm muted data-ui="위젯 빼기" data-tip={t('제거', 'Remove')} aria-label={t(`제거 — ${d.title}`, `Remove: ${d.title}`)} onClick={() => commit(removeWidget(list, p.id))}>{Icon.x}</IconButton>
                </div>
                <IconButton sm muted className="wg-corner" data-ui="위젯 크기 바꾸기" data-tip={t('끌어 크기 바꾸기 · 화살표', 'Drag to resize · arrows')} aria-label={t(`크기 바꾸기 — ${d.title}`, `Resize: ${d.title}`)}
                  onPointerDown={(e) => startDrag(e, p.id, 'resize')} onKeyDown={(e) => onKey(e, p.id, true)}>◢</IconButton>
              </>}
            </section>
          )
        })}
        {shown.length === 0 && <Empty className="wg-none">{t('위젯이 없습니다. 「배치 고치기」 › 「+ 위젯」으로 더합니다.', 'No widgets. Add one with Edit layout › + Widget.')}</Empty>}
      </div>
      {/* 배치 고치기는 가끔 쓰므로 위젯이 끝나는 맨 아래에 (12/26 피드백 「더 좋은 자리」). 고치는 동안에는 같은 자리의 줄이 화면 아래에 붙어 따라온다 */}
      {(canEdit || editing) && <div className={cx('wg-foot', editing && 'is-on')} data-ui="배치 머리">
        {editing ? <>
          <span className="wg-state">{t('배치 고치는 중', 'Editing layout')}</span>
          {wide && <span className="wg-state">{full === GRID_WIDE_COLS ? t('· 넓은 화면 5칸', '· wide, 5 columns') : t('· 4칸', '· 4 columns')}</span>}
          <TextButton sm data-ui="배치 기본으로" disabled={!layout} title={wide ? t('지금 보이는 배치(4칸 또는 넓은 화면 5칸)를 처음 모습으로', 'Back to the default for the layout on screen (4 columns or wide 5 columns)') : t('이 화면 종류의 배치를 처음 모습으로', 'Back to the default layout for this kind of screen')}
            onClick={() => { pending.current = null; if (save.current) clearTimeout(save.current); setDraft(null); onLayout(undefined) }}>{t('기본으로', 'Default')}</TextButton>
          <AddWidget hidden={hidden} cols={full} onAdd={(d) => { const { size, at } = shapeFor(d, full); commit(addWidget(list, { id: d.id, x: at?.x ?? 0, y: 0, w: size.w, h: size.h })) }} />
          {/* 「완료」 (12/13 피드백): 배치는 바꿀 때마다 저장되므로 「저장」이 아니고, 고치기만 마친다 */}
          <Button sm primary data-ui="배치 끝내기" onClick={() => { flush(); setEditing(false) }}>{t('완료', 'Done')}</Button>
        </> : <Button sm data-ui="배치 고치기" title={wide
          ? t('위젯을 옮기고 크기를 바꾸고 빼거나 더합니다. 같은 종류의 모든 화면에 함께 쓰이고, 4칸과 넓은 화면 5칸의 배치는 따로 남습니다', 'Move, resize, remove or add widgets. Applies to every screen of this kind; the 4-column and wide 5-column layouts are kept apart')
          : t('위젯을 옮기고 크기를 바꾸고 빼거나 더합니다. 같은 종류의 모든 화면에 함께 쓰입니다', 'Move, resize, remove or add widgets. Applies to every screen of this kind')}
          onClick={() => setEditing(true)}>{t('배치 고치기', 'Edit layout')}</Button>}
      </div>}
    </div>
  )
}

/** 「+ 위젯」: 숨긴 위젯과 그 처음 크기, 「추가」 */
function AddWidget({ hidden, cols, onAdd }: { hidden: readonly WidgetDef[]; cols: number; onAdd(d: WidgetDef): void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  useDismiss(open, ref, () => setOpen(false))
  return (
    <span className="wg-add" ref={ref}>
      <Button sm on={open} data-ui="위젯 더하기" aria-expanded={open} onClick={() => setOpen(!open)}>{t('+ 위젯', '+ Widget')}</Button>
      {open && <div className="wg-add-panel" data-ui="위젯 더하기 목록">
        <p className="wg-add-head">{t('이 화면에서 뺀 위젯과 아직 두지 않은 위젯', 'Widgets removed from or not yet on this screen')}</p>
        {hidden.length === 0 ? <Empty>{t('더할 위젯이 없습니다.', 'Nothing to add.')}</Empty> : hidden.map((d) => (
          <div key={d.id} className="wg-add-row" data-ui="더할 위젯" data-ui-item={d.title}>
            <span className="wg-add-text"><b>{d.title}</b><span>{`${d.desc} · ${shapeFor(d, cols).size.w} × ${shapeFor(d, cols).size.h}`}</span></span>
            <Button sm data-ui="위젯 더하기 버튼" onClick={() => { onAdd(d); if (hidden.length <= 1) setOpen(false) }}>{t('추가', 'Add')}</Button>
          </div>
        ))}
      </div>}
    </span>
  )
}

/**
 * 칸보다 긴 내용 (12/6 사용자 결정 「더 보기로 통일」): 모든 격자 위젯은 칸에 들어가는 항목만 보이고, 못 보인 것이 있으면 머리줄에 「n개 더 보기 ▾」를 둔다.
 * 누르면 펼쳐 위젯 안에서 내리고(머리줄은 고정, 끝에서 페이지로 넘기지 않음) 「접기 ▴」로 돌아간다. 펼칠 상자에는 fitClass(open)를 단다.
 * more가 0인데 잘린 것이 있으면(항목이 아닌 칸이 넘침) 수 없이 「더 보기 ▾」
 */
export function MoreToggle({ more, open, cut = more > 0, onToggle, ui = '더 보기', noun }: { more: number; open: boolean; cut?: boolean; onToggle(): void; ui?: string; noun?: string }) {
  if (!open && !cut) return null
  const label = open ? t('접기 ▴', 'Collapse ▴') : more > 0 ? t(`${noun ? `${noun} ` : ''}${more}개 더 보기 ▾`, `Show ${more} more ▾`) : t('더 보기 ▾', 'Show more ▾')
  return <TextButton sm muted className="wg-more" aria-expanded={open} data-ui={ui} onClick={onToggle}>{label}</TextButton>
}

/**
 * 자료를 잘라 그리는 위젯의 보일 수 (12/7, 프로젝트 첫 화면 주제 · 노트): 접혀 있으면 칸에 들어가는 만큼(room, 고른 양 limit이 있으면 그 이하), 펴면 모두.
 * 펴 있어도 모두 들어가면(목록이 줄었음) collapse: 숨긴 것이 없는데 「접기」만 남지 않게 접는다 (useClip과 같은 규칙)
 */
export function foldCount(total: number, room: number, expanded: boolean, limit?: number): { cap: number; more: number; collapse: boolean } {
  const fold = Math.max(1, limit === undefined ? room : Math.min(limit, room))
  return expanded ? { cap: total, more: 0, collapse: total <= fold } : { cap: fold, more: Math.max(0, total - fold), collapse: false }
}

/** 펼칠 상자의 class: 접혀 있으면 자르고, 펴면 위젯 안에서 내린다 */
export const fitClass = (open: boolean) => `wg-fit${open ? ' open' : ''}`

/** useClip의 답: 잴 상자(ref, class는 cls), 숨긴 항목 수(more), 칸이 넘치는가(cut), 펼쳤는가(open)와 펴고 접기(toggle) */
export interface Clip { ref(el: HTMLDivElement | null): void; more: number; cut: boolean; open: boolean; toggle(): void; cls: string }

/**
 * 그린 뒤 재서 자르기 (12/6): 상자(ref) 아래 끝을 넘는 항목(items 선택자)을 숨기고(data-cut, 자리는 그대로) 그 수를 센다. extra는 숨기되 세지 않는다(만들기 줄 등).
 * 줄 목록 · 카드 · 표처럼 모양이 제각각인 위젯(앱 홈 프로젝트 · 달력 · 메모)에 쓴다. 자료를 잘라 그리는 위젯은 각자 수를 센다(useFit · NowPanel · useCardFit)
 * 펼친 상태도 여기서 맡는다: reset(보기 · 필터 · 주)이 바뀌거나 펼쳐도 넘치지 않으면 접고, 접을 때는 안의 스크롤을 맨 위로 돌린다.
 * 상자가 늦게 그려지거나(자료가 온 뒤) 새로 그려져도(보기 바꿈 · 위젯을 뺐다 더함) 다시 재도록 ref는 함수다
 */
export function useClip(items: string, extra?: string, reset?: string): Clip {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const [open, setOpen] = useState(false)
  const [state, setState] = useState({ more: 0, cut: false })
  const [seen, setSeen] = useState(reset)
  if (seen !== reset) { setSeen(reset); setOpen(false) }
  useLayoutEffect(() => {
    if (!el) return
    // 접은 상자는 맨 위부터 보인다 (펼쳐 내린 자리에 남으면 위쪽 항목이 가려진 채 단추도 사라진다)
    if (!open) el.scrollTop = 0
    const measure = () => {
      const bottom = el.getBoundingClientRect().bottom + 0.5
      // 펼쳤을 때는 숨기지 않고 넘는 수만 센다 (펼친 상자는 내려 있을 수 있어 내린 만큼 더해 잰다)
      const lift = open ? el.scrollTop : 0
      const mark = (sel: string) => {
        // 모두 잰 뒤에 표시한다: 하나 재고 하나 바꾸면 항목마다 화면 배치를 다시 셈한다 (12/26)
        const all = [...el.querySelectorAll<HTMLElement>(sel)].map((k) => ({ k, over: k.getClientRects().length > 0 && k.getBoundingClientRect().bottom + lift > bottom }))
        for (const { k, over } of all) k.toggleAttribute('data-cut', !open && over)
        return all.filter((x) => x.over).length
      }
      const more = mark(items)
      if (extra) mark(extra)
      const over = el.scrollHeight > el.clientHeight + 1
      // 펼쳐도 넘치지 않으면(목록이 줄었음) 접는다: 숨긴 것이 없는데 「접기」만 남지 않게
      if (open && !over && more === 0) { setOpen(false); return }
      // 숨긴 항목이 하나라도 있으면 단추를 띄운다 (반 픽셀 넘침도 숨기므로 넘침 판정과 따로 센다)
      const cut = !open && (more > 0 || over)
      setState((s) => s.more === more && s.cut === cut ? s : { more, cut })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    // 상자 크기, 안의 내용 크기(그림이 늦게 읽힘), 항목이 더해지고 빠지는 것을 본다
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    for (const k of el.children) ro.observe(k)
    const mo = new MutationObserver(() => { for (const k of el.children) ro.observe(k); measure() })
    mo.observe(el, { childList: true, subtree: true })
    return () => { ro.disconnect(); mo.disconnect() }
  }, [el, open, items, extra])
  return { ref: setEl, ...state, open, toggle: () => setOpen((v) => !v), cls: fitClass(open) }
}
