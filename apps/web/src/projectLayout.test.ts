import { describe, expect, it } from 'vitest'
import { DEFAULT_UI, knownOf, LAYOUT_WIDGETS, normalizeLayout } from '@rw/core'
import { UiSettings } from '@rw/core/contract/settings'
import { PROJECT_WIDGETS, projectDefs } from './projectLayout'
import { defaultLayout, resolveLayout } from './parts/WidgetGrid'

const render = () => null
const renders = { intro: render, judge: render, work: render, todo: render, topics: render, notes: render, records: render, reviews: render, outputs: render }

describe('project home widgets (12/6 split of work into to-check and to-do)', () => {
  it('lists the widget ids the settings contract knows, with flows coming from the plugin', () => {
    expect([...PROJECT_WIDGETS.map((w) => w.id), 'flows'].sort()).toEqual([...LAYOUT_WIDGETS.project].sort())
  })
  it('puts results to judge beside the intro, to-do and to-check side by side below, then full-width topics and notes in 4 columns', () => {
    expect(defaultLayout(PROJECT_WIDGETS)).toEqual([
      { id: 'intro', x: 0, y: 0, w: 2, h: 2 },
      { id: 'judge', x: 2, y: 0, w: 2, h: 2 },
      { id: 'work', x: 2, y: 2, w: 2, h: 2 },
      { id: 'todo', x: 0, y: 2, w: 2, h: 2 },
      { id: 'topics', x: 0, y: 4, w: 4, h: 3 },
      { id: 'notes', x: 0, y: 7, w: 4, h: 3 },
    ])
  })
  it('puts results to judge beside the intro, to-do and to-check beside topics in the wide 5-column layout, notes full width below', () => {
    expect(defaultLayout(PROJECT_WIDGETS, 5)).toEqual([
      { id: 'intro', x: 0, y: 0, w: 3, h: 2 },
      { id: 'judge', x: 3, y: 0, w: 2, h: 2 },
      { id: 'work', x: 3, y: 4, w: 2, h: 2 },
      { id: 'todo', x: 3, y: 2, w: 2, h: 2 },
      { id: 'topics', x: 0, y: 2, w: 3, h: 4 },
      { id: 'notes', x: 0, y: 6, w: 5, h: 3 },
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
    expect(projectDefs(renders, [flows]).map((d) => d.id)).toEqual(['intro', 'judge', 'work', 'todo', 'topics', 'notes', 'records', 'flows', 'reviews', 'outputs'])
  })
})

describe('widgets added after a layout was saved (12/8 feedback 「할 일 위젯」)', () => {
  // 나누기 전(12/6 전)에 저장한 4칸 배치: 할 일이 없고, 사용자가 노트를 뺐다
  const old = [
    { id: 'intro', x: 0, y: 0, w: 4, h: 2 },
    { id: 'work', x: 0, y: 2, w: 4, h: 2 },
    { id: 'topics', x: 0, y: 4, w: 4, h: 3 },
  ]
  const overlap = (l: { x: number; y: number; w: number; h: number }[]) => l.some((a, i) => l.some((b, j) => i < j && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h))
  it('adds to-do at its default place to an old layout saved without a known list, and keeps the removed notes hidden', () => {
    const got = resolveLayout(PROJECT_WIDGETS, old, 4, knownOf('project', undefined))
    expect(got.find((p) => p.id === 'todo')).toEqual({ id: 'todo', x: 0, y: 2, w: 2, h: 2 })
    expect(got.some((p) => p.id === 'notes')).toBe(false)
    expect(overlap(got)).toBe(false)
  })
  it('keeps to-do hidden once a layout saved knowing it leaves it out', () => {
    const known = knownOf('project', { project: [...LAYOUT_WIDGETS.project] })
    expect(resolveLayout(PROJECT_WIDGETS, old, 4, known).some((p) => p.id === 'todo')).toBe(false)
  })
  it('leaves the layout as stored without a known list (other screens)', () => {
    expect(resolveLayout(PROJECT_WIDGETS, old, 4).map((p) => p.id)).toEqual(['intro', 'work', 'topics'])
  })
  it('adds to-do in the wide 5-column layout too', () => {
    const wide = [{ id: 'intro', x: 0, y: 0, w: 5, h: 2 }, { id: 'topics', x: 0, y: 2, w: 5, h: 3 }]
    const got = resolveLayout(PROJECT_WIDGETS, wide, 5, knownOf('projectWide', undefined))
    expect(got.find((p) => p.id === 'todo')).toBeTruthy()
    expect(got.some((p) => p.id === 'work')).toBe(false)
    expect(overlap(got)).toBe(false)
  })
  // 명세 114 C9: 12/23 전의 기본 배치를 그대로 저장한 사용자
  const before = (cols: 4 | 5) => cols === 4
    ? [{ id: 'intro', x: 0, y: 0, w: 4, h: 2 }, { id: 'todo', x: 0, y: 2, w: 2, h: 2 }, { id: 'work', x: 2, y: 2, w: 2, h: 2 }, { id: 'topics', x: 0, y: 4, w: 4, h: 3 }, { id: 'notes', x: 0, y: 7, w: 4, h: 3 }]
    : [{ id: 'intro', x: 0, y: 0, w: 3, h: 2 }, { id: 'todo', x: 3, y: 0, w: 2, h: 2 }, { id: 'work', x: 3, y: 2, w: 2, h: 3 }, { id: 'topics', x: 0, y: 2, w: 3, h: 3 }, { id: 'notes', x: 0, y: 5, w: 5, h: 3 }]
  const known = LAYOUT_WIDGETS.project.filter((id) => id !== 'judge')
  it('adds results to judge under a full-width intro as one full row, keeping the intro on top', () => {
    const got = resolveLayout(PROJECT_WIDGETS, before(4), 4, known)
    expect(got.find((p) => p.id === 'judge')).toEqual({ id: 'judge', x: 0, y: 2, w: 4, h: 2 })
    expect(got.find((p) => p.id === 'intro')).toEqual(before(4)[0])
  })
  it('adds results to judge at its default place when that does not touch the intro', () => {
    expect(resolveLayout(PROJECT_WIDGETS, before(5), 5, known).find((p) => p.id === 'judge')).toEqual({ id: 'judge', x: 3, y: 0, w: 2, h: 2 })
  })
  it.each([4, 5] as const)('keeps the size of every saved widget in %i columns', (cols) => {
    const got = resolveLayout(PROJECT_WIDGETS, before(cols), cols, known)
    for (const p of before(cols)) expect(got.find((q) => q.id === p.id)).toMatchObject({ w: p.w, h: p.h })
    expect(got.find((p) => p.id === 'intro')).toMatchObject({ x: 0, y: 0 })
    expect(overlap(got)).toBe(false)
  })
})
