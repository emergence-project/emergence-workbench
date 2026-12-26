import { describe, expect, it } from 'vitest'
import { createRecordDraftStore, attachRecordDraft, parseRecordDraft, type ComposerDraft } from './recordDrafts'

describe('record composer across tab changes', () => {
  it('keeps an attached quote when reopening and replaces it only with a new selection', () => {
    const draft = { text: 'draft body', kind: '메모' as const, color: 'blue' as const, attachment: { quote: 'first', line: 4 } }
    expect(attachRecordDraft(draft, {}, 'yellow')).toBe(draft)
    expect(attachRecordDraft(draft, { quote: 'second', line: 8 }, 'pink')).toEqual({ ...draft, attachment: { quote: 'second', line: 8 }, color: 'pink' })
  })
  it('blocks a duplicate submit after remount and keeps another target independent', () => {
    const store = createRecordDraftStore()
    store.write('r|note-a', { text: 'one', kind: '메모', color: 'blue', attachment: { quote: 'selected', line: 4 } })
    const save = store.begin('r|note-a', 'yellow')!
    expect(store.read('r|note-a', 'yellow').pending).toBe(save.id)
    expect(store.begin('r|note-a', 'yellow')).toBeNull()
    store.write('r|note-b', { text: 'other', kind: '메모', color: 'pink', attachment: {} })
    store.finish('r|note-a', save, 'green', null)
    expect(store.read('r|note-a', 'yellow').draft.text).toBe('')
    expect(store.read('r|note-b', 'yellow').draft.text).toBe('other')
  })
  it('preserves text and quote after failure and ignores stale completions', () => {
    const store = createRecordDraftStore()
    const draft = { text: 'keep my text', kind: '할 일' as const, color: 'blue' as const, attachment: { quote: 'original quote', line: 12 } }
    store.write('a', draft)
    const first = store.begin('a', 'yellow')!
    store.finish('a', first, 'yellow', 'offline')
    expect(store.read('a', 'yellow')).toMatchObject({ draft, error: 'offline', pending: null })
    const second = store.begin('a', 'yellow')!
    store.finish('a', first, 'yellow', null)
    expect(store.read('a', 'yellow')).toMatchObject({ draft, pending: second.id })
    store.finish('a', second, 'yellow', null)
    store.write('a', { ...draft, text: 'next note' })
    store.finish('a', second, 'yellow', null)
    expect(store.read('a', 'yellow').draft.text).toBe('next note')
  })
  it('keeps unsaved text, its kind and the quoted place across a reload, and forgets it once saved', () => {
    const kept = new Map<string, string>()
    const keep = { read: (k: string) => parseRecordDraft(JSON.parse(kept.get(k) ?? 'null')) ?? null, write: (k: string, d: ComposerDraft | null) => { if (d) kept.set(k, JSON.stringify(d)); else kept.delete(k) } }
    const draft = { text: 'check the source', kind: '할 일' as const, color: 'blue' as const, attachment: { quote: 'figure', line: 34, page: 2, rects: [[1, 2, 3, 4]] } }
    createRecordDraftStore(keep).write('r|note-a', draft)
    const reloaded = createRecordDraftStore(keep)
    expect(reloaded.read('r|note-a', 'yellow').draft).toEqual(draft)
    const ticket = reloaded.begin('r|note-a', 'yellow')!
    expect(kept.size).toBe(1)
    reloaded.finish('r|note-a', ticket, 'yellow', null)
    expect(kept.size).toBe(0)
  })
  it('ignores stored drafts that are empty or malformed', () => {
    expect(parseRecordDraft({ text: '  ' })).toBeUndefined()
    expect(parseRecordDraft('old')).toBeUndefined()
    expect(parseRecordDraft({ text: 'a', kind: '지시', color: 'red', attachment: { line: 'x' } })).toEqual({ text: 'a', kind: '메모', color: 'yellow', attachment: {} })
    expect(parseRecordDraft({ text: 'a', kind: '질문' })?.kind).toBe('질문')
  })
  it('does not keep or save a draft that only calls an agent', () => {
    const store = createRecordDraftStore()
    store.write('a', { text: '@codex ', kind: '질문', color: 'yellow', attachment: {} })
    expect(store.holds()).toBe(false)
    expect(store.begin('a', 'yellow')).toBeNull()
  })
})
