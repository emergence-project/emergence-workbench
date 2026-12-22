// 보는 것(그림 · 표 · 글)에 단 댓글의 자료 (명세 122): 고른 곳의 위치 글, 에이전트에게 보내는 말, 이 브라우저에 남겨 둔 것.
// 위치 글은 에이전트가 읽으므로 영어다. 그리고 고르는 화면은 OutputBody.tsx · MarkLayer.tsx, 댓글 칸은 ViewComments.tsx
import type { Attach } from './api'
import { circled, markText, type PicMark, type PicSize } from './pictureMarks'
import { obj, store } from './store'

/** 표에서 고른 칸들 (양 끝 포함). 줄 0 = 머리 행 */
export interface CellRange { r0: number; r1: number; c0: number; c1: number }
/** 고른 곳 하나: 에이전트에게 갈 위치 글과, 화면에 다시 그릴 자리 */
export interface Spot { where: string; mark?: Omit<PicMark, 'n'>; cells?: CellRange; pdf?: PdfPlace }
/** PDF의 자리: 쪽과 사각형 [x, y, w, h] (PDF 포인트, 쪽 왼쪽 위 원점). 크기가 0이면 점. text = 고른 글의 줄들 */
export interface PdfPlace { page: number; rects: number[][]; text?: true }
/** 댓글 하나. spot이 없으면 전체에 대한 말 */
export interface ViewComment { n: number; note: string; spot?: Spot }
/** 댓글을 단 파일: 저장소 기준 경로 · 이름 · 보고 있던 판 */
export interface CommentFile { ref: string; name: string; v?: number; /** 라이브러리 논문: ref는 서지 키 */ paper?: true; /** 고칠 수 없고 읽기만 하는 것 (논문 · 자료): 고칠 말이 아니라 물을 말을 받는다 */ read?: true }

/** 한 번에 보내는 댓글 수 (한 메시지의 첨부 한도와 같다) */
export const COMMENTS_MAX = 20
const WHERE_MAX = 1200
const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s)
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

/** 그림의 점 · 영역 */
export const markSpot = (m: Omit<PicMark, 'n'>, size?: PicSize): Spot => ({ where: markText({ ...m, n: 0 }, size), mark: m })

/** 표에서 고른 칸의 위치 글: 줄 번호는 머리 행을 뺀 차례. 머리 행부터 고르면 열 전체 */
export function cellsWhere(rows: readonly string[][], { r0, r1, c0, c1 }: CellRange): string {
  const col = (c: number) => { const name = oneLine(rows[0]?.[c] ?? ''); return name ? `"${clip(name, 80)}"` : String(c + 1) }
  const cols = c0 === c1 ? `column ${col(c0)}` : `columns ${col(c0)} to ${col(c1)}`
  if (r0 === 0) return `table ${cols}`
  const cell = (r: number, c: number) => oneLine(rows[r]?.[c] ?? '')
  if (r0 === r1 && c0 === c1) {
    const key = c0 > 0 && oneLine(rows[0]?.[0] ?? '') && cell(r0, 0)
    return `table row ${r0}${key ? ` (${oneLine(rows[0]![0]!)} = "${clip(key, 80)}")` : ''}, ${cols}: "${clip(cell(r0, c0), WHERE_MAX)}"`
  }
  const values = rows.slice(r0, r1 + 1).map((_, i) => Array.from({ length: c1 - c0 + 1 }, (_x, k) => cell(r0 + i, c0 + k)).join(' | ')).join(' / ')
  return `table ${r0 === r1 ? `row ${r0}` : `rows ${r0}-${r1}`}, ${cols}: ${clip(values, WHERE_MAX)}`
}

/** 고른 글의 위치 글. 고른 글이 든 줄이 원본에 하나뿐이면 그 줄 번호도 */
export function textWhere(source: string, picked: string): string {
  const head = oneLine(picked.trim().split('\n')[0] ?? '').slice(0, 60)
  const at = head ? source.split('\n').flatMap((l, i) => (oneLine(l).includes(head) ? [i + 1] : [])) : []
  return `selected text${at.length === 1 ? ` near line ${at[0]}` : ''}: "${clip(oneLine(picked), WHERE_MAX)}"`
}

/** PDF에서 고른 글의 자리 */
export const pdfTextSpot = (page: number, rects: number[][], text: string): Spot => ({ where: `p. ${page}, selected text: "${clip(oneLine(text), WHERE_MAX)}"`, pdf: { page, rects, text: true } })
/** PDF 쪽에서 끈 영역이나 누른 점. m은 쪽에 대한 비율, inside는 그 안의 글 */
export function pdfAreaSpot(page: { page: number; widthPt: number; heightPt: number }, m: Omit<PicMark, 'n'>, inside: string): Spot {
  const text = oneLine(inside)
  return {
    where: `p. ${page.page}, ${markText({ ...m, n: 0 })} of the page${text && `, text inside: "${clip(text, WHERE_MAX)}"`}`,
    pdf: { page: page.page, rects: [[m.x * page.widthPt, m.y * page.heightPt, m.w * page.widthPt, m.h * page.heightPt]] },
  }
}

/** 모은 댓글을 한 번에 보내는 말. 위치마다 첨부 하나, 여럿이면 말 앞에 같은 번호를 단다 */
export function commentMessage(file: CommentFile, list: readonly ViewComment[]): { text: string; attach: Attach[] } {
  const ref = file.ref.slice(0, 400), name = file.name.slice(0, 180)
  const version = file.v === undefined ? '' : `version ${file.v}`
  // 논문 첨부는 이름만 가므로(agentPrompts.ts), 고른 곳이 있으면 고른 글로 보낸다
  const at: Pick<Attach, 'kind' | 'ref'> = file.paper ? { kind: 'selection', ref: `library paper ${ref}` } : { kind: 'file', ref }
  const placed = list.flatMap((c): Attach[] => (c.spot ? [{ ...at, label: `${name} ${circled(c.n)}`, text: `${c.spot.where}${version && ` (${version})`}` }] : []))
  return {
    text: list.length === 1 ? list[0]!.note : list.map((c) => `${circled(c.n)} ${c.note}`).join('\n'),
    attach: placed.length ? placed : [{ kind: file.paper ? 'paper' : 'file', ref, label: name, ...(version && { text: version }) }],
  }
}

export const nextN = (list: readonly ViewComment[]): number => Math.max(0, ...list.map((c) => c.n)) + 1

// ---------- 보내기 전의 댓글은 이 브라우저에만 남는다 ----------

const KEPT_KEY = 'rw-view-comments'
type Kept = Record<string, ViewComment[]>
/** 객체의 정한 칸이 모두 수일 때만 */
function numbers<K extends string>(v: unknown, keys: readonly K[]): Record<K, number> | undefined {
  const o = obj(v), out: Partial<Record<K, number>> = {}
  for (const k of keys) { const n = o?.[k]; if (typeof n !== 'number' || !Number.isFinite(n)) return undefined; out[k] = n }
  const full = (x: Partial<Record<K, number>>): x is Record<K, number> => keys.every((k) => k in x)
  return full(out) ? out : undefined
}
function parseSpot(v: unknown): Spot | undefined {
  const o = obj(v)
  if (typeof o?.where !== 'string') return undefined
  const mark = numbers(o.mark, ['x', 'y', 'w', 'h']), cells = numbers(o.cells, ['r0', 'r1', 'c0', 'c1'])
  const pdf = obj(o.pdf), page = pdf?.page, rects = Array.isArray(pdf?.rects) ? pdf.rects.filter((r): r is number[] => Array.isArray(r) && r.length === 4 && r.every((n) => typeof n === 'number' && Number.isFinite(n))) : []
  return { where: o.where, ...(mark && { mark }), ...(cells && { cells }), ...(typeof page === 'number' && rects.length && { pdf: { page, rects, ...(pdf?.text === true && { text: pdf.text }) } }) }
}
export function parseKept(v: unknown): Kept | undefined {
  const o = obj(v)
  if (!o) return undefined
  return Object.fromEntries(Object.entries(o).flatMap(([key, xs]) => (Array.isArray(xs) ? [[key, xs.flatMap((x): ViewComment[] => {
    const c = obj(x)
    if (typeof c?.n !== 'number' || typeof c.note !== 'string') return []
    const spot = parseSpot(c.spot)
    return [{ n: c.n, note: c.note, ...(spot && { spot }) }]
  })]] : [])))
}
export const readKept = (key: string): ViewComment[] => store.get<Kept>(KEPT_KEY, {}, parseKept)[key] ?? []
export function writeKept(key: string, list: readonly ViewComment[]): void {
  const { [key]: _old, ...rest } = store.get<Kept>(KEPT_KEY, {}, parseKept)
  store.set(KEPT_KEY, list.length ? { ...rest, [key]: list } : rest)
}
