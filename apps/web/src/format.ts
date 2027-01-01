import { isBlockStatus, localDate, STATUS_LABEL, type BlockStatus } from '@rw/core'
import type { ProjectColor } from '@rw/core/contract/research'
import { t } from './i18n'


/** 수 알약(.rail-count)의 글자와 클래스: 99가 넘으면 「99+」. 레일에서 세 글자는 오른쪽 끝에 맞춰(is-wide) 띠 밖으로 잘리지 않게 한다 (12/22, 소개의 195). 정확한 수는 말풍선에 적는다 */
export const countBadge = (n: number, pale = false): { className: string; children: string } =>
  ({ className: `rail-count${pale ? ' pale' : ''}${n > 99 ? ' is-wide' : ''}`, children: n > 99 ? '99+' : String(n) })

export function statusOf(s: string | undefined): BlockStatus {
  return isBlockStatus(s) ? s : 'in-progress'
}

export function statusLabel(s: string | undefined): string {
  return STATUS_LABEL[statusOf(s)]
}

/** "방금", "10분 전", "3시간 전", "어제", "9/27" */
export function relativeTime(ms: number, now = Date.now()): string {
  const diff = Math.max(0, now - ms)
  const min = Math.floor(diff / 60_000)
  if (min < 1) return t('방금', 'just now')
  if (min < 60) return t(`${min}분 전`, `${min} min ago`)
  const d = new Date(ms)
  const today = new Date(now)
  const sameDay = d.toDateString() === today.toDateString()
  if (sameDay) return t(`${Math.floor(min / 60)}시간 전`, `${Math.floor(min / 60)} h ago`)
  const yesterday = new Date(now - 86_400_000)
  if (d.toDateString() === yesterday.toDateString()) return t('어제', 'yesterday')
  return `${d.getMonth() + 1}/${d.getDate()}`
}

/** 맞춘 때: 오늘이면 "12:20", 아니면 "12/31 21:40" */
export function syncedAt(ms: number, now = Date.now()): string {
  const d = new Date(ms)
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return d.toDateString() === new Date(now).toDateString() ? time : `${d.getMonth() + 1}/${d.getDate()} ${time}`
}

/** 일지 날짜(YYYY-MM-DD)와 시각을 "오늘 14:20", "어제 09:05", "9/27" 식으로 */
export function journalWhen(date: string, time: string, now = new Date()): string {
  const today = isoDay(now)
  const yesterday = isoDay(new Date(now.getTime() - 86_400_000))
  if (date === today) return t(`오늘 ${time}`, `today ${time}`)
  if (date === yesterday) return t(`어제 ${time}`, `yesterday ${time}`)
  const [, m, d] = date.split('-')
  return `${Number(m)}/${Number(d)}`
}

/** 그날(현지 시각)의 YYYY-MM-DD */
export function isoDay(d: Date): string {
  return localDate(d)
}
/** YYYY-MM-DD를 "9/27"로, padded면 "09/27"로 */
export const monthDay = (iso: string, padded = false) => padded ? iso.slice(5).replace('-', '/') : `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`
/** 기록 id(c-YYYYMMDD-…)의 날짜 YYYY-MM-DD, 형식이 다르면 '' */
export const recordDay = (id: string) => { const m = /^c-(\d{4})(\d{2})(\d{2})-/.exec(id); return m ? `${m[1]}-${m[2]}-${m[3]}` : '' }

/** 왼쪽 띠의 프로젝트 버튼 글자: 단어 머리글자 두 개 (alpha-project → AP), 한글이면 첫 글자 */
export function initials(title: string): string {
  const words = title.replace(/[—–:(].*$/, '').split(/[\s\-_]+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (/^[가-힣]/.test(words[0]!)) return words[0]!.slice(0, 1)
  return (words.length > 1 ? words[0]![0]! + words[1]![0]! : words[0]!.slice(0, 2)).toUpperCase()
}

/** 프로젝트 색 (research 계약의 PROJECT_COLORS). 상태 색(진행·막힘·해결)과 겹치지 않는 것만. 주황은 "사용자 차례"와 헷갈려 뺐다 (10/10 12:56) */
export const PROJECT_COLOR_HEX: Record<ProjectColor, string> = { indigo: '#4f46e5', violet: '#7c3aed', cyan: '#0e7490', pink: '#be185d', teal: '#0f766e', purple: '#9333ea', slate: '#475569', maroon: '#7f1d3f', forest: '#1f5c14', olive: '#796006', green: '#378523', navy: '#1e2a78', mauve: '#8a6a91', brown: '#6b4226' } // 디자인 예외: 프로젝트 아바타 색은 데이터 (design-system.md 색 표)
export const PROJECT_COLOR_LABEL: Record<ProjectColor, string> = {
  indigo: t('남색', 'Indigo'), violet: t('보라', 'Violet'), cyan: t('청록', 'Cyan'), pink: t('자홍', 'Pink'), teal: t('초록', 'Teal'), purple: t('연보라', 'Purple'), slate: t('회청', 'Slate'),
  maroon: t('자주', 'Maroon'), forest: t('진초록', 'Forest'), olive: t('올리브', 'Olive'), green: t('연두', 'Green'), navy: t('진남색', 'Navy'), mauve: t('회보라', 'Mauve'), brown: t('갈색', 'Brown'),
}
const ORDER = Object.keys(PROJECT_COLOR_HEX) as ProjectColor[]
/** id에서 고르는 자동 색은 처음 일곱 가지에서만: 색을 더해도 있던 프로젝트의 자동 색이 바뀌지 않는다 (12/30) */
const FIRST = 7
const preferred = (id: string): ProjectColor => {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return ORDER[h % FIRST]!
}
let assigned = new Map<string, ProjectColor>()
/**
 * 목록에 색을 나눈다. 고른 색은 그대로, 자동은 id에서 정한 색이되
 * 다른 프로젝트가 이미 쓰는 색이면 다음 색으로. 처음 일곱이 다 쓰였으면 더한 일곱에서 (열넷이 다 쓰였으면 겹친다). 자동은 id 순서로 정해 목록 순서를 바꿔도 색이 그대로다.
 */
export function shareColors(list: { id: string; color?: ProjectColor }[]): Map<string, ProjectColor> {
  const next = new Map<string, ProjectColor>()
  const taken = new Set<ProjectColor>()
  for (const r of list) if (r.color) { next.set(r.id, r.color); taken.add(r.color) }
  for (const r of [...list].filter((x) => !x.color).sort((a, b) => a.id.localeCompare(b.id))) {
    const start = ORDER.indexOf(preferred(r.id))
    const free = [...ORDER.slice(start, FIRST), ...ORDER.slice(0, start), ...ORDER.slice(FIRST)].find((c) => !taken.has(c))
    const c = free ?? preferred(r.id)
    next.set(r.id, c); taken.add(c)
  }
  return next
}
/** 프로젝트 목록을 받을 때마다 색을 다시 정한다 (App이 부른다) */
export function setProjectColors(list: { id: string; color?: ProjectColor }[]): void { assigned = shareColors(list) }
/** 그 프로젝트의 색 (setProjectColors 전이면 id에서 정한 색) */
export function projectColor(id: string, chosen?: ProjectColor | null): string {
  return PROJECT_COLOR_HEX[chosen ?? assigned.get(id) ?? preferred(id)]
}
/** 자동이면 무슨 색이 될지 (고치기 창의 "자동" 점): 이 프로젝트의 고른 색을 뺀 목록으로 다시 정한 색 */
export function autoProjectColor(id: string, list: { id: string; color?: ProjectColor }[]): string {
  const saved = assigned
  setProjectColors(list.map((r) => (r.id === id ? { id: r.id } : r)))
  const c = projectColor(id)
  assigned = saved
  return c
}
/** 눈에 보이는 차이로 색을 재는 좌표 (OKLab): 두 점이 멀수록 다르게 보인다 */
function lab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => { const x = parseInt(hex.slice(i, i + 2), 16) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }) as [number, number, number]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
/**
 * 고르라고 보이는 색 (12/30 사용자: 기존 색과 겹치지 않게): 다른 프로젝트(others)가 화면에서 쓰는 색을 빼고, 쓰는 색과도 서로도 가장 뚜렷이 다른 것부터 일곱까지. 맨 앞이 자동 색이다.
 * 열넷이 다 쓰였으면 가장 적게 쓴 색부터. keep = 이미 고른 색 (늘 보인다)
 */
export function projectColorChoices(others: { id: string; color?: ProjectColor }[], keep?: ProjectColor | null): ProjectColor[] {
  const count = (c: ProjectColor) => used.filter((u) => u === PROJECT_COLOR_HEX[c]).length
  const used = others.map((r) => projectColor(r.id, r.color))
  const least = Math.min(...ORDER.map(count))
  const left = ORDER.filter((c) => count(c) === least), out: ProjectColor[] = []
  while (out.length < FIRST && left.length) {
    const near = [...used, ...out.map((c) => PROJECT_COLOR_HEX[c])].map(lab)
    const far = (c: ProjectColor) => { const p = lab(PROJECT_COLOR_HEX[c]); return Math.min(...near.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))) }
    const next = left.reduce((a, b) => (far(b) > far(a) ? b : a))
    out.push(next); left.splice(left.indexOf(next), 1)
  }
  return keep && !out.includes(keep) ? [keep, ...out].slice(0, FIRST) : out
}
