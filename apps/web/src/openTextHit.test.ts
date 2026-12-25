import { afterEach, describe, expect, it, vi } from 'vitest'
import { LIBRARY_RID } from '@rw/core'
import { freshReveal, getSession, msKey } from './blockSession'

const go = vi.hoisted(() => vi.fn())
vi.mock('./router', async (original) => ({ ...await original<object>(), go }))
import { hitText, hitWord, namedBy, openConceptHit } from './openTextHit'

afterEach(() => go.mockReset())

describe('opening a line found in the text', () => {
  it('paints the whole phrase when the line has it, else the first word that is there', () => {
    expect(hitWord('item b42', '- Item B42 and more')).toBe('item b42')
    expect(hitWord('zzz item', '- item b42')).toBe('item')
    expect(hitWord('kempe', 'Kémpe')).toBe('kempe')
  })
  it('tells a match in the name from a match in the text', () => {
    const note = { id: 'planar-graph', title: 'Planar graph', aliases: ['평면 그래프'] }
    expect(namedBy(note, 'graph Planar')).toBe(true)
    expect(namedBy(note, '평면')).toBe(true)
    expect(namedBy(note, 'planar vertex')).toBe(false)
    expect(hitText('  - 1. item')).toBe('item')
    expect(hitText('> [!lemma|green] Lists of size five')).toBe('Lists of size five')
    expect(hitText('> [!proof]')).toBe('[!proof]') // 남는 글이 없으면 빈 줄로 두지 않는다
  })
  it('opens a concept note at that line, counted from the start of the file', () => {
    openConceptHit('discharging', { line: 5, text: '- item b42' }, 'b42')
    expect(go).toHaveBeenCalledWith({ page: 'library', topic: 'discharging' })
    expect(freshReveal(getSession(msKey(LIBRARY_RID, 'discharging')).reveal, 'discharging', 9)).toMatchObject({ line: 14, word: 'b42' })
  })
})
