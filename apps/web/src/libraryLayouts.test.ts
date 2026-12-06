import { describe, expect, it } from 'vitest'
import { DEFAULT_UI, LAYOUT_WIDGETS, normalizeLayout } from '@rw/core'
import { UiSettings } from '@rw/core/contract/settings'
import { LIBRARY_WIDGETS, type LibraryKind } from './libraryLayouts'
import { defaultLayout, resolveLayout } from './parts/WidgetGrid'

const KINDS: LibraryKind[] = ['knowledge', 'papers', 'figures']
const at = (kind: LibraryKind) => Object.fromEntries(defaultLayout(LIBRARY_WIDGETS[kind]).map((p) => [p.id, [p.x, p.y, p.w, p.h]]))

describe('library home widgets (12/6)', () => {
  it('lists exactly the widget ids the settings contract knows', () => {
    for (const kind of KINDS) expect(LIBRARY_WIDGETS[kind].map((w) => w.id).sort()).toEqual([...LAYOUT_WIDGETS[kind]].sort())
  })
  it('keeps the order of the old screens in the default layouts', () => {
    expect(at('knowledge')).toEqual({ find: [0, 0, 4, 1], recent: [0, 1, 4, 4], check: [0, 5, 2, 2], stats: [2, 5, 2, 3] })
    expect(at('papers')).toEqual({ find: [0, 0, 4, 1], opened: [0, 1, 2, 4], recommend: [2, 1, 2, 4], check: [0, 5, 2, 2], stats: [2, 5, 2, 3] })
    expect(at('figures')).toEqual({ find: [0, 0, 4, 1], recent: [0, 1, 4, 3], check: [0, 4, 2, 2], stats: [2, 4, 2, 3] })
  })
  it('stores default layouts that pass the strict contract and read back unchanged', () => {
    for (const kind of KINDS) {
      const list = defaultLayout(LIBRARY_WIDGETS[kind])
      expect(UiSettings.safeParse({ ...DEFAULT_UI, layouts: { [kind]: list } }).success).toBe(true)
      expect(normalizeLayout(kind, list)).toEqual(list)
    }
  })
  it('drops stored widgets this screen does not know and grows ones below the minimum', () => {
    const stored = [{ id: 'future', x: 0, y: 0, w: 2, h: 2 }, { id: 'check', x: 0, y: 0, w: 1, h: 1 }]
    expect(resolveLayout(LIBRARY_WIDGETS.figures, stored)).toEqual([{ id: 'check', x: 0, y: 0, w: 1, h: 2 }])
  })
  it('keeps the size minimum within the default size and lets only the search box spill', () => {
    for (const kind of KINDS) for (const w of LIBRARY_WIDGETS[kind]) {
      expect(w.min.w <= w.size.w && w.min.h <= w.size.h).toBe(true)
      expect(!!w.spill).toBe(w.id === 'find')
    }
  })
})
