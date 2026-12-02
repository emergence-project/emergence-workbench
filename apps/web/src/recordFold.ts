import { useCallback, useSyncExternalStore } from 'react'

/**
 * 기록 카드의 딸린 답 펼침 (10/28 피드백 20:57 「대화 접기」 → 12/1 「카드 통일」): 딸린 답은 「답변 n ›」 한 줄로 접혀 있고, 누르면 그 아래로 펼친다.
 * 펼친 기록은 기록마다 이 브라우저에 기억한다. 오른쪽 사이드바와 기록 탭이 같은 값을 쓴다.
 */
const KEY = 'rw-record-open'
const MAX = 300
const listeners = new Set<() => void>()
let cache: string[] | null = null

function read(): string[] {
  if (cache) return cache
  try { cache = JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[] } catch { cache = [] }
  if (!Array.isArray(cache)) cache = []
  return cache
}

function write(next: string[]): void {
  cache = next.slice(-MAX)
  try { localStorage.setItem(KEY, JSON.stringify(cache)) } catch { /* 기억하지 못해도 이번 화면에서는 펼친다 */ }
  for (const l of listeners) l()
}

export function recordOpenKey(rid: string, target: string, id: string): string {
  return `${rid}:${target}:${id}`
}

/** 펼침을 밖에서 정한다 (시작하기 ③: 첫 답을 펼친 채 보인다, 12/2) */
export function setRecordOpen(key: string, open: boolean): void {
  const rest = read().filter((k) => k !== key)
  if (open !== read().includes(key)) write(open ? [...rest, key] : rest)
}

export function useRecordOpen(key: string): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => read().includes(key))
  const set = useCallback((v: boolean) => {
    const rest = read().filter((k) => k !== key)
    write(v ? [...rest, key] : rest)
  }, [key])
  return [open, set]
}
