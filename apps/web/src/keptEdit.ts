import { useEffect, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react'
import { like } from './store'
import { keptDrafts, type DraftTimes } from './unsent'

/**
 * 고치기 창을 Esc · 바깥 누르기 · 취소로 닫아도 고치던 칸이 남게 (11/27 사용자 결정 "추천대로": 맡기기 창처럼).
 * 칸마다 { 열 때의 값, 고친 값 }을 쥐고, 같은 대상의 창을 다시 열 때 열 때의 값이 그대로면 고친 값으로 되살린다.
 * 그 사이 바깥(다른 컴퓨터 · 에이전트)에서 그 칸이 바뀌었으면 옛 고침을 버리고 새 값으로 연다. 저장하면 forgetKept로 지운다.
 * 앱을 새로 열어도 남는다 (unsent.ts: 이 창에서 고친 동안은 저절로 하는 새로 고침을 미룬다).
 */
// 값은 JSON 글로 쥔다 (칸 값은 글 · 숫자 · 단순한 객체뿐이고, 되살릴 때 타입 단언 없이 읽게)
const kept = keptDrafts('edit', like({ base: '', value: '' }), { words: (d) => { const v: unknown = JSON.parse(d.value); return typeof v === 'string' ? v : d.value }, onOther: () => tellReaders() })
const keyOf = (scope: string, field: string) => `${scope}\u0000${field}`

/**
 * useState 자리에 쓴다. scope는 고치는 대상(예: `topic:<프로젝트>:<주제>`), field는 칸 이름.
 * carry를 주면 바깥에서 값이 바뀌어도 고침을 버리지 않는다: (옛 값, 고친 값, 새 값)을 합친 값으로 잇는다. 창이 열린 동안에도 그렇다
 */
export function useKept<T>(scope: string, field: string, initial: T, carry?: (from: T, mine: T, next: T) => T): [T, Dispatch<SetStateAction<T>>] {
  const key = keyOf(scope, field)
  const base = JSON.stringify(initial)
  const [value, setValue] = useState<T>(() => {
    const k = kept.get(key)
    if (k && k.base === base) return JSON.parse(k.value)
    if (k && carry) return carry(JSON.parse(k.base), JSON.parse(k.value), initial)
    kept.delete(key)
    return initial
  })
  const [from, setFrom] = useState(base)
  if (carry && from !== base) {
    setFrom(base)
    setValue(carry(JSON.parse(from), value, initial))
  }
  // 고친 값이 바뀔 때만 적는다 (저장 뒤 지운 것을 다시 그릴 때 되살리지 않게)
  useEffect(() => {
    const now = JSON.stringify(value)
    if (now === base) kept.delete(key)
    else kept.set(key, { base, value: now })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- base는 열 때의 값으로 충분하다
  }, [key, value])
  return [value, setValue]
}

/**
 * useKept와 같되, 그사이 바깥에서 값이 바뀌어도 적던 글을 버리지 않는다: 셋째 값이 그 글을 적기 시작한 때의 값(최초 기준본)이다.
 * 저장하는 쪽이 이 기준본과 지금 저장본을 견주어 겹치지 않으면 합치고, 겹치면 병합 편집기(MergeView.tsx)를 연다.
 * 견주지 않고 저장하는 창은 useKept를 쓴다: 옛 글로 새 값을 말없이 덮을 수 있다
 */
export function useHeld<T>(scope: string, field: string, initial: T): [T, Dispatch<SetStateAction<T>>, opened: T] {
  const key = keyOf(scope, field)
  const [held] = useState(() => keptEntry<T>(scope, field) ?? { base: initial, value: initial })
  const [value, setValue] = useState<T>(held.value)
  useEffect(() => {
    const now = JSON.stringify(value), base = JSON.stringify(held.base)
    if (now === base) kept.delete(key)
    else kept.set(key, { base, value: now })
  }, [key, value, held])
  return [value, setValue, held.base]
}

const readers = new Set<() => void>()
const tellReaders = () => { for (const f of readers) f() }
const follow = (f: () => void) => { readers.add(f); return () => { readers.delete(f) } }
const NO_TEXT = JSON.stringify('')
/** 빈 칸에서 쓰기 시작하는 글. useKept와 달리 같은 칸이 두 곳에 함께 보여도(대화 안의 카드와 「크게 보기」) 한 글이다 */
export function useKeptText(scope: string, field: string): [string, (value: string) => void] {
  const key = keyOf(scope, field), now = () => kept.get(key)?.value ?? NO_TEXT
  const value: unknown = JSON.parse(useSyncExternalStore(follow, now, now))
  return [typeof value === 'string' ? value : '', (next) => {
    if (next) kept.set(key, { base: NO_TEXT, value: JSON.stringify(next) })
    else kept.delete(key)
    tellReaders()
  }]
}

/** 그 대상에 저장하지 않은 고침이 남아 있나 */
export const hasKept = (scope: string): boolean => [...kept.keys()].some((k) => k.startsWith(`${scope}\u0000`))

/** 그 칸에 남은 고친 값. 없으면 undefined */
export function keptOf<T>(scope: string, field: string): T | undefined {
  const k = kept.get(keyOf(scope, field))
  return k && JSON.parse(k.value)
}

/** 그 칸에 남은 고친 값과, 그 글을 적기 시작한 때의 값 */
export function keptEntry<T>(scope: string, field: string): { base: T; value: T } | undefined {
  const k = kept.get(keyOf(scope, field))
  return k && { base: JSON.parse(k.base), value: JSON.parse(k.value) }
}

/** 그 대상들에 남은 고침을 적은 때: 마지막으로 적은 때와, 모두 알 때만 적기 시작한 때 */
export function keptTimes(scopes: string[]): DraftTimes | undefined {
  const all = [...kept.keys()].filter((k) => scopes.some((s) => k.startsWith(`${s}\u0000`))).flatMap((k) => kept.timesOf(k) ?? [])
  const since = all.flatMap((x) => x.since ?? [])
  return all.length ? { at: Math.max(...all.map((x) => x.at)), ...(since.length === all.length && { since: Math.min(...since) }) } : undefined
}

/** 이 접두로 시작하는 대상 가운데 고침이 남은 것 */
export const keptScopes = (prefix: string): string[] => [...new Set([...kept.keys()].map((k) => k.slice(0, k.indexOf('\u0000'))).filter((s) => s.startsWith(prefix)))]

/** 창이 열리기 전에 그 칸의 고친 값을 넣어 둔다. initial = 그 칸의 useKept가 여는 값 */
export function keep<T>(scope: string, field: string, initial: T, value: T): void {
  kept.set(keyOf(scope, field), { base: JSON.stringify(initial), value: JSON.stringify(value) })
}

/** 저장했으면 그 대상의 고침을 모두 지운다 */
export function forgetKept(scope: string): void {
  const prefix = `${scope}\u0000`
  for (const k of [...kept.keys()]) if (k.startsWith(prefix)) kept.delete(k)
}
