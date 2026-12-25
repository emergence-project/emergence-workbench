import { describe, expect, it } from 'vitest'
import { addWidget, foldLayout, knownOf, normalizeKnown, patchKnown, LAYOUT_KINDS, LAYOUT_WIDGETS, patchLayouts, withLayout, gridColsFor, layoutOrder, moveWidget, normalizeLayout, normalizeLayouts, nudgeWidget, removeWidget, resizeWidget, settle, type WidgetPlace } from './home-layout'
import { DEFAULT_UI, normalizeUi } from './ui-settings'
import { UiSettings } from './contract/settings'

// 프로젝트 첫 화면의 기본 배치와 같은 모양
const base: WidgetPlace[] = [
  { id: 'intro', x: 0, y: 0, w: 3, h: 2 },
  { id: 'work', x: 3, y: 0, w: 1, h: 5 },
  { id: 'topics', x: 0, y: 2, w: 3, h: 3 },
  { id: 'notes', x: 0, y: 5, w: 4, h: 3 },
]
const at = (list: WidgetPlace[]) => Object.fromEntries(list.map((p) => [p.id, [p.x, p.y, p.w, p.h]]))

describe('settle (vertical compaction)', () => {
  it('pulls widgets up so no gap stays above them', () => {
    expect(at(settle([{ id: 'a', x: 0, y: 4, w: 2, h: 1 }, { id: 'b', x: 2, y: 9, w: 2, h: 2 }]))).toEqual({ a: [0, 0, 2, 1], b: [2, 0, 2, 2] })
  })
  it('pushes overlapping widgets down below each other', () => {
    expect(at(settle([{ id: 'a', x: 0, y: 0, w: 4, h: 2 }, { id: 'b', x: 1, y: 1, w: 2, h: 1 }]))).toEqual({ a: [0, 0, 4, 2], b: [1, 2, 2, 1] })
  })
  it('keeps a settled layout as it is', () => {
    expect(settle(base)).toEqual(base)
  })
})

describe('moveWidget', () => {
  it('pushes the widgets it lands on down', () => {
    const next = moveWidget(base, 'notes', 0, 0)
    expect(at(next)).toEqual({ notes: [0, 0, 4, 3], intro: [0, 3, 3, 2], work: [3, 3, 1, 5], topics: [0, 5, 3, 3] })
  })
  it('swaps with a widget below once moved past it, and snaps back up when nothing is in the way', () => {
    expect(at(moveWidget(base, 'intro', 0, 3))).toMatchObject({ topics: [0, 0, 3, 3], intro: [0, 3, 3, 2] })
    expect(at(moveWidget(base, 'intro', 0, 1))).toMatchObject({ intro: [0, 0, 3, 2], topics: [0, 2, 3, 3] })
  })
  it('keeps widgets inside the 4 columns', () => {
    expect(at(moveWidget(base, 'topics', 3, 2))).toMatchObject({ topics: [1, 2, 3, 3], work: [3, 5, 1, 5] })
    expect(at(moveWidget(base, 'work', -2, 0)).work).toEqual([0, 0, 1, 5])
  })
})

describe('resizeWidget', () => {
  it('snaps to whole cells and pushes neighbours down', () => {
    const next = resizeWidget(base, 'intro', 4.2, 2)
    expect(at(next)).toMatchObject({ intro: [0, 0, 4, 2], work: [3, 2, 1, 5] })
  })
  it('cannot shrink below the minimum size or past the right edge or 12 rows', () => {
    expect(at(resizeWidget(base, 'topics', 1, 1, { w: 2, h: 3 })).topics).toEqual([0, 2, 2, 3])
    expect(at(resizeWidget(base, 'work', 3, 20)).work).toEqual([3, 0, 1, 12])
  })
})

describe('nudge, add, remove', () => {
  it('moves one step down past the widget below', () => {
    expect(layoutOrder(nudgeWidget(base, 'intro', 1)).map((p) => p.id)).toEqual(['topics', 'work', 'intro', 'notes'])
    expect(nudgeWidget(base, 'intro', -1)).toEqual(base)
  })
  it('adds at the bottom and closes the gap on remove', () => {
    const added = addWidget(base, { id: 'flows', x: 0, y: 0, w: 1, h: 2 })
    expect(at(added).flows).toEqual([0, 8, 1, 2])
    expect(at(removeWidget(base, 'topics'))).toMatchObject({ notes: [0, 5, 4, 3] })
    expect(at(removeWidget(base, 'intro'))).toMatchObject({ topics: [0, 0, 3, 3], notes: [0, 5, 4, 3] })
  })
})

describe('foldLayout', () => {
  it('stacks every widget in layout order on one column, keeping heights', () => {
    expect(foldLayout(base, 1).map((p) => [p.id, p.y, p.w, p.h])).toEqual([['intro', 0, 1, 2], ['work', 2, 1, 5], ['topics', 7, 1, 3], ['notes', 10, 1, 3]])
  })
  it('on two columns puts two narrow widgets side by side and the rest full width', () => {
    const list: WidgetPlace[] = [...base, { id: 'flows', x: 0, y: 8, w: 1, h: 2 }, { id: 'reviews', x: 1, y: 8, w: 2, h: 3 }]
    expect(at(foldLayout(list, 2))).toEqual({ intro: [0, 0, 2, 2], work: [0, 2, 2, 5], topics: [0, 7, 2, 3], notes: [0, 10, 2, 3], flows: [0, 13, 1, 2], reviews: [1, 13, 1, 3] })
  })
  it('keeps the layout on four columns and picks the columns from the width', () => {
    expect(foldLayout(base, 4)).toEqual(base)
    expect([gridColsFor(900), gridColsFor(700), gridColsFor(380)]).toEqual([4, 2, 1])
    // 넓은 본문은 5칸 배치가 있는 화면만 5칸 (12/6)
    expect([gridColsFor(1043), gridColsFor(1043, true), gridColsFor(963, true), gridColsFor(964, true), gridColsFor(700, true)]).toEqual([4, 5, 4, 5, 2])
  })
})

describe('reading stored layouts', () => {
  it('drops widgets an older version does not know, and repeated ids', () => {
    expect(normalizeLayout('project', [{ id: 'future', x: 0, y: 0, w: 2, h: 2 }, { id: 'intro', x: 0, y: 2, w: 3, h: 2 }, { id: 'intro', x: 0, y: 4, w: 1, h: 1 }]))
      .toEqual([{ id: 'intro', x: 0, y: 0, w: 3, h: 2 }])
  })
  it('pulls out-of-grid places inside and drops unknown options', () => {
    expect(normalizeLayout('project', [{ id: 'notes', x: 3, y: -1, w: 9, h: 40, period: 'month', amount: 7, view: 'grid' }]))
      .toEqual([{ id: 'notes', x: 0, y: 0, w: 4, h: 12, period: 'month' }])
    expect(normalizeLayout('project', [{ id: 'notes', x: '0', y: 0, w: 1, h: 1 }])).toEqual([])
    expect(normalizeLayout('project', 'x')).toBeUndefined()
  })
  it('drops unknown screen kinds', () => {
    expect(normalizeLayouts({ future: [], project: [{ id: 'work', x: 0, y: 0, w: 1, h: 2, amount: 'fit' }] })).toEqual({ project: [{ id: 'work', x: 0, y: 0, w: 1, h: 2, amount: 'fit' }] })
    expect(normalizeLayouts({ future: [] })).toBeUndefined()
  })
  it('knows the to-do widget of the project home and keeps work in its saved place (12/6)', () => {
    expect(normalizeLayout('project', [{ id: 'work', x: 3, y: 0, w: 1, h: 5 }, { id: 'todo', x: 3, y: 5, w: 1, h: 2 }, { id: 'todo', x: 0, y: 0, w: 1, h: 1 }]))
      .toEqual([{ id: 'work', x: 3, y: 0, w: 1, h: 5 }, { id: 'todo', x: 3, y: 5, w: 1, h: 2 }])
  })
  it('reads the library home kinds and drops ids of another kind (12/6)', () => {
    expect(LAYOUT_KINDS).toEqual(['project', 'projectWide', 'knowledge', 'papers', 'figures', 'home'])
    expect(normalizeLayout('knowledge', [{ id: 'find', x: 0, y: 0, w: 4, h: 1 }, { id: 'intro', x: 0, y: 1, w: 3, h: 2 }, { id: 'map', x: 0, y: 1, w: 2, h: 3 }]))
      .toEqual([{ id: 'find', x: 0, y: 0, w: 4, h: 1 }, { id: 'map', x: 0, y: 1, w: 2, h: 3 }])
    expect(normalizeLayout('papers', [{ id: 'recent', x: 0, y: 0, w: 2, h: 3 }, { id: 'opened', x: 0, y: 0, w: 2, h: 3, period: 'week', amount: 6, view: 'list' }]))
      .toEqual([{ id: 'opened', x: 0, y: 0, w: 2, h: 3, period: 'week', amount: 6, view: 'list' }])
    expect(normalizeLayout('figures', [{ id: 'opened', x: 0, y: 0, w: 2, h: 3 }, { id: 'unused', x: 2, y: 4, w: 2, h: 3 }])).toEqual([{ id: 'unused', x: 2, y: 0, w: 2, h: 3 }])
    expect(Object.keys(normalizeLayouts({ knowledge: [], papers: [], figures: [], future: [] }) ?? {})).toEqual(['knowledge', 'papers', 'figures'])
  })
  it('reads the app home kind and drops ids it does not know (12/6)', () => {
    expect(normalizeLayout('home', [{ id: 'projects', x: 0, y: 0, w: 4, h: 4 }, { id: 'find', x: 0, y: 4, w: 4, h: 1 }, { id: 'future', x: 0, y: 4, w: 2, h: 2 }, { id: 'notes', x: 0, y: 6, w: 3, h: 3, period: 'week', amount: 12 }]))
      .toEqual([{ id: 'projects', x: 0, y: 0, w: 4, h: 4 }, { id: 'notes', x: 0, y: 4, w: 3, h: 3, period: 'week', amount: 12 }])
    expect(normalizeLayouts({ home: [] })).toEqual({ home: [] })
    expect(withLayout({ home: [] }, 'project', undefined)).toEqual({ home: [] })
  })
  it('replaces one kind and keeps the others (withLayout)', () => {
    const knowledge = [{ id: 'find', x: 0, y: 0, w: 4, h: 1 }]
    const both = withLayout(normalizeLayouts({ project: base }), 'knowledge', knowledge)
    expect(both).toEqual({ project: base, knowledge })
    expect(withLayout(both, 'project', undefined)).toEqual({ knowledge })
    expect(withLayout(both, 'knowledge', [{ id: 'intro', x: 0, y: 0, w: 1, h: 1 }])).toEqual({ project: base, knowledge: [] })
    expect(withLayout(undefined, 'figures', undefined)).toEqual({})
  })
})

describe('layouts in UI settings', () => {
  it('has no layouts by default and replaces the whole map on change', () => {
    expect(DEFAULT_UI.layouts).toBeUndefined()
    const saved = normalizeUi({ layouts: { project: base } })
    expect(saved.layouts?.project).toEqual(base)
    expect(normalizeUi({ theme: 'dark' }, saved).layouts).toEqual(saved.layouts)
    expect(normalizeUi({ layouts: {} }, saved).layouts).toBeUndefined()
    expect('layouts' in normalizeUi({ layouts: null }, saved)).toBe(false)
  })
  it('changes only the kinds in layoutPatch and keeps the rest (12/7: a save must not wipe other screens)', () => {
    const knowledge = [{ id: 'find', x: 0, y: 0, w: 4, h: 1 }]
    const home = [{ id: 'projects', x: 0, y: 0, w: 4, h: 3 }]
    const saved = normalizeUi({ layouts: { project: base, knowledge, home } })
    // another window changed home; this window, which never read the settings, saves only project
    const moved = [{ id: 'intro', x: 0, y: 0, w: 2, h: 2 }]
    const next = normalizeUi({ layoutPatch: { project: moved } }, saved)
    expect(next.layouts).toEqual({ project: moved, knowledge, home })
    // null sets one kind back to its default and leaves the others
    expect(normalizeUi({ layoutPatch: { knowledge: null } }, next).layouts).toEqual({ project: moved, home })
    expect('layouts' in normalizeUi({ layoutPatch: { project: null } }, normalizeUi({ layouts: { project: base } }))).toBe(false)
    // unknown kinds, bad values and other settings do not touch the layouts
    expect(normalizeUi({ layoutPatch: { future: [], home: 'x' }, theme: 'dark' }, saved).layouts).toEqual(saved.layouts)
    expect(normalizeUi({ layoutPatch: null }, saved).layouts).toEqual(saved.layouts)
    expect('layoutPatch' in normalizeUi({ layoutPatch: { project: moved } })).toBe(false)
  })
  it('merges a patch into stored layouts by kind (patchLayouts)', () => {
    expect(patchLayouts(undefined, { home: [] })).toEqual({ home: [] })
    expect(patchLayouts({ home: [] }, { home: null })).toBeUndefined()
    expect(patchLayouts({ home: [] }, undefined)).toEqual({ home: [] })
    expect(patchLayouts(normalizeLayouts({ project: base }), { projectWide: [{ id: 'intro', x: 3, y: 0, w: 2, h: 2 }] })).toEqual({ project: base, projectWide: [{ id: 'intro', x: 3, y: 0, w: 2, h: 2 }] })
  })
  it('passes the strict contract, which rejects unknown ids, bad bounds and options', () => {
    const ok = { ...DEFAULT_UI, layouts: { project: [{ id: 'notes', x: 0, y: 5, w: 4, h: 3, period: 'week', amount: 12, view: 'list' }] } }
    expect(UiSettings.safeParse(ok).success).toBe(true)
    expect(UiSettings.safeParse(DEFAULT_UI).success).toBe(true)
    const bad = (p: object) => UiSettings.safeParse({ ...DEFAULT_UI, layouts: { project: [{ id: 'notes', x: 0, y: 0, w: 1, h: 1, ...p }] } }).success
    expect([bad({ id: 'future' }), bad({ x: 2, w: 3 }), bad({ w: 0 }), bad({ h: 13 }), bad({ period: 'year' }), bad({ amount: 7 }), bad({ view: 'grid' }), bad({ x: 0.5 })]).toEqual([false, false, false, false, false, false, false, false])
    expect(UiSettings.safeParse({ ...DEFAULT_UI, layouts: { future: [] } }).success).toBe(false)
    // 할 일 (12/6 작업을 확인할 것 work · 할 일 todo 둘로)
    expect(UiSettings.safeParse({ ...DEFAULT_UI, layouts: { project: [{ id: 'work', x: 3, y: 0, w: 1, h: 3 }, { id: 'todo', x: 3, y: 3, w: 1, h: 2 }] } }).success).toBe(true)
    expect(UiSettings.safeParse({ ...DEFAULT_UI, layouts: { home: [{ id: 'todo', x: 0, y: 0, w: 1, h: 1 }] } }).success).toBe(false)
    // 앱 홈 (12/6): 제 위젯 id만
    expect(UiSettings.safeParse({ ...DEFAULT_UI, layouts: { home: [] } }).success).toBe(true)
    expect(UiSettings.safeParse({ ...DEFAULT_UI, layouts: { home: [{ id: 'find', x: 0, y: 0, w: 1, h: 1 }] } }).success).toBe(false)
    // 라이브러리 첫 화면 (12/6): 종류마다 제 위젯 id만
    for (const kind of LAYOUT_KINDS) {
      const all = LAYOUT_WIDGETS[kind].map((id, i) => ({ id, x: 0, y: i, w: 1, h: 1 }))
      expect(UiSettings.safeParse({ ...DEFAULT_UI, layouts: { [kind]: all } }).success).toBe(true)
    }
    expect(UiSettings.safeParse({ ...DEFAULT_UI, layouts: { knowledge: [{ id: 'notes', x: 0, y: 0, w: 1, h: 1 }] } }).success).toBe(false)
    expect(UiSettings.safeParse({ ...DEFAULT_UI, layouts: { figures: [{ id: 'opened', x: 0, y: 0, w: 1, h: 1 }] } }).success).toBe(false)
    expect(UiSettings.safeParse({ ...DEFAULT_UI, layouts: { project: [{ id: 'work', x: 0, y: 0, w: 1, h: 1 }, { id: 'work', x: 1, y: 0, w: 1, h: 1 }] } }).success).toBe(false)
  })
})

describe('wide 5-column project layout (12/6)', () => {
  const wide: WidgetPlace[] = [
    { id: 'intro', x: 0, y: 0, w: 3, h: 2 }, { id: 'todo', x: 3, y: 0, w: 2, h: 2 },
    { id: 'topics', x: 0, y: 2, w: 3, h: 3 }, { id: 'work', x: 3, y: 2, w: 2, h: 3 }, { id: 'notes', x: 0, y: 5, w: 5, h: 3 },
  ]
  it('reads up to five columns for projectWide and four for project', () => {
    expect(normalizeLayout('projectWide', wide)).toEqual(wide)
    // 4칸으로 읽으면 칸 밖 위젯을 안으로 당기고(겹치면 아래로 밀림) 5칸 폭은 4칸으로 줄인다
    const four = normalizeLayout('project', wide)!
    expect(four.every((p) => p.x + p.w <= 4)).toBe(true)
    expect(four.find((p) => p.id === 'notes')!.w).toBe(4)
  })
  it('moves and resizes inside five columns', () => {
    expect(at(moveWidget(wide, 'todo', 9, 0, 5)).todo).toEqual([3, 0, 2, 2])
    expect(at(resizeWidget(wide, 'intro', 9, 2, undefined, 5)).intro).toEqual([0, 0, 5, 2])
    expect(at(resizeWidget(wide, 'intro', 9, 2)).intro).toEqual([0, 0, 4, 2])
  })
  it('folds a five-column layout to two and one columns and keeps it on five', () => {
    expect(foldLayout(wide, 5, 5)).toEqual(wide)
    expect(at(foldLayout(wide, 2, 5))).toEqual({ intro: [0, 0, 2, 2], todo: [0, 2, 2, 2], topics: [0, 4, 2, 3], work: [0, 7, 2, 3], notes: [0, 10, 2, 3] })
    expect(foldLayout(wide, 1, 5).map((p) => p.id)).toEqual(['intro', 'todo', 'topics', 'work', 'notes'])
  })
})

describe('known widgets of a saved layout (12/8)', () => {
  it('reads an old layout without a list as knowing everything but to-do and results to judge on the project screens', () => {
    expect(knownOf('project', undefined)).not.toContain('todo')
    expect(knownOf('projectWide', undefined)).not.toContain('judge')
    expect(knownOf('project', undefined)).toContain('work')
    expect(knownOf('home', undefined)).toEqual([...LAYOUT_WIDGETS.home])
  })
  it('writes the full list when a layout is saved and drops it on reset, through normalizeUi', () => {
    const saved = normalizeUi({ layoutPatch: { project: [{ id: 'intro', x: 0, y: 0, w: 4, h: 2 }] } }, DEFAULT_UI)
    expect(saved.layoutKnown).toEqual({ project: [...LAYOUT_WIDGETS.project] })
    expect(UiSettings.safeParse(saved).success).toBe(true)
    const reset = normalizeUi({ layoutPatch: { project: null } }, saved)
    expect(reset.layoutKnown).toBeUndefined()
  })
  it('drops unknown kinds and ids when reading a stored list', () => {
    expect(normalizeKnown({ project: ['todo', 'nope', 3], nope: ['x'] })).toEqual({ project: ['todo'] })
    expect(normalizeKnown('x')).toBeUndefined()
    expect(patchKnown({ home: ['notes'] }, { project: [] })).toEqual({ home: ['notes'], project: [...LAYOUT_WIDGETS.project] })
  })
})
