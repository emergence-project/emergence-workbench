import { describe, expect, it } from 'vitest'
import { DEFAULT_UI, LAYOUT_WIDGETS, normalizeLayout } from '@rw/core'
import { UiSettings } from '@rw/core/contract/settings'
import { HOME_WIDGETS } from './homeLayout'
import { defaultLayout, resolveLayout } from './parts/WidgetGrid'

describe('app home widgets (12/6)', () => {
  it('lists exactly the widget ids the settings contract knows', () => {
    expect(HOME_WIDGETS.map((w) => w.id).sort()).toEqual([...LAYOUT_WIDGETS.home].sort())
  })
  it('keeps the old home order in the default layout: projects, then the activity calendar with memos beside it', () => {
    expect(defaultLayout(HOME_WIDGETS)).toEqual([{ id: 'projects', x: 0, y: 0, w: 4, h: 4 }, { id: 'calendar', x: 0, y: 4, w: 3, h: 4 }, { id: 'memos', x: 3, y: 4, w: 1, h: 4 }])
  })
  it('stores the default layout so it passes the strict contract and reads back unchanged', () => {
    const list = defaultLayout(HOME_WIDGETS)
    expect(UiSettings.safeParse({ ...DEFAULT_UI, layouts: { home: list } }).success).toBe(true)
    expect(normalizeLayout('home', list)).toEqual(list)
  })
  it('drops stored widgets the home does not know and grows ones below the minimum', () => {
    const stored = [{ id: 'find', x: 0, y: 0, w: 2, h: 2 }, { id: 'answers', x: 0, y: 0, w: 1, h: 1 }]
    expect(resolveLayout(HOME_WIDGETS, stored)).toEqual([{ id: 'answers', x: 0, y: 0, w: 1, h: 2 }])
  })
  it('keeps the size minimum within the default size and gives options only to recent notes', () => {
    for (const w of HOME_WIDGETS) {
      expect(w.min.w <= w.size.w && w.min.h <= w.size.h).toBe(true)
      expect(!!w.options).toBe(w.id === 'notes')
    }
  })
})
