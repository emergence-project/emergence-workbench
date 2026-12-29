// 작업물 본문을 전부 그린다 (12/22 「작업물 탭」). 가운데 탭(OutputTab.tsx)이 쓰고, 대화에서 크게 볼 때(ChatItemBody.tsx)도 이 부품을 쓴다.
// 그림 · PDF · 표 · 글 · 웹 쪽. 앱이 그리지 못하는 형식은 그렇다고 적고 「다른 앱으로 열기」를 둔다
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { useQuery } from '@tanstack/react-query'
import { APP_OPENABLE } from '@rw/core'
import { outputsApi, type OutputRow } from './api'
import { openElsewhereLabel, useOutputActions } from './outputActions'
import { bytes } from './outputsView'
import { arrangeRows, numberCols, parseTable, TABLE_COLS, TABLE_ROWS, type RowView } from './outputTable'
import type { Backdrop, OutputLook } from './outputLook'
import { useTextFind, useTextOutline } from './outputText'
import { PdfView } from './PdfView'
import { qk } from './queries'
import { RepoFileBody } from './RepoFileTab'
import { t } from './i18n'
import { SlidePage } from './SlideEditor'
import { WebPage } from './WebPage'
import { MarkLayer } from './MarkLayer'
import type { Anchor } from './menuPlace'
import { AttachBox, PickActions } from './PickBox'
import { paintPicked, placeOfPick, type Place } from './pickedRange'
import { RecordMenu } from './RecordMenus'
import { selectedText } from './selectedText'
import type { ViewComments } from './ViewComments'
import { circled } from './pictureMarks'
import { cellsWhere, markSpot, shownCells, textWhere, type CellRange, type Spot, type ViewComment } from './viewSpots'
import { drawTikz } from './tikzDrawing'
import { Banner } from './parts/Banner'
import { Button } from './parts/Button'
import { Empty, EmptyBox } from './parts/Empty'
import type { MoreItem } from './parts/MoreMenu'

export type OutputView = 'image' | 'tikz' | 'pdf' | 'table' | 'markdown' | 'text' | 'html' | 'none'
const VIEW: Record<string, OutputView> = {
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', svg: 'image',
  tikz: 'tikz', pdf: 'pdf', csv: 'table', tsv: 'table', md: 'markdown', html: 'html', htm: 'html',
  txt: 'text', tex: 'text', json: 'text', jsonl: 'text', bib: 'text', py: 'text', js: 'text', ts: 'text', log: 'text',
}
/** 형식(확장자)마다 그리는 법 */
export const viewOf = (ext: string): OutputView => VIEW[ext] ?? 'none'

/** 앱에서 읽는 크기의 끝: 표 · 글 · 웹 쪽은 전부 읽어야 그린다 */
export const READ_MAX = 20 * 1024 * 1024
/** 글은 앞 1MB만 그린다 (저장소 파일 보기와 같다) */
const TEXT_MAX = 1024 * 1024
const NO_BOXES: never[] = []
/** 판마다 다른 표: 같은 분에 새 판이 와도 다시 받는다 */
export const stampOf = (o: OutputRow) => `${o.updated}.${o.versions.at(-1)?.n ?? 0}`

/** 고르거나 키울 것이 있는지: 그리지 못하는 형식 · 너무 큰 파일 · 없는 파일의 막대에는 ⋯만 있다 */
export function canLook(o: OutputRow): boolean {
  const view = viewOf(o.ext)
  return !o.missing && view !== 'none' && (view === 'image' || view === 'pdf' || o.size <= READ_MAX)
}

/** 댓글을 달 곳 고르기 (명세 122). on = 댓글이 켜짐, now = 지금 댓글 칸이 가리키는 곳, kept = 모아 둔 것 */
export interface BodyPick { on: boolean; now?: Spot; kept: readonly ViewComment[]; place(spot: Spot, at: Anchor): void }
const NO_PICK: BodyPick = { on: false, kept: [], place: () => undefined }

/** 작업물 하나의 지금 판. 감싸는 곳은 세로 flex 칸이어야 한다 (본문이 남은 높이를 채운다). zoom 1 = 폭에 맞춤 */
export function OutputBody({ rid, o, v, zoom = 1, pick = NO_PICK, look, ask, more }: { rid: string; o: OutputRow; /** 앞 판 (없으면 지금 판) */ v?: number; zoom?: number; pick?: BodyPick; /** 형식별 보기: 정렬 · 찾기 · 배경 등 */ look?: OutputLook; /** PDF의 도구 줄에 넣을 댓글과 ⋯ */ ask?: ViewComments; more?: MoreItem[] }) {
  const view = viewOf(o.ext)
  const file = outputsApi(rid).fileUrl(o.id, v, stampOf(o)), size = o.versions.find((x) => x.n === v)?.size ?? o.size
  if (o.missing && !v) return <Empty center>{t('파일이 작업물 폴더에 없습니다. 지웠거나 이름을 바꿨을 수 있습니다', 'The file is not in the output folder. It may have been deleted or renamed')}</Empty>
  if (view === 'none') return <NoPreview rid={rid} o={o} why={t('이 형식은 앱에서 미리 보지 못합니다.', 'The app cannot preview this format.')} />
  if (view === 'image') return <Picture src={file} name={o.name} wide={o.ext === 'svg'} zoom={zoom} pick={pick} backdrop={look?.backdrop} />
  if (view === 'pdf') return <OutputPdf rid={rid} o={o} url={file} ask={ask} more={more} />
  if (size > READ_MAX) return <NoPreview rid={rid} o={o} why={t(`파일이 커서(${bytes(size)}) 앱에서 미리 보지 않습니다.`, `The file is too large (${bytes(size)}) to preview in the app.`)} />
  if (view === 'html') {
    const url = outputsApi(rid).frameUrl(o.id, stampOf(o), v)
    return o.slides || o.page === 'slides' ? <SlidePage key={`${look?.round} ${url}`} rid={rid} o={o} v={v} stamp={stampOf(o)} url={url} zoom={zoom} /> : <WebPage key={look?.round} src={url} title={o.name} zoom={zoom} />
  }
  if (view === 'tikz') return <TikzBody rid={rid} o={o} v={v} zoom={zoom} pick={pick} />
  return <TextBody rid={rid} o={o} v={v} view={view} zoom={zoom} pick={pick} look={look} />
}

/** PDF 작업물: 글을 고르면 다른 작업물의 글처럼 「대화에 첨부」 */
function OutputPdf({ rid, o, url, ask, more }: { rid: string; o: OutputRow; url: string; ask?: ViewComments; more?: MoreItem[] }) {
  const [open, setOpen] = useState<{ text: string; page: number; place: Place } | null>(null)
  return <>
    <PdfView url={url} highlight={NO_BOXES} onPick={() => undefined} remember={`output:${rid}/${o.id}`} ask={ask} more={more}
      selectionMenu={(sel, clear) => <PickActions onAttach={(button) => { const r = button.getBoundingClientRect(); setOpen({ text: sel.text, page: sel.page, place: placeOfPick({ x: r.left, y: r.top }) }); clear() }} />} />
    {open && <AttachBox rid={rid} place={open.place} quote={open.text} source={`${o.folder}${o.name} p. ${open.page}`} onClose={() => setOpen(null)} />}
  </>
}

function NoPreview({ rid, o, why }: { rid: string; o: OutputRow; why: string }) {
  const a = useOutputActions(rid)
  return <EmptyBox center className="ob-none" data-ui="작업물 미리보기 없음">
    <p>{why}</p>
    {APP_OPENABLE.test(o.name) ? <Button data-ui="작업물 열기" onClick={() => void a.open(o)}>{openElsewhereLabel()}</Button>
      : <Button data-ui="작업물 폴더에서 보기" onClick={() => void a.reveal(o)}>{t('폴더에서 보기', 'Show in folder')}</Button>}
  </EmptyBox>
}

/** tikz: TeX로 그린 그림. 그리지 못하면 까닭을 알리고 원본 글을 보인다 */
function TikzBody({ rid, o, v, zoom, pick }: { rid: string; o: OutputRow; v?: number; zoom: number; pick: BodyPick }) {
  const q = useQuery({ queryKey: qk.outputDrawing(rid, o.id, v ? `v${v}` : stampOf(o)), queryFn: async () => drawTikz(await outputsApi(rid).drawing(o.id, v ? { v } : {})), retry: false, staleTime: Infinity })
  if (q.data) return <Picture src={q.data.src} name={o.name} wide={false} size={q.data.width} zoom={zoom} pick={pick} />
  if (!q.error) return <Empty center>{t('그리는 중…', 'Drawing…')}</Empty>
  return <><Banner danger data-ui="작업물 그리기 실패"><span>{q.error.message}</span><Button sm onClick={() => void q.refetch()}>{t('다시 그리기', 'Draw again')}</Button></Banner><TextBody rid={rid} o={o} v={v} view="text" zoom={zoom} pick={pick} /></>
}

/** 그림: 확대는 폭으로 한다. 폭에 맞춘 크기(작은 그림은 원래 크기)의 몇 배 */
function Picture({ src, name, wide, size, zoom, pick, backdrop = 'paper' }: { src: string; name: string; wide: boolean; /** 원래 폭(px)을 따로 알 때 */ size?: number; zoom: number; pick: BodyPick; backdrop?: Backdrop }) {
  const [loaded, setLoaded] = useState(0), natural = size ?? loaded
  const width = wide ? `${zoom * 100}%` : natural ? `min(${zoom * 100}%, ${zoom * natural}px)` : undefined
  const marks = [...pick.kept.flatMap((c) => (c.spot?.mark ? [{ ...c.spot.mark, n: c.n }] : [])), ...(pick.now?.mark ? [{ ...pick.now.mark, n: Math.max(0, ...pick.kept.map((c) => c.n)) + 1 }] : [])]
  return <div className={`ob-scroll ob-image${backdrop === 'paper' ? '' : ` on-${backdrop}`}`}>
    <div className="ob-media" style={{ width }}>
      <img src={src} alt={name} draggable={false} onLoad={(e) => setLoaded(e.currentTarget.naturalWidth)} />
      <MarkLayer marks={marks} on={pick.on} onAdd={(m, size, at, crop) => pick.place(markSpot(m, size, crop), at)} />
    </div>
  </div>
}

/** 표 · 글: 지금 판의 글을 읽어 그린다 */
function TextBody({ rid, o, v, view, zoom, pick, look }: { rid: string; o: OutputRow; v?: number; view: 'table' | 'markdown' | 'text'; zoom: number; pick: BodyPick; look?: OutputLook }) {
  const q = useQuery({ queryKey: qk.outputText(rid, o.id, v ? `v${v}` : stampOf(o)), queryFn: () => outputsApi(rid).text(o.id, v) })
  if (q.error) return <Empty center>{q.error.message}</Empty>
  if (q.data === undefined) return <Empty center>{t('불러오는 중…', 'Loading…')}</Empty>
  if (view === 'table') return <TableSheet text={q.data} ext={o.ext} zoom={zoom} pick={pick} view={look && { sort: look.sort, q: look.find?.q }} onFound={look?.onFound} />
  const path = `${o.folder}${o.name}`
  return <TextPick rid={rid} path={path} source={q.data} zoom={zoom} pick={pick} look={look} kind={o.ext === 'md' || o.ext === 'tex' ? o.ext : null}><RepoFileBody rid={rid} data={{ asked: path, path, status: 'here', kind: view, text: q.data.slice(0, TEXT_MAX), ...(q.data.length > TEXT_MAX && { truncated: true }) }} /></TextPick>
}

/** 칸 안에서 지금 고른 글 (없으면 null) */
function pickedText(box: Element | null, source: string): { text: string; spot: Spot; at: Anchor; range: Range } | null {
  const s = window.getSelection()
  if (!box || !s?.rangeCount || s.isCollapsed) return null
  const range = s.getRangeAt(0)
  if (!box.contains(range.commonAncestorContainer)) return null
  const text = selectedText(s)
  if (!text) return null
  const { left, right, top, bottom } = range.getBoundingClientRect()
  return { text, spot: { where: textWhere(source, text) }, at: { left, right, top, bottom }, range: range.cloneRange() }
}

/** 댓글을 켜지 않고 고른 글: 「대화에 첨부」 하나가 뜬다 (12/26 사용자 결정). where = 에이전트가 받는 자리 */
function TextAttach({ box, rid, where, on }: { box: RefObject<HTMLElement | null>; rid: string; where: string; on: boolean }) {
  const [got, setGot] = useState<{ text: string; at: Anchor } | null>(null)
  const [open, setOpen] = useState<{ text: string; place: Place } | null>(null)
  useEffect(() => {
    if (!on) return setGot(null)
    let timer = 0
    const read = () => {
      const p = pickedText(box.current, '')
      setGot(p && { text: p.text, at: p.at })
    }
    const up = (e: Event) => { if (!(e.target instanceof Element && e.target.closest('.record-menu, .popover'))) { window.clearTimeout(timer); timer = window.setTimeout(read, 0) } }
    const key = (e: KeyboardEvent) => { if (e.key === 'Shift' || e.key.startsWith('Arrow')) up(e) }
    document.addEventListener('mouseup', up)
    document.addEventListener('keyup', key)
    return () => { window.clearTimeout(timer); document.removeEventListener('mouseup', up); document.removeEventListener('keyup', key) }
  }, [on, box])
  return <>
    {got && <RecordMenu anchor={{ x: got.at.left, y: got.at.bottom }} owner={box.current} onClose={() => setGot(null)}>
      <PickActions onAttach={() => { setOpen({ text: got.text, place: placeOfPick({ x: got.at.left, y: got.at.bottom }) }); setGot(null); window.getSelection()?.removeAllRanges() }} />
    </RecordMenu>}
    {open && <AttachBox rid={rid} place={open.place} quote={open.text} source={where} onClose={() => setOpen(null)} />}
  </>
}

/** 글: 켜 둔 동안 고른 글에 댓글을 단다. 손가락으로 고르면 고르기를 멈춘 뒤에 연다 (양 끝을 옮길 틈) */
function TextPick({ rid, path, source, zoom, pick, look, kind, children }: { rid: string; path: string; source: string; zoom: number; pick: BodyPick; look?: OutputLook; /** 목차를 읽는 법 */ kind: 'md' | 'tex' | null; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const { on, place } = pick
  useTextFind(box, source, look?.find, look?.onFound)
  useTextOutline(box, source, kind, look?.toc)
  const placeRef = useRef(place)
  placeRef.current = place
  useEffect(() => {
    if (!on) return
    let wait = 0
    const read = () => { const got = pickedText(box.current, source); if (got) { paintPicked(got.range); placeRef.current(got.spot, got.at) } }
    const up = (e: globalThis.PointerEvent) => { if (e.pointerType !== 'touch') window.setTimeout(read, 0) }
    const change = () => { window.clearTimeout(wait); if (matchMedia('(pointer: coarse)').matches) wait = window.setTimeout(read, 900) }
    read() // 먼저 고르고 댓글을 켠 때
    document.addEventListener('pointerup', up)
    document.addEventListener('selectionchange', change)
    return () => { window.clearTimeout(wait); document.removeEventListener('pointerup', up); document.removeEventListener('selectionchange', change) }
  }, [on, source])
  const shown = !!pick.now
  useEffect(() => {
    if (!shown) return
    const got = pickedText(box.current, source)
    if (got) paintPicked(got.range)
    return () => paintPicked(null)
  }, [shown]) // eslint-disable-line react-hooks/exhaustive-deps -- 댓글 칸이 열리고 닫힐 때만 칠하고 지운다
  return <div className="ob-scroll" ref={box} data-ui="작업물 글"><div style={{ zoom }}>{children}</div><TextAttach box={box} rid={rid} where={path} on={!on && !shown} /></div>
}

/** 표: 머리 행과 첫 열은 붙어 있고, 아래 얇은 줄에 줄 · 열 수를 적는다. 끝(TABLE_ROWS · TABLE_COLS)을 넘은 것은 뺀 수도 */
export function TableSheet({ text, ext, zoom = 1, pick = NO_PICK, view, onFound, edit }: { text: string; ext: string; zoom?: number; pick?: BodyPick; /** 정렬한 열과 찾는 글 */ view?: RowView; onFound?(n: number): void; /** 편집: 누른 칸을 고친다 */ edit?(r: number, c: number, value: string): void }) {
  const sort = view?.sort, c = sort?.c, desc = sort?.desc ?? false, q = view?.q?.trim() ?? ''
  // 정렬하거나 찾을 때는 모든 줄을 읽고 나서 앞부분을 그린다: 그린 줄만 정렬하면 틀린 차례가 된다
  const { rows, total, cols, num, order, found } = useMemo(() => {
    const arranged = c !== undefined || !!q
    const p = parseTable(text, ext, arranged ? Infinity : TABLE_ROWS), num = numberCols(p.rows, Math.min(p.cols, TABLE_COLS))
    if (!arranged) return { ...p, num, order: undefined, found: p.total - 1 }
    const all = arrangeRows(p.rows, { sort: c === undefined ? undefined : { c, desc }, q }), order = all.slice(0, TABLE_ROWS)
    return { ...p, rows: order.map((r) => p.rows[r]!), num, order, found: all.length - 1 }
  }, [text, ext, c, desc, q])
  useEffect(() => { onFound?.(found) }, [found]) // eslint-disable-line react-hooks/exhaustive-deps -- onFound는 그릴 때마다 새것
  const table = useRef<HTMLTableElement>(null)
  const [cell, setCell] = useState<Cell | null>(null)
  const [drag, setDrag] = useState<{ from: Cell; to: Cell } | null>(null)
  // 칸이 12만 개까지라, 고르는 동안 표는 다시 그리지 않고 위에 상자만 얹는다
  const drawn = useMemo(() => {
    const [head, ...body] = rows
    const cls = (c: number) => (num[c] ? 'num' : undefined)
    return head && <table ref={table}>
      <thead><tr>{num.map((_, c) => <th key={c} scope="col" className={cls(c)} aria-sort={sort?.c === c ? (desc ? 'descending' : 'ascending') : undefined}>{head[c] ?? ''}{sort?.c === c && <span className="ob-sort" aria-hidden>{desc ? '↓' : '↑'}</span>}</th>)}</tr></thead>
      <tbody>{body.map((r, i) => <tr key={i}>{num.map((_, c) => c === 0 ? <th key={c} scope="row" className={cls(c)}>{r[c] ?? ''}</th> : <td key={c} className={cls(c)}>{r[c] ?? ''}</td>)}</tr>)}</tbody>
    </table>
  }, [rows, num, sort?.c, desc])
  if (!drawn) return <Empty center>{t('빈 표입니다', 'The table is empty')}</Empty>
  const moreRows = found + 1 - rows.length, moreCols = cols - num.length, shown = rows.length - 1
  const range = drag && rangeOf(drag.from, drag.to)
  const down = (e: PointerEvent<HTMLDivElement>) => {
    const cell = e.button === 0 ? cellAt(e.clientX, e.clientY, table.current) : null
    if (cell) { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setDrag({ from: cell, to: cell }) }
  }
  const move = (e: PointerEvent<HTMLDivElement>) => { const cell = drag && cellAt(e.clientX, e.clientY, table.current); if (cell && drag && (cell.r !== drag.to.r || cell.c !== drag.to.c)) setDrag({ ...drag, to: cell }) }
  const up = () => {
    if (!drag || !range) return
    setDrag(null)
    const a = table.current?.rows[drag.to.r]?.cells[drag.to.c]?.getBoundingClientRect()
    if (a) pick.place({ where: cellsWhere(rows, range, order), cells: order && range.r0 > 0 ? { ...range, at: order.slice(range.r0, range.r1 + 1) } : range }, a)
  }
  const now = range ? [range] : pick.now?.cells ? shownCells(pick.now.cells, order) : []
  const drawnAs = `${c}${desc}${q}`
  const press = (e: MouseEvent) => { const at = cellAt(e.clientX, e.clientY, table.current); if (at) setCell(at) }
  const leave = (value: string | null, step?: Cell) => {
    if (cell && edit && value !== null) edit(cell.r, cell.c, value)
    const next = cell && step && { r: cell.r + step.r, c: cell.c + step.c }
    const open = next && table.current?.rows[next.r]?.cells[next.c] ? next : null
    setCell(open)
    // 닫히면 표가 초점을 받는다: 이어서 ⌘Z · ⌘S가 듣게
    if (!open) table.current?.closest<HTMLElement>('.ob-table')?.focus({ preventScroll: true })
  }
  return <>
    <div className={`ob-table${pick.on ? ' picking' : ''}${edit ? ' editing' : ''}`} data-ui="작업물 표" tabIndex={0} role="region" aria-label={t('표', 'Table')}
      {...(pick.on && { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: () => setDrag(null) })}>
      <div className="ob-table-in" style={{ zoom }} onClick={edit && press}>
        {drawn}
        {edit && cell && <CellInput key={`${cell.r},${cell.c},${rows[cell.r]?.[cell.c] ?? ''}` /* 되돌리기로 값이 바뀌면 새로 연다 */} table={table} at={cell} value={rows[cell.r]?.[cell.c] ?? ''} onLeave={leave} />}
        {pick.kept.map((k) => k.spot?.cells && shownCells(k.spot.cells, order).map((r, i) => <CellBox key={`${k.n}-${i}-${drawnAs}`} table={table} range={r} n={i ? undefined : k.n} />))}
        {now.map((r, i) => <CellBox key={`${i}-${drawnAs}`} table={table} range={r} />)}
      </div>
    </div>
    <p className="ob-count" data-ui="작업물 표 수">{t(`${(total - 1).toLocaleString()}줄 · ${cols}열`, `${(total - 1).toLocaleString()} rows · ${cols} columns`)}
      {q && ` · ${t(`찾은 줄 ${found.toLocaleString()}`, `${found.toLocaleString()} found`)}`}
      {sort && num[sort.c] !== undefined && ` · ${t('정렬해서 보는 중, 파일은 그대로', 'Sorted for viewing, the file is unchanged')}`}
      {moreRows > 0 && ` · ${t(`앞 ${shown.toLocaleString()}줄만 보이고 ${moreRows.toLocaleString()}줄은 뺐습니다`, `showing the first ${shown.toLocaleString()} rows, ${moreRows.toLocaleString()} left out`)}`}
      {moreCols > 0 && ` · ${t(`앞 ${num.length}열만 보이고 ${moreCols}열은 뺐습니다`, `showing the first ${num.length} columns, ${moreCols} left out`)}`}</p>
  </>
}

type Cell = { r: number; c: number }
const rangeOf = (a: Cell, b: Cell): CellRange => ({ r0: Math.min(a.r, b.r), r1: Math.max(a.r, b.r), c0: Math.min(a.c, b.c), c1: Math.max(a.c, b.c) })
/** 화면의 그 자리에 있는 칸 (줄 0 = 머리 행) */
function cellAt(x: number, y: number, table: HTMLTableElement | null): Cell | null {
  const cell = document.elementFromPoint(x, y)?.closest('td, th'), row = cell?.parentElement
  return table?.contains(cell ?? null) && cell instanceof HTMLTableCellElement && row instanceof HTMLTableRowElement ? { r: row.rowIndex, c: cell.cellIndex } : null
}

/** 고치는 칸 위에 얹는 입력란. Enter는 아래 칸, Tab은 옆 칸으로 옮기며 적고, Esc는 버린다 */
function CellInput({ table, at, value, onLeave }: { table: RefObject<HTMLTableElement | null>; at: Cell; value: string; onLeave(value: string | null, step?: Cell): void }) {
  const [v, setV] = useState(value)
  const box = useCellBox(table, { r0: at.r, r1: at.r, c0: at.c, c1: at.c }, true)
  const left = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const go = (next: string | null, step?: Cell) => { if (left.current) return; left.current = true; onLeave(next, step) }
  const ready = !!box
  useEffect(() => { if (ready) { input.current?.focus({ preventScroll: true }); input.current?.select(); table.current?.rows[at.r]?.cells[at.c]?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } }, [ready, table, at.r, at.c])
  return box && <input ref={input} className="ob-cell-input" data-ui="작업물 표 칸 고치기" style={box} value={v} data-clean={v === value || undefined} aria-label={t(`${at.r}번째 줄 ${at.c + 1}번째 열`, `Row ${at.r}, column ${at.c + 1}`)}
    onClick={(e) => e.stopPropagation()} onChange={(e) => setV(e.target.value)} onBlur={() => go(v)}
    onKeyDown={(e) => {
      if (e.nativeEvent.isComposing) return
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); go(null) }
      else if (e.key === 'Enter') { e.preventDefault(); go(v, { r: e.shiftKey ? -1 : 1, c: 0 }) }
      else if (e.key === 'Tab') { e.preventDefault(); go(v, { r: 0, c: e.shiftKey ? -1 : 1 }) }
    }} />
}

/** 고른 칸들을 두른 상자. 머리 행부터 고르면 열 전체. 붙어 있는 첫 열 · 머리 행은 구르면 자리가 바뀌므로 0으로 센다 */
function CellBox({ table, range, n }: { table: RefObject<HTMLTableElement | null>; range: CellRange; n?: number }) {
  const box = useCellBox(table, range)
  return box && <span className="pc-mark area ob-cells" style={box}>{n !== undefined && <b className="pc-mark-n">{circled(n)}</b>}</span>
}

/** one: 그 칸 하나만 (머리 행이어도 열 전체로 보지 않고, 붙어 있는 칸은 지금 보이는 자리로) */
function useCellBox(table: RefObject<HTMLTableElement | null>, range: CellRange, one = false) {
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  const { r0, r1, c0, c1 } = range
  useLayoutEffect(() => {
    const rows = table.current?.rows, first = rows?.[r0], last = rows?.[r0 === 0 && !one ? rows.length - 1 : r1]
    const a = first?.cells[c0], b = last?.cells[c1]
    if (!first || !last || !a || !b) { setBox(null); return }
    if (one) { setBox({ left: a.offsetLeft, top: a.offsetTop, width: a.offsetWidth, height: a.offsetHeight }); return }
    const left = c0 ? a.offsetLeft : 0, top = r0 ? first.offsetTop : 0
    setBox({ left, top, width: (c1 ? b.offsetLeft : 0) + b.offsetWidth - left, height: last.offsetTop + last.offsetHeight - top })
  }, [table, r0, r1, c0, c1, one])
  return box
}
