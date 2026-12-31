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
