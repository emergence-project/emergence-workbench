import { describe, expect, it } from 'vitest'
import { DEFAULT_UI, LAYOUT_WIDGETS, normalizeLayout } from '@rw/core'
import { UiSettings } from '@rw/core/contract/settings'
import { PROJECT_WIDGETS, projectDefs } from './projectLayout'
import { defaultLayout, resolveLayout } from './parts/WidgetGrid'

const render = () => null
const renders = { intro: render, work: render, todo: render, topics: render, notes: render, records: render, reviews: render, outputs: render }

describe('project home widgets (12/6 split of work into to-check and to-do)', () => {
  it('lists the widget ids the settings contract knows, with flows coming from the plugin', () => {
    expect([...PROJECT_WIDGETS.map((w) => w.id), 'flows'].sort()).toEqual([...LAYOUT_WIDGETS.project].sort())
  })
  it('stacks full-width intro, to-do and to-check side by side, then full-width topics and notes in 4 columns', () => {
    expect(defaultLayout(PROJECT_WIDGETS)).toEqual([
      { id: 'intro', x: 0, y: 0, w: 4, h: 2 },
      { id: 'work', x: 2, y: 2, w: 2, h: 2 },
      { id: 'todo', x: 0, y: 2, w: 2, h: 2 },
      { id: 'topics', x: 0, y: 4, w: 4, h: 3 },
      { id: 'notes', x: 0, y: 7, w: 4, h: 3 },
    ])
  })
  it('puts to-do beside the intro and to-check beside topics in the wide 5-column layout, notes full width below', () => {
    expect(defaultLayout(PROJECT_WIDGETS, 5)).toEqual([
      { id: 'intro', x: 0, y: 0, w: 3, h: 2 },
      { id: 'work', x: 3, y: 2, w: 2, h: 3 },
      { id: 'todo', x: 3, y: 0, w: 2, h: 2 },
      { id: 'topics', x: 0, y: 2, w: 3, h: 3 },
      { id: 'notes', x: 0, y: 5, w: 5, h: 3 },
    ])
  })
  it('stores both default layouts so they pass the strict contract and read back unchanged', () => {
    const list = defaultLayout(PROJECT_WIDGETS), wide = defaultLayout(PROJECT_WIDGETS, 5)
    expect(UiSettings.safeParse({ ...DEFAULT_UI, layouts: { project: list, projectWide: wide } }).success).toBe(true)
    expect(normalizeLayout('project', list)).toEqual(list)
    expect(normalizeLayout('projectWide', wide)).toEqual(wide)
    // 5칸 배치는 4칸 자리로 저장할 수 없다
    expect(UiSettings.safeParse({ ...DEFAULT_UI, layouts: { project: wide } }).success).toBe(false)
  })
  it('keeps a 5-column widget inside 4 columns when a wide layout is read as a 4-column one', () => {
    expect(resolveLayout(PROJECT_WIDGETS, [{ id: 'notes', x: 0, y: 0, w: 5, h: 3 }])).toEqual([{ id: 'notes', x: 0, y: 0, w: 4, h: 3 }])
  })
  it('keeps a saved layout from before the split as it was: work keeps its place and to-do stays hidden', () => {
    const old = [{ id: 'intro', x: 0, y: 0, w: 3, h: 2 }, { id: 'work', x: 3, y: 0, w: 1, h: 5 }, { id: 'future', x: 0, y: 2, w: 1, h: 1 }]
    expect(resolveLayout(PROJECT_WIDGETS, old)).toEqual([{ id: 'intro', x: 0, y: 0, w: 3, h: 2 }, { id: 'work', x: 3, y: 0, w: 1, h: 5 }])
  })
  it('places plugin widgets right after records in the add list', () => {
    const flows = { id: 'flows', title: 'Flows', desc: '', ui: 'flows', size: { w: 1, h: 2 }, min: { w: 1, h: 2 }, render }
    expect(projectDefs(renders, [flows]).map((d) => d.id)).toEqual(['intro', 'work', 'todo', 'topics', 'notes', 'records', 'flows', 'reviews', 'outputs'])
  })
})
