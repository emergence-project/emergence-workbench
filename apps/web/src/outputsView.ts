// 작업물 화면의 순수 계산과 화면끼리 나누는 작은 상태 (12/2 「작업물 · Outputs」, docs/repo-format.md §17)
import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { outputsApi, type OutputKind, type OutputRow, type OutputState } from './api'
import { qk } from './queries'
import { t } from './i18n'

/** 프로젝트의 작업물 (화면 캐시: 사이드바 줄 · 작업물 화면 · 정보 칸이 함께 쓴다) */
export function useOutputs(rid: string) {
  return useQuery({ queryKey: qk.outputs(rid), queryFn: () => outputsApi(rid).list() })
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
  const p = useSyncExternalStore(subscribe, () => picked)
  return p?.rid === rid ? p.id : null
}

// ---------- 이름 ----------

/** 필터 메뉴의 차례 (core 계약의 OUTPUT_KINDS와 같은 값: 화면은 계약의 타입만 가져와 zod를 번들에 넣지 않는다) */
export const OUTPUT_KINDS_UI: readonly OutputKind[] = ['figure', 'data', 'report', 'mockup', 'other']
export const OUTPUT_STATES_UI: readonly OutputState[] = ['waiting', 'used', 'checked', 'archived']

export const KIND_LABEL: Record<OutputKind, () => string> = {
  figure: () => t('그림', 'Figure'),
  data: () => t('데이터', 'Data'),
  report: () => t('보고서', 'Report'),
  mockup: () => t('시안', 'Mockup'),
  other: () => t('파일', 'File'),
}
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
export interface OutputFilter { kinds: OutputKind[]; states: OutputState[] }
export const NO_FILTER: OutputFilter = { kinds: [], states: [] }

/** 차례: 기다림 → 나머지(최근 판부터) — 목록 규칙 「내가 답할 것 → 나머지」 (CLAUDE.md 화면 기준 · 목록) */
export function sortOutputs(list: readonly OutputRow[], sort: OutputSort): OutputRow[] {
  const by = sort === 'name' ? (a: OutputRow, b: OutputRow) => a.name.localeCompare(b.name)
    : sort === 'size' ? (a: OutputRow, b: OutputRow) => b.total - a.total
      : (a: OutputRow, b: OutputRow) => b.updated.localeCompare(a.updated)
  return [...list].sort((a, b) => Number(b.state === 'waiting') - Number(a.state === 'waiting') || by(a, b))
}

export function filterOutputs(list: readonly OutputRow[], f: OutputFilter): OutputRow[] {
  return list.filter((o) => (!f.kinds.length || f.kinds.includes(o.kind)) && (!f.states.length || f.states.includes(o.state)))
}

/** 나눔: 보관이 아닌 것(격자) · 보관(접힌 칸) */
export function splitArchived(list: readonly OutputRow[]): { live: OutputRow[]; archived: OutputRow[] } {
  return { live: list.filter((o) => o.state !== 'archived'), archived: list.filter((o) => o.state === 'archived') }
}

/** 상태별 수 (둘째 줄 요약) */
export function stateCounts(list: readonly OutputRow[]): Record<OutputState, number> {
  const n: Record<OutputState, number> = { waiting: 0, used: 0, checked: 0, archived: 0 }
  for (const o of list) n[o.state]++
  return n
}

/** 고른 것 가운데 삭제할 수 있는 것 (근거로 쓰이면 뺀다) */
export function deletable(list: readonly OutputRow[], ids: ReadonlySet<string>): { ok: OutputRow[]; used: OutputRow[] } {
  const chosen = list.filter((o) => ids.has(o.id))
  return { ok: chosen.filter((o) => !o.uses.length), used: chosen.filter((o) => o.uses.length > 0) }
}
