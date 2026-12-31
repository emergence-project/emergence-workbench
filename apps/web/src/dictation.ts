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

export type VoiceChoice = { start: number; from: string; to: string; kind: 'number' | 'time' }

/** Suggest only. Keep ambiguous Korean homophones out of automatic normalization. */
export function voiceChoices(source: string, fix?: string): VoiceChoice[] {
  const unit = unitChoice(source, fix)
  const choices: VoiceChoice[] = unit ? [{ ...unit, kind: 'time' }] : []
  for (const m of source.matchAll(/(^|[^가-힣\d]|[은는이가을를])([육6]\s*점\s*호)(?=\s*(?:마이크로미터|[μµ]m|나노미터|밀리미터|메가헤르츠|마이크로초|나노초|퍼센트|%|MHz|nm|mm|ns|[μµ]s)|\s|[.,!?)]|$)/gu)) {
    choices.push({ start: m.index + m[1]!.length, from: m[2]!, to: '6.5', kind: 'number' })
  }
  for (const m of source.matchAll(/[μµ]\s*초(?=$|[^가-힣a-zA-Z0-9]|입니다|이다|이고|이며|에서|까지|로|를|가|는|에|만|씩|간|동안)/gu)) {
    choices.push({ start: m.index, from: m[0], to: 'μs', kind: 'time' })
  }
  return choices.sort((a,b) => a.start - b.start)
}
