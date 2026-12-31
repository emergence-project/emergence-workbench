import { useSyncExternalStore } from 'react'
import { store } from './store'

const key = 'rw-local-voice'
const changed = 'rw-voice-change'
const read = () => store.get<string>(key, 'off') === 'on'
const subscribe = (notify: () => void) => {
  window.addEventListener('storage', notify)
  window.addEventListener(changed, notify)
  return () => {
    window.removeEventListener('storage', notify)
    window.removeEventListener(changed, notify)
  }
}
export const useDictationEnabled = () => useSyncExternalStore(subscribe, read, () => false)
export function setDictationEnabled(on: boolean) {
  if (!store.trySet(key, on ? 'on' : 'off')) return false
  window.dispatchEvent(new Event(changed))
  return true
}

export type DraftTarget = { keep?: string; route: string; initial: string; at: number }
export function reviewedEdit(target: DraftTarget, current: Pick<DraftTarget, 'keep' | 'route' | 'initial'>, addition: string) {
  const { initial, at, keep, route } = target
  if (initial !== current.initial || keep !== current.keep || route !== current.route ||
      !addition.trim() || !Number.isInteger(at) || at < 0 || at > initial.length) return null
  const end = at + addition.length
  return { value: initial.slice(0, at) + addition + initial.slice(at), start: end, end }
}

/** The review field includes both sides of the cursor. Commit its entire value once. */
export function inlineEdit(target: DraftTarget, current: Pick<DraftTarget, 'keep' | 'route' | 'initial'>, value: string, caret: number) {
  if (!reviewedEdit(target, current, value) || !Number.isInteger(caret) || caret < 0 || caret > value.length) return null
  return { value, start: caret, end: caret }
}

/** Accept the local engine's time-unit suggestion only if it leaves every other character intact. */
export function unitChoice(source: string, fix?: string) {
  if (!fix) return null
  for (const match of source.matchAll(/([+−-]?\d+(?:\.\d+)?)\s*nm\s*초(?!과)/gu)) {
    const to = match[1] + ' ns'
    const start = match.index
    if (source.slice(0, start) + to + source.slice(start + match[0].length) === fix)
      return { from: match[0], to, start }
  }
  return null
}
