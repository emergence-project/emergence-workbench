// 작업물 화면의 순수 계산과 화면끼리 나누는 작은 상태 (12/2 「작업물 · Outputs」, docs/repo-format.md §17)
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { deleteLock, studyOfPlace } from '@rw/core'
import { outputsApi, type OutputGroup, type OutputRow, type OutputState } from './api'
import { qk } from './queries'
import { plural, t } from './i18n'
import { go, type Route } from './router'

/** 프로젝트의 작업물 (화면 캐시: 사이드바 줄 · 작업물 화면 · 정보 칸이 함께 쓴다) */
export function useOutputs(rid: string, enabled = true) {
  return useQuery({ queryKey: qk.outputs(rid), queryFn: () => outputsApi(rid).list().then((r) => { for (const o of r.outputs) names.set(`${rid}/${o.id}`, o.name); return r }), enabled })
}
/** 작업물 탭 · 위치 표시의 이름. 목록을 읽기 전이나 지운 것은 폴더 이름 */
const names = new Map<string, string>()
export const outputName = (rid: string, id: string): string => names.get(`${rid}/${id}`) ?? id

const PICTURE = /\.(png|jpe?g|gif|svg|webp|eps)$/i
const FIGURE_DIR = /^(figs?|figures?|images?|img|plots?|그림)$/i
/**
 * 저장소에 이미 있는 그림: 그림 확장자의 파일과, 그림 폴더(figs · figures · images …) 안의 PDF (그 밖의 PDF는 논문 · 원고라 세지 않는다).
 * 작업물 폴더와 점으로 시작하는 폴더는 뺀다. first = 그림이 가장 많은 폴더의 첫 그림
 */
export function repoFigures(files: readonly { path: string }[]): { count: number; first: string | null } {
  const dirs = new Map<string, string[]>()
  for (const { path } of files) {
    const seg = path.split('/').slice(0, -1), dir = seg.join('/')
    if (seg.some((s) => s.startsWith('.')) || path.startsWith('workbench/outputs/')) continue
    if (PICTURE.test(path) || (/\.pdf$/i.test(path) && seg.some((s) => FIGURE_DIR.test(s)))) dirs.set(dir, [...(dirs.get(dir) ?? []), path])
  }
  const groups = [...dirs.values()].sort((a, b) => b.length - a.length)
  return { count: groups.reduce((n, g) => n + g.length, 0), first: groups[0]?.[0] ?? null }
}

/** 작업물을 가운데 탭으로 연다 (카드 누르기 · 폰의 ⋯ 「탭으로 열기」 · 대화 안 카드) */
export const openOutputTab = (rid: string, id: string) => go(outputRoute(rid, id))
/** 작업물의 주소. 공부 주제가 가진 것은 공부 안에서 연다 (StudyFile.tsx) */
export const outputRoute = (rid: string, id: string): Route => { const book = studyOfPlace(rid); return book ? { page: 'study', book, file: id } : { page: 'output', rid, id } }

export type Press = { clientX: number; clientY: number; timeStamp: number }
/**
 * 버릇대로 카드를 두 번 누르면 첫 누름이 탭을 열고, 둘째 누름은 그 자리에 새로 놓인 것(글 속 링크 · 표의 칸)에 떨어진다.
 * 곧바로 같은 자리를 누른 둘째 누름은 거둔다
 */
export function dropSecondPress({ clientX: x, clientY: y, timeStamp: at }: Press) {
  const next = (e: MouseEvent) => {
    document.removeEventListener('click', next, true)
    if (e.timeStamp - at > SECOND_PRESS_MS || Math.hypot(e.clientX - x, e.clientY - y) > 6) return
    e.preventDefault()
    e.stopPropagation()
  }
  document.addEventListener('click', next, true)
}
const SECOND_PRESS_MS = 500

// ---------- 목록으로 돌아왔을 때 보던 그대로 (12/23 피드백: 카드를 누르면 탭으로 옮겨 간다) ----------

/** 화면을 떠났다 돌아와도 남는 상태를 만든다 (앱을 다시 열면 처음부터). 만든 훅은 열쇠(프로젝트 · 묶음)마다 값을 따로 둔다 */
export function keptState<T>(init: T): (key: string) => [T, (next: (old: T) => T) => void] {
  const values = new Map<string, T>(), changed = new Set<() => void>()
  const sub = (f: () => void) => { changed.add(f); return () => { changed.delete(f) } }
  return function useKept(key) {
    const get = () => values.get(key) ?? init
    return [useSyncExternalStore(sub, get, get), (next) => { values.set(key, next(get())); changed.forEach((f) => f()) }]
  }
}

const scrolls = new Map<string, number>()
/** 스크롤 자리를 남긴다. ready: 목록을 다 그렸을 때 (그 전에는 되돌릴 높이가 없다) */
export function useKeptScroll(key: string, ready: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (ready && ref.current) ref.current.scrollTop = scrolls.get(key) ?? 0 }, [key, ready])
  return { ref, onScroll: (e: { currentTarget: HTMLElement }) => { if (ready) scrolls.set(key, e.currentTarget.scrollTop) } }
}

// ---------- 고른 작업물 (작업물 화면 ↔ 오른쪽 정보 칸) ----------

let picked: { rid: string; id: string } | null = null
const listeners = new Set<() => void>()
export function pickOutput(rid: string, id: string | null) {
  const next = id ? { rid, id } : null
  if (next?.rid === picked?.rid && next?.id === picked?.id) return
  picked = next
  listeners.forEach((f) => f())
}
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
/** 이 프로젝트에서 고른 작업물 id */
export function usePickedOutput(rid: string): string | null {
  const p = useSyncExternalStore(subscribe, () => picked, () => picked)
  return p?.rid === rid ? p.id : null
}

/** 고른 작업물 (프로젝트와 함께): 에이전트 › 작업물처럼 여러 프로젝트의 카드가 한 화면에 있을 때 */
export function usePickedAny(): { rid: string; id: string } | null {
  return useSyncExternalStore(subscribe, () => picked, () => picked)
}

/**
 * 대화의 한 차례에서 이 대화가 건넨 작업물 (12/8 대화 안 작업물 카드): 판의 건넨 이(by)가 이 대화이고, 판 시각이 그 차례 안(from 이상, to 전).
 * 판 시각은 분까지의 이 컴퓨터 시각(YYYY-MM-DDTHH:MM)이라 차례 시각도 분까지 잘라 견준다. 최근 판부터
 */
export function handedIn(list: readonly OutputRow[], chat: string, from: string, to?: string): OutputRow[] {
  const minute = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso.slice(0, 16) : localMinute(d) }
  const a = minute(from), b = to === undefined ? undefined : minute(to)
  return list.filter((o) => o.versions.some((v) => v.by === chat && v.at.slice(0, 16) >= a && (b === undefined || v.at.slice(0, 16) < b)))
    .sort((x, y) => y.updated.localeCompare(x.updated))
}
const pad = (n: number) => String(n).padStart(2, '0')
const localMinute = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`

// ---------- 이름 ----------

/** 필터 메뉴의 차례 (core 계약의 OUTPUT_GROUPS와 같은 값: 화면은 계약의 타입만 가져와 zod를 번들에 넣지 않는다) */
export const OUTPUT_GROUPS_UI: readonly OutputGroup[] = ['file', 'data']
export const OUTPUT_STATES_UI: readonly OutputState[] = ['waiting', 'used', 'checked', 'archived']

/** 갈래 (12/9 사용자 결정: 작업물은 파일과 데이터로 나눈다, 확장자로 정함) */
export const GROUP_LABEL: Record<OutputGroup, () => string> = {
  file: () => t('파일', 'File'),
  data: () => t('데이터', 'Data'),
}
/** 카드 · 줄의 형식: 확장자 (없으면 갈래) */
export const formatLabel = (o: Pick<OutputRow, 'ext' | 'group'>) => (o.ext ? o.ext.toUpperCase() : GROUP_LABEL[o.group]())
export const STATE_LABEL: Record<OutputState, () => string> = {
  waiting: () => t('기다림', 'Waiting'),
  used: () => t('쓰임', 'Used'),
  checked: () => t('확인함', 'Checked'),
  archived: () => t('보관', 'Archived'),
}
export const STATE_TIP: Record<OutputState, () => string> = {
  waiting: () => t('아직 보지 않음: 열어 보거나 확인함으로 넘깁니다', 'Not looked at yet: open it or mark it checked'),
  used: () => t('노트나 흐름의 시도가 근거로 가리킴 (근거에서 계산)', 'A note or a flow attempt points to it as evidence (computed from the evidence)'),
  checked: () => t('본 것', 'Looked at'),
  archived: () => t('보관함: 목록 아래 접힌 부분에', 'Archived: in the folded section at the bottom'),
}

/** 새 판 알림 (명세 114): 사용자가 아직 보지 않은 새 판으로 함께 바뀐 노트의 수. 없으면 null */
export function changedNotes(o: Pick<OutputRow, 'uses'>): string | null {
  const n = o.uses.filter((u) => u.changed).length
  return n ? t(`노트 ${n}개도 바뀜`, `${plural(n, 'note')} changed too`) : null
}

/** 바이트 → 6KB · 1.1MB · 1.3GB */
export function bytes(n: number): string {
  if (n < 1024) return `${n}B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / 1024, i = 0
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++ }
  return `${v < 10 && i > 0 ? v.toFixed(1) : Math.round(v)}${units[i]}`
}

/** 판 시각 → 오늘이면 15:48, 아니면 12/1 */
export function whenShort(stamp: string, now = new Date()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(stamp)
  if (!m) return stamp
  const today = m[1] === String(now.getFullYear()) && Number(m[2]) === now.getMonth() + 1 && Number(m[3]) === now.getDate()
  return today && m[4] ? `${m[4].padStart(2, '0')}:${m[5]}` : `${Number(m[2])}/${Number(m[3])}`
}

/** 판 시각 → 12/1 10:20 */
export function whenLong(stamp: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(stamp)
  return m ? `${Number(m[1])}/${Number(m[2])}${m[3] ? ` ${m[3].padStart(2, '0')}:${m[4]}` : ''}` : stamp
}

// ---------- 거르기 · 정렬 · 요약 ----------

export type OutputSort = 'recent' | 'name' | 'size'
export interface OutputFilter { groups: OutputGroup[]; states: OutputState[] }
export const NO_FILTER: OutputFilter = { groups: [], states: [] }

/** 차례: 기다림 → 나머지(최근 판부터) — 목록 규칙 「내가 답할 것 → 나머지」 (CLAUDE.md 화면 기준 · 목록) */
export function sortOutputs(list: readonly OutputRow[], sort: OutputSort): OutputRow[] {
  const by = sort === 'name' ? (a: OutputRow, b: OutputRow) => a.name.localeCompare(b.name)
    : sort === 'size' ? (a: OutputRow, b: OutputRow) => b.total - a.total
      : (a: OutputRow, b: OutputRow) => b.updated.localeCompare(a.updated)
  return [...list].sort((a, b) => Number(b.state === 'waiting') - Number(a.state === 'waiting') || by(a, b))
}

export function filterOutputs(list: readonly OutputRow[], f: OutputFilter): OutputRow[] {
  return list.filter((o) => (!f.groups.length || f.groups.includes(o.group)) && (!f.states.length || f.states.includes(o.state)))
}

/** 나눔: 보관이 아닌 것(격자) · 보관(접힌 칸) */
export function splitArchived(list: readonly OutputRow[]): { live: OutputRow[]; archived: OutputRow[] } {
  return { live: list.filter((o) => o.state !== 'archived'), archived: list.filter((o) => o.state === 'archived') }
}

/**
 * 작업물 탭의 ← →가 넘기는 차례 (12/23 피드백): 작업물 화면에서 마지막으로 본 필터 · 정렬의 차례, 보관은 뺀다.
 * 차례를 적어 두고 쓴다: 확인함으로 바꾸면 목록에서는 기다림 아래로 내려가는데, 그때마다 다시 세면 넘기다 건너뛰는 것이 생긴다
 */
const orders = new Map<string, string[]>()
export const keepOutputOrder = (rid: string, ids: string[]) => { orders.set(rid, ids) }
/** 적어 둔 차례에 이것이 없으면(주소로 바로 엶 · 새로 옴) 기본 차례로 다시 적는다. 보관한 것이면 빈 목록 */
export function outputOrder(rid: string, all: readonly OutputRow[], id: string): string[] {
  const live = splitArchived(all).live, has = new Set(live.map((o) => o.id))
  if (!has.has(id)) return []
  if (!orders.get(rid)?.includes(id)) orders.set(rid, sortOutputs(live, 'recent').map((o) => o.id))
  return (orders.get(rid) ?? []).filter((x) => has.has(x))
}

/** 상태별 수 (둘째 줄 요약) */
export function stateCounts(list: readonly OutputRow[]): Record<OutputState, number> {
  const n: Record<OutputState, number> = { waiting: 0, used: 0, checked: 0, archived: 0 }
  for (const o of list) n[o.state]++
  return n
}

/** 고른 것 가운데 삭제할 수 있는 것 (근거로 쓰이거나 닫지 않은 작업이 가리키면 뺀다) */
export function deletable(list: readonly OutputRow[], ids: ReadonlySet<string>): { ok: OutputRow[]; used: OutputRow[] } {
  const chosen = list.filter((o) => ids.has(o.id))
  return { ok: chosen.filter((o) => !deleteLock(o.uses)), used: chosen.filter((o) => deleteLock(o.uses)) }
}
