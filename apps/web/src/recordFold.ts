import { useCallback, useSyncExternalStore } from 'react'
import { store, strings } from './store'

/**
 * 기록 카드의 딸린 답 펼침 (10/28 피드백 20:57 「대화 접기」 → 12/1 「카드 통일」): 딸린 답은 「답변 n ›」 한 줄로 접혀 있고, 누르면 그 아래로 펼친다.
 * 펼친 기록은 기록마다 이 브라우저에 기억한다. 오른쪽 사이드바와 기록 탭이 같은 값을 쓴다.
 */
const KEY = 'rw-record-open'
const MAX = 300
const listeners = new Set<() => void>()
let cache: string[] | null = null

/** 펼친 기록 (옛 값도 JSON 배열이었다) */
export function readRecordOpen(): string[] {
  if (cache) return cache
  cache = store.get<string[]>(KEY, [], strings)
  return cache
}

function write(next: string[]): void {
  cache = next.slice(-MAX)
  store.set(KEY, cache) // 기억하지 못해도 이번 화면에서는 펼친다
  for (const l of listeners) l()
}

export function recordOpenKey(rid: string, target: string, id: string): string {
  return `${rid}:${target}:${id}`
}

/** 펼침을 밖에서 정한다 (시작하기 ③: 첫 답을 펼친 채 보인다, 12/2) */
export function setRecordOpen(key: string, open: boolean): void {
  const rest = readRecordOpen().filter((k) => k !== key)
  if (open !== readRecordOpen().includes(key)) write(open ? [...rest, key] : rest)
}

export function useRecordOpen(key: string): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => readRecordOpen().includes(key))
  const set = useCallback((v: boolean) => {
    const rest = readRecordOpen().filter((k) => k !== key)
    write(v ? [...rest, key] : rest)
  }, [key])
  return [open, set]
}
