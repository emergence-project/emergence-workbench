import { useRef, type CSSProperties, type ReactNode } from 'react'
import { josa, t } from '../i18n'
import { cx } from './cx'

/**
 * 목록 표 (목록 페이지 부품, 12/5; 논문 표에서 옮김): 지식 · 논문 · 그림 목록이 같이 쓴다 (styles/parts/list-table.css).
 * - 모든 칸은 한 줄, 넘치면 … · 머리줄은 위에 붙어 있다.
 * - 머리를 누르면 그 열로 정렬한다(다음 정렬은 화면이 정한다: 보통 한 번 더 누르면 거꾸로).
 * - onWidths가 있으면 머리 경계를 끌어 열 폭을 바꾼다. 끄는 동안은 CSS 값만 바꾸고, 놓을 때 한 번 알린다.
 * - 줄 하나의 가리킴 · 고름(picked) · 초점 모양은 하나다. 누르면 onRow, 두 번 누르거나 Enter면 onOpen(없으면 onRow).
 */
export interface ListColumn<R> {
  id: string
  label: string
  /** 기본 폭 (CSS 길이, 보통 tokens.css의 --*-col-*) */
  width: string
  /** 남는 폭을 채우는 열 (표에 하나). 끌어 정한 폭이 있으면 그 폭에 멈춘다 */
  grow?: boolean
  /** 수: 오른쪽 맞춤 */
  num?: boolean
  /** 칸의 글 (넘치면 툴팁으로도 보인다) */
  value(r: R): string
  /** 글 대신 그릴 것 */
  cell?(r: R): ReactNode
  /** 칸 툴팁 (없으면 value) */
  tip?(r: R): string | undefined
  cellClass?(r: R): string
  headClass?: string
  /** 머리에 보일 이름 (없으면 label) */
  head?: string
  /** 머리 단추의 툴팁 (없으면 「○로 정렬」) */
  sortTip?: string
  /** 정렬 방향 표시를 숨긴다 (논문 분류 열: 이름에 「○ 먼저」를 적는다) */
  noMark?: boolean
}

export type ColumnWidths = Partial<Record<string, number>>
/** 정렬: 열과 방향 (1 오름 · -1 내림) */
export type TableSort = { col: string; dir: 1 | -1 }

/** 기본 폭이 var(--이름)이면 표에서 그 값을 읽는다 */
const pixels = (el: HTMLElement, width: string) => {
  const name = /^var\((--[\w-]+)\)$/.exec(width)?.[1]
  return parseFloat(name ? getComputedStyle(el).getPropertyValue(name) : width) || 48
}

export function ListTable<R>({ rows, cols, rowKey, label, sort, onSort, widths = {}, onWidths, picked, onRow, onOpen, rowTip, rowUi, rowItem, headUi = '표 머리', stack, add, busy, className }: {
  rows: R[]; cols: ListColumn<R>[]; rowKey(r: R): string
  /** 표 이름 (aria-label) */
  label: string
  sort?: TableSort
  onSort?(col: string): void
  /** 사용자가 끌어 정한 열 폭 (px) */
  widths?: ColumnWidths
  onWidths?(w: ColumnWidths): void
  picked?: string | null
  onRow(r: R): void
  onOpen?(r: R): void
  rowTip?(r: R): string | undefined
  /** 줄의 data-ui · data-ui-item */
  rowUi: string; rowItem(r: R): string
  headUi?: string
  /** 있으면 열 대신 줄마다 이것 하나를 그린다: 폰에서 표를 옆으로 밀지 않게 (머리와 정렬은 없다). 안은 StackRow */
  stack?(r: R): ReactNode
  /** 머리 바로 아래 점선 더하기 줄 (AddRow) */
  add?: ReactNode
  busy?: boolean
  className?: string
}) {
  const table = useRef<HTMLDivElement>(null)
  const colWidth = (c: ListColumn<R>) => {
    const w = `var(--lt-w-${c.id}, ${widths[c.id] == null ? c.width : `${widths[c.id]}px`})`
    return c.grow ? `max(${c.width}, ${w})` : w
  }
  const cellStyle = (c: ListColumn<R>): CSSProperties => c.grow
    ? { flex: `var(--lt-grow, ${widths[c.id] == null ? 1 : 0}) 0 ${colWidth(c)}` }
    : { width: colWidth(c) }
  const startResize = (c: ListColumn<R>, e: React.PointerEvent) => {
    if (!onWidths) return
    e.preventDefault(); e.stopPropagation()
    const el = table.current!
    const x0 = e.clientX, w0 = e.currentTarget.parentElement!.getBoundingClientRect().width
    const min = c.grow ? pixels(el, c.width) : 48
    let w = w0
    const move = (ev: PointerEvent) => {
      w = Math.max(min, Math.min(1000, w0 + ev.clientX - x0))
      el.style.setProperty(`--lt-w-${c.id}`, `${w}px`)
      if (c.grow) el.style.setProperty('--lt-grow', '0')
    }
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      el.style.removeProperty(`--lt-w-${c.id}`)
      el.style.removeProperty('--lt-grow')
      onWidths({ ...widths, [c.id]: Math.round(w) })
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }
  const total = `calc(${cols.map(colWidth).join(' + ')})`
  return (
    <div className={cx('lt-table', className)} ref={table} role="table" aria-label={label} aria-busy={busy} style={stack ? undefined : { minWidth: total }}>
      {!stack && <div className="lt-tr lt-th" role="row" data-ui={headUi}>
        {cols.map((c) => {
          const name = c.head ?? c.label
          return (
            <div key={c.id} role="columnheader" className={cx('lt-cell', c.num && 'num', c.headClass)} style={cellStyle(c)}
              aria-sort={sort?.col === c.id ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
              {onSort
                ? <button className="lt-sort" title={c.sortTip ?? t(`${c.label}${josa(c.label, '로')} 정렬 (한 번 더 누르면 거꾸로)`, `Sort by ${c.label} (click again to reverse)`)} onClick={() => onSort(c.id)}>
                  <span className="lt-label">{name}</span>{sort?.col === c.id && !c.noMark && <span className="lt-dir" aria-hidden>{sort.dir === 1 ? '↑' : '↓'}</span>}
                </button>
                : <span className="lt-sort"><span className="lt-label">{name}</span></span>}
              {onWidths && <span className="lt-resize" role="separator" aria-label={t(`${c.label} 폭`, `${c.label} width`)} onPointerDown={(e) => startResize(c, e)} onClick={(e) => e.stopPropagation()} />}
            </div>
          )
        })}
      </div>}
      {add && <div role="row" className="lt-add"><div role="cell">{add}</div></div>}
      {rows.map((r) => {
        const key = rowKey(r)
        return (
          <div key={key} role="row" className={cx('lt-tr', picked === key && 'on')} data-ui={rowUi} data-ui-item={rowItem(r)} tabIndex={0} title={rowTip?.(r)}
            onClick={() => onRow(r)} onDoubleClick={onOpen && (() => onOpen(r))}
            onKeyDown={(e) => { if (e.key === 'Enter') (onOpen ?? onRow)(r) }}>
            {stack ? <div role="cell" className="lt-cell lt-stack">{stack(r)}</div> : cols.map((c) => {
              const full = c.value(r)
              return <div key={c.id} role="cell" className={cx('lt-cell', c.num && 'num', c.cellClass?.(r))} style={cellStyle(c)} title={(c.tip ? c.tip(r) : full) || undefined}>{c.cell ? c.cell(r) : full}</div>
            })}
          </div>
        )
      })}
    </div>
  )
}

/** 열 대신 그리는 줄의 안 (ListTable의 stack): 첫 줄은 제목과 오른쪽의 작은 값, 그 아래 태그 줄과 옅은 한 줄. 빈 줄은 그리지 않는다 */
export function StackRow({ title, end, tags, sub }: { title: string; end?: ReactNode; tags?: ReactNode; sub?: ReactNode }) {
  return <>
    <div className="lt-stack-top"><span className="lt-stack-title">{title}</span>{end && <span className="lt-stack-sub">{end}</span>}</div>
    {tags}
    {sub && <div className="lt-stack-sub">{sub}</div>}
  </>
}
