import type { PaintColor } from './api'
import type { RecordDraft } from './RecordContext'
import { obj, store, type Parse } from './store'
import { draftSource } from './unsent'

/**
 * 입력란의 종류 (11/21 시안 「기록과 에이전트의 경계」 안 A3): 고르는 줄은 없다. 쓰면 메모, 「할 일」 칩을 켜면 할 일,
 * 글에 @claude처럼 에이전트를 부르면 서버가 질문으로 바꿔 그 에이전트에게 넘긴다. 지시는 에이전트 입력란에서만 보낸다(안 A)
 */
export const RECORD_KINDS = ['메모', '할 일'] as const
export interface ComposerDraft { text: string; kind: typeof RECORD_KINDS[number]; attachment: RecordDraft; color: PaintColor }
/** Merely reopening the composer must not remove a quote; only the explicit x does that. */
export function attachRecordDraft(draft: ComposerDraft, attachment: RecordDraft, defaultColor: PaintColor): ComposerDraft {
  return Object.values(attachment).some((value) => value !== undefined)
    ? { ...draft, attachment, color: attachment.color ?? defaultColor }
    : draft
}
interface DraftState { draft: ComposerDraft; pending: number | null; error: string | null }
interface SaveTicket { id: number; draft: ComposerDraft }
const emptyDraft = (color: PaintColor): ComposerDraft => ({ text: '', kind: '메모', attachment: {}, color })

const COLORS: readonly PaintColor[] = ['yellow', 'green', 'blue', 'pink']
const isNum = (v: unknown): v is number => typeof v === 'number'
/** 이 브라우저에 둔 초안. 글이 없거나 꼴이 다르면 없는 것으로 본다 */
export const parseRecordDraft: Parse<ComposerDraft> = (v) => {
  const d = obj(v), a = obj(d?.attachment) ?? {}
  if (typeof d?.text !== 'string' || !d.text.trim()) return undefined
  const attachment: RecordDraft = {}
  for (const k of ['quote', 'prefix', 'suffix', 'part', 'partText'] as const) { const x = a[k]; if (typeof x === 'string') attachment[k] = x }
  for (const k of ['line', 'page', 'pageHeight'] as const) { const x = a[k]; if (isNum(x)) attachment[k] = x }
  if (Array.isArray(a.rects)) attachment.rects = a.rects.filter((r): r is number[] => Array.isArray(r) && r.every(isNum))
  return { text: d.text, kind: RECORD_KINDS.find((k) => k === d.kind) ?? '메모', color: COLORS.find((c) => c === d.color) ?? 'yellow', attachment }
}
/** 남기지 않은 기록을 두는 자리: 창을 새로 고치거나 닫아도 적던 글과 가리킨 곳이 남는다 */
export interface DraftKeep { read(key: string): ComposerDraft | null; write(key: string, draft: ComposerDraft | null): void }
const KEEP = 'rw-record-draft-'
const browserKeep: DraftKeep = {
  read: (key) => store.get<ComposerDraft | null>(KEEP + key, null, parseRecordDraft),
  write: (key, draft) => { if (draft) store.set(KEEP + key, draft); else store.remove(KEEP + key) },
}

/** One pending write per target, even when the pane unmounts and mounts during the request. */
export function createRecordDraftStore(keep?: DraftKeep) {
  const states = new Map<string, DraftState>()
  const listeners = new Map<string, Set<() => void>>()
  let serial = 0
  const read = (key: string, color: PaintColor): DraftState => {
    if (!states.has(key)) states.set(key, { draft: keep?.read(key) ?? emptyDraft(color), pending: null, error: null })
    return states.get(key)!
  }
  const put = (key: string, state: DraftState) => { states.set(key, state); keep?.write(key, state.draft.text.trim() ? state.draft : null); listeners.get(key)?.forEach((f) => f()) }
  return {
    read,
    /** 보내지 않은 글을 쥔 대상이 있는지 (자동 새로 고침이 기다린다) */
    holds: () => [...states.values()].some((state) => state.draft.text.trim() !== ''),
    subscribe(key: string, listener: () => void) {
      const group = listeners.get(key) ?? new Set<() => void>()
      group.add(listener); listeners.set(key, group)
      return () => { group.delete(listener) }
    },
    write(key: string, draft: ComposerDraft) {
      const state = read(key, draft.color)
      if (state.pending !== null) return
      put(key, { ...state, draft })
    },
    begin(key: string, color: PaintColor): SaveTicket | null {
      const state = read(key, color)
      if (state.pending !== null || !state.draft.text.trim()) return null
      const ticket = { id: ++serial, draft: state.draft }
      put(key, { ...state, pending: ticket.id, error: null })
      return ticket
    },
    finish(key: string, ticket: SaveTicket, color: PaintColor, error: string | null) {
      const state = read(key, color)
      if (state.pending !== ticket.id) return
      put(key, { draft: error ? state.draft : emptyDraft(color), pending: null, error })
    },
  }
}
export const recordDrafts = createRecordDraftStore(browserKeep)
draftSource(recordDrafts.holds)
