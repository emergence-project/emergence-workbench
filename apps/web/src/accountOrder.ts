// 기기별 계정 표의 줄 순서 (12/4 피드백 「표에서 순서를 조정」): 이 맥의 이 화면에만 남긴다 (store.ts)
import { store } from './store'

const KEY = 'rw.accountOrder'

/** 저장한 순서대로. 저장한 뒤 생긴 줄은 원래 차례로 끝에 */
export function ordered(ids: string[], saved: string[]): string[] {
  const here = new Set(ids), known = new Set(saved)
  return [...saved.filter((id) => here.has(id)), ...ids.filter((id) => !known.has(id))]
}

/** 저장할 순서: 지금 보이지 않는 줄(꺼진 서버 등)의 자리는 끝에 남겨 둔다 */
export const merged = (ids: string[], saved: string[]): string[] => [...ids, ...saved.filter((id) => !ids.includes(id))]

export function readAccountOrder(): string[] {
  const v = store.get<unknown>(KEY, [])
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
}
export const saveAccountOrder = (ids: string[]) => store.set(KEY, ids)
