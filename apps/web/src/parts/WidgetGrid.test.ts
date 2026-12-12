import { describe, expect, it } from 'vitest'
import type { WidgetPlace } from '@rw/core'
import { foldCount, layoutTarget, rowTracks } from './WidgetGrid'

describe('where a widget layout is saved (12/7)', () => {
  const saves: string[] = []
  const four = (next: WidgetPlace[] | undefined) => { saves.push(`4:${next?.length ?? 'default'}`) }
  const wide = { onLayout: (next: WidgetPlace[] | undefined) => { saves.push(`5:${next?.length ?? 'default'}`) } }

  it('saves a layout edited in 5 columns to the wide layout and one edited in 4 columns to the 4-column one', () => {
    saves.length = 0
    layoutTarget(5, four, wide)([{ id: 'intro', x: 0, y: 0, w: 5, h: 2 }])
    layoutTarget(4, four, wide)([])
    expect(saves).toEqual(['5:1', '4:0'])
  })
  it('falls back to the 4-column layout when the screen has no wide layout', () => {
    saves.length = 0
    layoutTarget(5, four)(undefined)
    expect(saves).toEqual(['4:default'])
  })
})

describe('how many cards a cut widget shows (12/7)', () => {
  it('shows what fits when folded, and counts the rest for the more button', () => {
    expect(foldCount(10, 4, false)).toEqual({ cap: 4, more: 6, collapse: false })
    expect(foldCount(3, 4, false)).toEqual({ cap: 4, more: 0, collapse: false })
    // a chosen amount shows at most that many and never more than fits
    expect(foldCount(10, 8, false, 6)).toEqual({ cap: 6, more: 4, collapse: false })
    expect(foldCount(10, 4, false, 6)).toEqual({ cap: 4, more: 6, collapse: false })
  })
  it('shows all when expanded and folds back once the list fits again', () => {
    expect(foldCount(10, 4, true)).toEqual({ cap: 10, more: 0, collapse: false })
    expect(foldCount(4, 4, true)).toEqual({ cap: 4, more: 0, collapse: true })
    expect(foldCount(5, 8, true, 6)).toEqual({ cap: 5, more: 0, collapse: true })
    expect(foldCount(7, 8, true, 6)).toEqual({ cap: 7, more: 0, collapse: false })
  })
  it('keeps at least one card when nothing has been measured', () => {
    expect(foldCount(5, 0, false)).toEqual({ cap: 1, more: 4, collapse: false })
  })
})

describe('row heights of the 4- and 5-column grid (12/12)', () => {
  const fits = (id: string) => id === 'find'
  const find = { id: 'find', x: 0, y: 0, w: 4, h: 1 }
  const recent = { id: 'recent', x: 0, y: 1, w: 4, h: 2 }

  it('sizes a row that only a one-row fit widget holds to its content, so no gap is left under the search box', () => {
    expect(rowTracks([find, recent], 3, fits, false)).toBe('auto 96px 96px')
  })
  it('keeps 96px while editing, for empty rows, and when another widget shares the row', () => {
    expect(rowTracks([find, recent], 3, fits, true)).toBe('96px 96px 96px')
    expect(rowTracks([{ ...find, w: 2 }, { id: 'check', x: 2, y: 0, w: 2, h: 2 }], 2, fits, false)).toBe('96px 96px')
    expect(rowTracks([{ ...find, y: 1 }], 2, fits, false)).toBe('96px auto')
  })
  it('keeps 96px rows when the fit widget was made taller than one row', () => {
    expect(rowTracks([{ ...find, h: 2 }], 2, fits, false)).toBe('96px 96px')
  })
})
