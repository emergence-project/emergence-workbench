// 최근 연 개념노트의 기록 (ConceptNotes.tsx에서 나눔: Study.tsx도 써서 서로 불러오지 않게)
import { obj, store, strings } from './store'

const RECENT_KEY = 'rw-concepts-recent'
/** 연 때까지 적은 기록 (지식 첫 화면 "최근 노트"의 "오늘 열었음"). 옛 기록(id만)은 연 때 없이 읽는다 */
const OPENED_KEY = 'rw-concepts-opened'
const readRecent = (): string[] => store.get<string[]>(RECENT_KEY, [], strings)
/** 최근 연 개념노트 (최근 것부터, 10개까지): id와 연 때(ms, 모르면 없음) */
export function readOpened(): { id: string; at?: number }[] {
  // 못 읽으면 옛 기록만
  const timed = store.get<{ id: string; at: number }[]>(OPENED_KEY, [], (v) => (Array.isArray(v) ? v.flatMap((x) => { const o = obj(x); return typeof o?.id === 'string' && typeof o.at === 'number' ? [{ id: o.id, at: o.at }] : [] }) : undefined))
  const seen = new Set(timed.map((x) => x.id))
  return [...timed, ...readRecent().filter((id) => !seen.has(id)).map((id) => ({ id }))].slice(0, 10)
}
/** 저장 못 해도 목록은 돈다 */
export const pushRecent = (id: string) => {
  store.set(RECENT_KEY, [id, ...readRecent().filter((x) => x !== id)].slice(0, 10))
  store.set(OPENED_KEY, [{ id, at: Date.now() }, ...readOpened().filter((x) => x.id !== id && x.at !== undefined)].slice(0, 10))
}
