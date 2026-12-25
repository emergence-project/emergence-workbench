import { describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import { AutosaveGroup } from './autosave'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Workspace, closeWorkspaceTab, fileTabDirs, homeShown, leaveHome, moveTab, applyWorkspaceOpenRequest, hasVisibleManuscriptEditor, manuscriptPdfTab, openRoute, pairRoutePdf, retargetNoteTabs, routePdf, showBeside, tabKey, toggleSplit, workspaceVisibility, type Layout, type Tab } from './Workspace'
import { changeLayout, restoreLayout } from './workspaceLayout'
import { dropWorkspaceTabs } from './workspaceTabs'
import type { ManuscriptInfo } from './api'

const layout = (): Layout => ({
  panes: [
    { tabs: [{ k: 'part', file: 'a.tex' }, { k: 'part', file: 'b.tex' }], active: 'part:a.tex' },
    { tabs: [{ k: 'mspdf' }, { k: 'mspdf', ms: 'b' }], active: 'mspdf' },
  ], focus: 0, split: true, ctx: false, frac: 0.5, ctxWidth: 300,
})
const msOfFile = (file: string) => ({ 'a.tex': '', 'b.tex': 'b' })[file]

describe('the right sidebar of a project when the window was narrow', () => {
  const close = (l: Layout) => (l.ctx ? { ...l, ctx: false } : l)
  it('stays open for the wide window when the phone width closes its own', () => {
    let s = { layout: { ...layout(), ctx: true }, phoneCtx: false }
    s = changeLayout(s, close, true)
    expect(s).toMatchObject({ layout: { ctx: true }, phoneCtx: false })
    s = changeLayout(s, (l) => ({ ...l, ctx: !l.ctx, focus: 1 }), true)
    expect(s).toMatchObject({ layout: { ctx: true, focus: 1 }, phoneCtx: true })
    expect(changeLayout(s, close, true)).toMatchObject({ layout: { ctx: true }, phoneCtx: false })
  })
  it('is the remembered one in the wide window', () => {
    const s = { layout: { ...layout(), ctx: true }, phoneCtx: false }
    expect(changeLayout(s, close, false).layout.ctx).toBe(false)
    expect(changeLayout(s, (l) => l, false)).toBe(s)
  })
})

describe('folder names on file tabs with the same name', () => {
  const dirs = (...tabs: (string | Tab)[]) => Object.fromEntries(fileTabDirs(tabs.map((x) => (typeof x === 'string' ? { k: 'file', path: x } : x))))

  it('adds the folder only to files whose name is open more than once', () => {
    expect(dirs('a/note.md', 'b/note.md', 'c/other.md')).toEqual({ 'a/note.md': 'a', 'b/note.md': 'b' })
    expect(dirs('a/note.md', 'c/other.md')).toEqual({})
  })

  it('adds parent folders until the names differ', () => {
    expect(dirs('x/a/note.md', 'y/a/note.md', 'z/b/note.md')).toEqual({ 'x/a/note.md': 'x/a', 'y/a/note.md': 'y/a', 'z/b/note.md': 'z/b' })
    expect(dirs('a/note.md', 'x/a/note.md')).toEqual({ 'a/note.md': 'a', 'x/a/note.md': 'x/a' })
  })

  it('marks a file at the top of the repository with a slash', () => {
    expect(dirs('README.md', 'docs/README.md')).toEqual({ 'README.md': '/', 'docs/README.md': 'docs' })
  })

  it('ignores the same file open in both panes, and tabs that are not files', () => {
    expect(dirs('a/note.md', 'a/note.md', { k: 'part', file: 'b/note.md' })).toEqual({})
  })
})

describe('deleting a note', () => {
  it('closes the note and its PDF, and goes to the next open note', () => {
    const { layout: l, route } = dropWorkspaceTabs(layout(), ['part:a.tex', 'mspdf'], 'research')
    expect(l.panes[0]).toEqual({ tabs: [{ k: 'part', file: 'b.tex' }], active: 'part:b.tex' })
    expect(l.panes[1].tabs).toEqual([{ k: 'mspdf', ms: 'b' }])
    expect(route).toEqual({ page: 'part', rid: 'research', file: 'b.tex' })
  })
  it('stays on the screen when the deleted note was in the background', () => {
    expect(dropWorkspaceTabs(layout(), ['part:b.tex'], 'research').route).toBeNull()
  })
})

describe('opening notes from an address, sidebar or topic', () => {
  const cases: [[Tab, Tab], [Tab, Tab], [Tab, Tab]] = [
    [{ k: 'part', file: 'workbench/topics/t/proof/main.tex' }, manuscriptPdfTab('workbench/topics/t/proof/main.tex')],
    [{ k: 'part', file: 'workbench/notes/x/note.md' }, manuscriptPdfTab('workbench/notes/x/note.md')],
    [{ k: 'part', file: 'a.tex' }, manuscriptPdfTab('')],
  ]
  const key = (t: Tab) => t.k === 'part' ? `part:${t.file}` : ''
  /** 패널 나누기를 켠 빈 화면 (두 칸이 보인다) */
  const empty = (focus: 0 | 1): Layout => ({ ...layout(), panes: [{ tabs: [], active: null }, { tabs: [], active: null }], focus, showBothPanes: true })

  it('does not split a single visible pane to show a PDF (10/10 14:03)', () => {
    for (const [note, pdf] of cases) {
      // split은 켜져 있지만 오른쪽 칸이 비어 한 칸만 보이는 처음 화면: 상단바의 패널 나누기는 꺼짐
      const one: Layout = { ...empty(0), showBothPanes: false }
      expect(workspaceVisibility(one, note.k).shown).toEqual([0])
      const opened = pairRoutePdf(openRoute(one, note), note, pdf)
      expect(opened.panes[1].tabs).toEqual([])
      expect(workspaceVisibility(opened, note.k).shown).toEqual([0])
    }
  })

  it.each([0, 1] as const)('does not add a missing PDF with focus %s', (focus) => {
    for (const [note] of cases) {
      const opened = openRoute({ ...empty(focus), showBothPanes: false }, note)
      expect(opened.focus).toBe(0)
      expect(opened.panes[0]).toEqual({ tabs: [note], active: key(note) })
      expect(opened.panes[1]).toEqual({ tabs: [], active: null })
      expect(workspaceVisibility(opened, note.k).shown).toEqual([0])
      expect(workspaceVisibility(opened, note.k).visibleTabs).toEqual([note])
    }
  })

  it.each([0, 1] as const)('opens the note left and its PDF right whatever the focus (%s)', (focus) => {
    for (const [note, pdf] of cases) {
      const opened = openRoute(empty(focus), note, pdf)
      expect(opened.focus).toBe(0)
      expect(opened.panes[0].active).toBe(key(note))
      expect(opened.panes[1].tabs).toEqual([pdf])
      expect(workspaceVisibility(opened, note.k).visibleTabs).toEqual([note, pdf])
      expect(openRoute(opened, note, pdf)).toEqual(opened)
    }
  })

  it('keeps note left and PDF right after the PDF pane was clicked (10/7 버그)', () => {
    const [a, pdfA] = cases[1]
    const b: Tab = { k: 'part', file: 'workbench/notes/y/note.md' }
    const pdfB = manuscriptPdfTab('workbench/notes/y/note.md')
    const clicked = { ...openRoute(empty(0), a, pdfA), focus: 1 as const }
    const opened = openRoute(clicked, b, pdfB, { newTab: true })
    expect(opened.focus).toBe(0)
    expect(opened.panes[0]).toEqual({ tabs: [a, b], active: 'part:workbench/notes/y/note.md' })
    expect(opened.panes[1]).toEqual({ tabs: [pdfA, pdfB], active: 'mspdf:workbench/notes/y/note.md' })
    // 왼쪽 칸이 PDF를 보고 있었어도 PDF가 왼쪽에 들어가지 않는다
    const pdfLeft: Layout = { ...empty(1), panes: [{ tabs: [pdfA], active: 'mspdf:workbench/notes/x/note.md' }, { tabs: [], active: null }] }
    const fixed = openRoute(pdfLeft, b, pdfB)
    expect(fixed.panes[0]).toEqual({ tabs: [b], active: 'part:workbench/notes/y/note.md' })
    expect(fixed.panes[1]).toEqual({ tabs: [pdfA, pdfB], active: 'mspdf:workbench/notes/y/note.md' })
  })

  it('opens in the current tab instead of adding tabs (10/8 버그 "탭이 자꾸 늘어나")', () => {
    const [a, pdfA] = cases[1]
    const b: Tab = { k: 'part', file: 'workbench/notes/y/note.md' }
    const pdfB = manuscriptPdfTab('workbench/notes/y/note.md')
    const topic: Tab = { k: 'topic', tid: 't' }
    // 주제 → 노트 → 다른 노트: 탭은 하나, 바꿔 낸 노트의 PDF도 닫는다
    const one = openRoute(empty(0), topic)
    const two = pairRoutePdf(openRoute(one, a), a, pdfA)
    expect(two.panes[0]).toEqual({ tabs: [a], active: key(a) })
    expect(two.panes[1].tabs).toEqual([pdfA])
    // 노트 하나로 된 원고의 PDF만 닫는다 (App이 원고 목록에서 알려 준다)
    const ownPdfOf = (t: Tab) => (t.k === 'part' && t.file.startsWith('workbench/notes/') ? manuscriptPdfTab(t.file) : null)
    const three = pairRoutePdf(openRoute(two, b, null, { ownPdfOf }), b, pdfB)
    expect(three.panes[0]).toEqual({ tabs: [b], active: key(b) })
    expect(three.panes[1]).toEqual({ tabs: [pdfB], active: tabKey(pdfB) })
    // 원고의 장을 바꿔 내면 원고 PDF는 다른 장이 함께 쓰므로 남는다
    const ch1: Tab = { k: 'part', file: 'paper/ch1.tex' }
    const ch2: Tab = { k: 'part', file: 'paper/ch2.tex' }
    const msPdf = manuscriptPdfTab('')
    const withCh1 = pairRoutePdf(openRoute(empty(0), ch1), ch1, msPdf)
    const withCh2 = openRoute(withCh1, ch2, null, { ownPdfOf })
    expect(withCh2.panes[0].tabs).toEqual([ch2])
    expect(withCh2.panes[1].tabs).toEqual([msPdf])
    // 다른 화면도 같은 자리에서 바뀐다
    const back = openRoute(three, topic)
    expect(back.panes[0]).toEqual({ tabs: [topic], active: 'topic:t' })
    // 이미 열린 탭이면 그 탭으로 간다
    const both: Layout = { ...empty(0), panes: [{ tabs: [topic, a], active: key(a) }, { tabs: [], active: null }] }
    expect(openRoute(both, topic).panes[0]).toEqual({ tabs: [topic, a], active: 'topic:t' })
  })

  it('adds a tab only for ⌘/Ctrl+click, unsaved edits, or no current tab', () => {
    const [a] = cases[0]
    const b: Tab = { k: 'part', file: 'other.md' }
    const state: Layout = { ...empty(0), panes: [{ tabs: [a], active: key(a) }, { tabs: [], active: null }] }
    expect(openRoute(state, b, null, { newTab: true }).panes[0].tabs).toEqual([a, b])
    expect(openRoute(state, b, null, { keep: (k) => k === key(a) }).panes[0].tabs).toEqual([a, b])
    expect(openRoute(state, b).panes[0].tabs).toEqual([b])
    const none: Layout = { ...state, panes: [{ tabs: [a], active: null }, { tabs: [], active: null }] }
    expect(openRoute(none, b).panes[0].tabs).toEqual([a, b])
    // 논문은 노트를 가리지 않게 옆 칸에 열고, 옆 칸의 PDF 탭은 바꾸지 않는다
    const pdfTab = manuscriptPdfTab('proof')
    const writing: Layout = { ...state, panes: [{ tabs: [a], active: key(a) }, { tabs: [pdfTab], active: tabKey(pdfTab) }] }
    const paper = openRoute(writing, { k: 'paper', id: 'p' })
    expect(paper.panes[1].tabs).toEqual([pdfTab, { k: 'paper', id: 'p' }])
    expect(openRoute(paper, { k: 'paper', id: 'q' }).panes[1].tabs).toEqual([pdfTab, { k: 'paper', id: 'q' }])
  })

  it('moves a note tab opened again from the right pane to the left', () => {
    const [note, pdf] = cases[0]
    const state = empty(1)
    state.panes = [{ tabs: [{ k: 'part', file: 'a.tex' }], active: 'part:a.tex' }, { tabs: [note, { k: 'paper', id: 'p' }], active: 'paper:p' }]
    const opened = openRoute(state, note, pdf, { newTab: true })
    expect(opened.panes[0]).toEqual({ tabs: [{ k: 'part', file: 'a.tex' }, note], active: key(note) })
    // 오른쪽 칸의 논문은 가리지 않는다
    expect(opened.panes[1]).toEqual({ tabs: [{ k: 'paper', id: 'p' }], active: 'paper:p' })
  })

  it('leaves a note the user put in the right pane when its tab is clicked there', () => {
    const [note, pdf] = cases[1]
    const swapped: Layout = { ...empty(1), panes: [{ tabs: [pdf], active: tabKey(pdf) }, { tabs: [note], active: key(note) }] }
    expect(openRoute(swapped, note, pdf)).toBe(swapped)
    expect(openRoute({ ...swapped, focus: 0 }, note, pdf).focus).toBe(1)
  })

  it('keeps single-pane mode even when a PDF exists', () => {
    for (const [note, pdf] of cases) {
      const opened = openRoute({ ...empty(0), split: false }, note, pdf)
      expect(opened.split).toBe(false)
      expect(opened.panes[1].tabs).toEqual([])
    }
  })

  it('deselects a previous PDF while existence is unknown or missing, preserving tabs', () => {
    const state = layout()
    const opened = openRoute(state, cases[1][0])
    expect(opened.panes[1]).toEqual({ ...state.panes[1], active: null })
    const paired = pairRoutePdf(opened, ...cases[1])
    expect(paired.panes[1].tabs).toEqual([...state.panes[1].tabs, cases[1][1]])
    expect(workspaceVisibility(paired, 'part').visibleTabs).toContainEqual(cases[1][1])
  })

  it.each([0, 1] as const)('restores tabs but does not display an unrelated saved note with focus %s', (focus) => {
    const state = empty(focus)
    state.panes = [
      { tabs: [{ k: 'part', file: 'old.md' }], active: 'part:old.md' },
      { tabs: [{ k: 'paper', id: 'p' }], active: 'paper:p' },
    ]
    const restored = restoreLayout(state)
    expect(restored.panes.map((p) => p.tabs)).toEqual(state.panes.map((p) => p.tabs))
    const opened = openRoute(restored, cases[1][0])
    expect(opened.focus).toBe(0)
    expect(opened.panes[1].active).toBe('paper:p')
    expect(workspaceVisibility(opened, 'part').visibleTabs).toEqual([cases[1][0], { k: 'paper', id: 'p' }])
  })

  it('corrects a saved flipped layout: notes left, PDFs right (10/7 버그), and drops removed block-note tabs', () => {
    const [note, pdf] = cases[1]
    // 2026-10-27 전에 저장한 블록 노트 탭과 그 결과 PDF 탭
    const old = [{ k: 'block', bid: 'old' }, { k: 'pdf', bid: 'old' }] as unknown as Tab[]
    const saved: Layout = {
      ...empty(1),
      panes: [{ tabs: [pdf, { k: 'paper', id: 'p' }, old[1]!], active: tabKey(pdf) }, { tabs: [old[0]!, note], active: key(note) }],
    }
    const restored = restoreLayout(saved)
    expect(restored.focus).toBe(0)
    expect(restored.panes[0]).toEqual({ tabs: [{ k: 'paper', id: 'p' }, note], active: null })
    expect(restored.panes[1]).toEqual({ tabs: [pdf], active: null })
    const opened = openRoute(restored, note, pdf)
    expect(opened.panes[0].active).toBe(key(note))
    expect(opened.panes[1].active).toBe(tabKey(pdf))
  })

  it('keeps a comparison note on the right while no PDF exists, and moves it left when the PDF arrives', () => {
    const state = empty(0)
    state.panes[1] = { tabs: [{ k: 'part', file: 'compare.md' }], active: 'part:compare.md' }
    const opened = openRoute(state, cases[1][0])
    expect(opened.panes[1]).toEqual(state.panes[1])
    const paired = pairRoutePdf(opened, ...cases[1])
    expect(paired.panes[0].tabs).toEqual([cases[1][0], { k: 'part', file: 'compare.md' }])
    expect(paired.panes[0].active).toBe(key(cases[1][0]))
    expect(paired.panes[1]).toEqual({ tabs: [cases[1][1]], active: tabKey(cases[1][1]) })
  })

  it('ignores late PDF results after navigating, focusing a PDF or closing split', () => {
    const [note, pdf] = cases[1]
    const opened = openRoute(empty(0), note)
    const navigated = openRoute(opened, cases[0][0])
    expect(pairRoutePdf(navigated, note, pdf)).toBe(navigated)
    const single = toggleSplit({ ...opened, showBothPanes: true }, 'part')
    expect(pairRoutePdf(single, note, pdf)).toBe(single)
    const request = { route: { page: 'part', rid: 'sample', file: 'workbench/notes/x/note.md' } as const, tab: pdf }
    const pdfFocused = applyWorkspaceOpenRequest(opened, request.route, request)
    expect(pairRoutePdf(pdfFocused, note, pdf)).toBe(pdfFocused)
  })
})

describe('route PDF existence', () => {
  it('waits for manuscript metadata and matches main or part instead of defaulting to the first manuscript', async () => {
    let resolve!: (rows: ManuscriptInfo[]) => void
    const rapi = { manuscripts: vi.fn(() => new Promise<ManuscriptInfo[]>((r) => { resolve = r })) }
    const pending = routePdf({ k: 'part', file: 'note.md' }, rapi)
    const rows: ManuscriptInfo[] = [
      { key: '', main: 'main.tex', name: 'Paper', kind: 'paper', parts: [], hasPdf: true, pdfState: 'current' },
      { key: 'note.md', main: 'note.md', name: 'Note', kind: 'note', parts: [{ file: 'section.tex', id: 'section', title: 'Section', appendix: false }], hasPdf: true, pdfState: 'current' },
    ]
    resolve(rows)
    expect(await pending).toEqual(manuscriptPdfTab('note.md'))
    const loaded = { ...rapi, manuscripts: vi.fn().mockResolvedValue(rows) }
    expect(await routePdf({ k: 'part', file: 'section.tex' }, loaded)).toEqual(manuscriptPdfTab('note.md'))
    expect(await routePdf({ k: 'part', file: 'unknown.md' }, loaded)).toBeNull()
    expect(await routePdf({ k: 'part', file: 'main.tex' }, loaded)).toEqual(manuscriptPdfTab(''))
    rows[1]!.hasPdf = false
    expect(await routePdf({ k: 'part', file: 'note.md' }, loaded)).toBeNull()
  })
})

describe('opening a record at its PDF page', () => {
  it('waits until the section route is left, then focuses the existing result PDF without duplicating tabs', () => {
    const state = layout()
    const route = { page: 'part', rid: 'sample', file: 'b.tex' } as const
    const request = { route, tab: { k: 'mspdf', ms: 'b' } } as const
    expect(applyWorkspaceOpenRequest(state, { page: 'overview', rid: 'sample' }, request)).toBe(state)
    expect(applyWorkspaceOpenRequest(state, { ...route, file: 'a.tex' }, request)).toBe(state)
    const opened = applyWorkspaceOpenRequest(state, route, request)
    expect(opened.focus).toBe(1)
    expect(opened.panes[1].active).toBe('mspdf:b')
    expect(opened.panes[1].tabs).toEqual(state.panes[1].tabs)
    expect(workspaceVisibility(opened, route.page).visibleTabs).toContainEqual(request.tab)
  })
})

describe('visible manuscript compile action', () => {
  it('pairs only the active editor of the same manuscript, ignoring hidden editors', () => {
    const { visibleTabs } = workspaceVisibility(layout(), 'part')
    expect(hasVisibleManuscriptEditor(visibleTabs, '', msOfFile)).toBe(true)
    expect(hasVisibleManuscriptEditor(visibleTabs, 'b', msOfFile)).toBe(false)
    expect(hasVisibleManuscriptEditor(visibleTabs, '', () => undefined)).toBe(false)
  })

  it('keeps a standalone PDF action when its editor is hidden in the merged pane', () => {
    const state = layout()
    state.focus = 1
    const { shown, visibleTabs } = workspaceVisibility(toggleSplit(state, 'part'), 'part')
    expect(shown).toEqual([0])
    expect(visibleTabs).toEqual([{ k: 'mspdf' }])
    expect(hasVisibleManuscriptEditor(visibleTabs, '', msOfFile)).toBe(false)
  })

  it('does not poll or pair tabs obscured by a section screen, including during drag', () => {
    // 갈래 화면으로 가면 지금 패널의 선택이 풀린다 (Workspace의 주소 효과)
    const state = layout()
    state.panes[0].active = null
    expect(workspaceVisibility(state, 'overview').visibleTabs).toEqual([])
    expect(workspaceVisibility(state, 'overview', true).visibleTabs).toEqual([{ k: 'mspdf' }])
    state.focus = 1
    state.panes = [{ ...state.panes[0], active: 'part:a.tex' }, { ...state.panes[1], active: null }]
    expect(workspaceVisibility(state, 'overview', true).visibleTabs).toEqual([{ k: 'part', file: 'a.tex' }])
  })
})

describe('split button follows rendered panes', () => {
  it.each([true, false])('opens an empty right pane in one click when split is %s', (split) => {
    const state = layout()
    state.split = split
    state.panes[1] = { tabs: [], active: null }
    expect(workspaceVisibility(state, 'part').shown).toEqual([0])

    const opened = toggleSplit(state, 'part')
    expect(workspaceVisibility(opened, 'part').shown).toEqual([0, 1])
    expect(opened.panes).toEqual(state.panes)
    const closed = toggleSplit(opened, 'part')
    expect(workspaceVisibility(closed, 'part').shown).toEqual([0])
    expect(closed.split).toBe(false)
    expect(closed.showBothPanes).toBe(false)
    expect(closed.panes[0]).toEqual(state.panes[0])
  })

  it('puts PDF tabs merged into the left pane back on the right when splitting again', () => {
    const merged = toggleSplit({ ...layout(), showBothPanes: true }, 'part')
    expect(merged.panes[1].tabs).toEqual([])
    const opened = toggleSplit(merged, 'part')
    expect(workspaceVisibility(opened, 'part').shown).toEqual([0, 1])
    expect(opened.panes[0]).toEqual({ tabs: [{ k: 'part', file: 'a.tex' }, { k: 'part', file: 'b.tex' }], active: 'part:a.tex' })
    expect(opened.panes[1]).toEqual({ tabs: [{ k: 'mspdf' }, { k: 'mspdf', ms: 'b' }], active: 'mspdf' })
  })

  it('opens and closes two empty panes', () => {
    const state = layout()
    state.panes = [{ tabs: [], active: null }, { tabs: [], active: null }]
    expect(workspaceVisibility(state, 'overview').shown).toEqual([0])
    const opened = toggleSplit(state, 'overview')
    expect(workspaceVisibility(opened, 'overview').shown).toEqual([0, 1])
    expect(workspaceVisibility(toggleSplit(opened, 'overview'), 'overview').shown).toEqual([0])
  })

  it('keeps the active right tab when opening and then merging a right-only layout', () => {
    const state = layout()
    state.panes[0] = { tabs: [], active: null }
    state.focus = 1
    expect(workspaceVisibility(state, 'part').shown).toEqual([1])
    const opened = toggleSplit(state, 'part')
    expect(workspaceVisibility(opened, 'part').shown).toEqual([0, 1])
    expect(opened.focus).toBe(1)
    expect(opened.panes).toEqual(state.panes)
    const closed = toggleSplit(opened, 'part')
    expect(workspaceVisibility(closed, 'part').shown).toEqual([0])
    expect(closed.focus).toBe(0)
    expect(closed.panes[0]).toEqual(state.panes[1])
  })

  it.each([0, 1] as const)('opens the hidden pane on a section page with focus %s', (focus) => {
    const state = layout()
    state.focus = focus
    state.panes[focus].active = null
    expect(workspaceVisibility(state, 'notes').shown).toEqual([focus])
    const opened = toggleSplit(state, 'notes')
    expect(workspaceVisibility(opened, 'notes').shown).toEqual([0, 1])
    expect(opened.panes).toEqual(state.panes)
    expect(opened.focus).toBe(focus)
    expect(workspaceVisibility(opened, 'notes').visibleTabs).toEqual(workspaceVisibility(state, 'notes', true).visibleTabs)
    expect(workspaceVisibility(toggleSplit(opened, 'notes'), 'notes').shown).toEqual([0])
  })

  it('merges an existing split without duplicate tabs and preserves the focused selection', () => {
    const state = layout()
    state.focus = 1
    state.panes[1].tabs.push({ k: 'part', file: 'a.tex' })
    const closed = toggleSplit(state, 'part')
    expect(workspaceVisibility(state, 'part').shown).toEqual([0, 1])
    expect(workspaceVisibility(closed, 'part').shown).toEqual([0])
    expect(closed.panes[0].tabs).toEqual([...state.panes[0].tabs, { k: 'mspdf' }, { k: 'mspdf', ms: 'b' }])
    expect(closed.panes[0].active).toBe('mspdf')
    expect(closed.panes[1]).toEqual({ tabs: [], active: null })
    expect(closed.showBothPanes).toBe(false)
  })

  it('keeps automatic hiding unless two panes were explicitly opened', () => {
    const state = layout()
    state.panes[0].active = null // 갈래 화면으로 가면 지금 패널의 선택이 풀린다
    expect(workspaceVisibility(state, 'overview').shown).toEqual([0])
    expect(workspaceVisibility(state, 'overview', true).shown).toEqual([0, 1])
    expect(workspaceVisibility({ ...state, split: false }, 'part', true).shown).toEqual([0])
    const opened = toggleSplit(state, 'overview')
    expect(workspaceVisibility(opened, 'notes').shown).toEqual([0, 1])
    expect(workspaceVisibility(toggleSplit(opened, 'notes'), 'part', true).shown).toEqual([0])
  })
})

describe('PDF beside a compiled note (10/5 피드백)', () => {
  const note = 'part:workbench/notes/x/note.md'
  const pdf = manuscriptPdfTab('workbench/notes/x/note.md')

  it('puts a note compiled in the right pane on the left and its PDF on the right', () => {
    const l: Layout = {
      panes: [
        { tabs: [{ k: 'part', file: 'a.tex' }], active: 'part:a.tex' },
        { tabs: [{ k: 'part', file: 'workbench/notes/x/note.md' }], active: note },
      ], focus: 1, split: true, ctx: false, frac: 0.5, ctxWidth: 300,
    }
    const next = showBeside(l, pdf, note)
    expect(next.panes[0]).toEqual({ tabs: [{ k: 'part', file: 'a.tex' }, { k: 'part', file: 'workbench/notes/x/note.md' }], active: note })
    expect(next.panes[1]).toEqual({ tabs: [pdf], active: 'mspdf:workbench/notes/x/note.md' })
    expect(next.focus).toBe(0)
    // 다시 컴파일해도 그대로
    expect(showBeside(next, pdf, note)).toBe(next)
  })

  it('turns two panes on and moves the PDF tab out of the note pane', () => {
    const l: Layout = {
      panes: [{ tabs: [{ k: 'part', file: 'workbench/notes/x/note.md' }, pdf], active: note }, { tabs: [], active: null }],
      focus: 0, split: false, ctx: false, frac: 0.5, ctxWidth: 300,
    }
    const next = showBeside(l, pdf, note)
    expect(next.split).toBe(true)
    expect(next.panes[0]).toEqual({ tabs: [{ k: 'part', file: 'workbench/notes/x/note.md' }], active: note })
    expect(next.panes[1]).toEqual({ tabs: [pdf], active: 'mspdf:workbench/notes/x/note.md' })
  })

  it('names the first main note PDF without a key', () => {
    expect(manuscriptPdfTab('')).toEqual({ k: 'mspdf' })
  })
})


describe('closing after the save completes', () => {
  it('removes only the closed tab autosave group after a successful close', () => {
    const a = new AutosaveGroup()
    const b = new AutosaveGroup()
    const groups = new Map([['part:a.tex', a], ['part:b.tex', b]])
    closeWorkspaceTab(layout(), 'part:a.tex', 'research', groups)
    expect([...groups]).toEqual([['part:b.tex', b]])
  })

  it('keeps a failed close group and releases it only after saving succeeds', async () => {
    let saved = false
    const group = new AutosaveGroup()
    group.register({ get pending() { return !saved }, async flush() { return saved } })
    const groups = new Map([['part:a.tex', group]])
    const current = layout()
    if (await group.prepareClose()) closeWorkspaceTab(current, 'part:a.tex', 'research', groups)
    expect(groups.get('part:a.tex')).toBe(group)
    saved = true
    if (await group.prepareClose()) closeWorkspaceTab(current, 'part:a.tex', 'research', groups)
    expect(groups.has('part:a.tex')).toBe(false)
  })

  // The browser regression runs from pnpm test:browser, which CI runs on every PR
  it('keeps the sandbox autosave-close regression in the browser check command', () => {
    const pkg = JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'))
    expect(pkg.scripts['test:browser']).toBe('node scripts/shots/browser-check.mjs')
    expect(fs.readFileSync(new URL('../../../scripts/shots/browser-check.mjs', import.meta.url), 'utf8')).toContain("'autosave-close'")
  })

  it('does not change selection when another tab was selected while saving', () => {
    const current = layout()
    current.panes[0].active = 'part:b.tex'
    const result = closeWorkspaceTab(current, 'part:a.tex', 'research')
    expect(result.layout.panes[0]).toEqual({ tabs: [{ k: 'part', file: 'b.tex' }], active: 'part:b.tex' })
    expect(result.route).toBeNull()
  })

  it('finds a tab moved to the other pane while saving without stealing focus', () => {
    const current = layout()
    current.panes[0].tabs = [{ k: 'part', file: 'b.tex' }]
    current.panes[0].active = 'part:b.tex'
    current.panes[1].tabs.push({ k: 'part', file: 'a.tex' })
    current.panes[1].active = 'part:a.tex'
    const result = closeWorkspaceTab(current, 'part:a.tex', 'research')
    expect(result.layout.panes[0]).toEqual(current.panes[0])
    expect(result.layout.panes[1].tabs).not.toContainEqual({ k: 'part', file: 'a.tex' })
    expect(result.layout.focus).toBe(0)
    expect(result.route).toBeNull()
  })

  it('selects the next tab only when closing the focused active tab', () => {
    const result = closeWorkspaceTab(layout(), 'part:a.tex', 'research')
    expect(result.layout.panes[0].active).toBe('part:b.tex')
    expect(result.route).toEqual({ page: 'part', rid: 'research', file: 'b.tex' })
  })

  it('leaves a newer layout untouched if the tab is already gone', () => {
    const current = layout()
    const result = closeWorkspaceTab(current, 'part:gone.tex', 'research')
    expect(result.layout).toBe(current)
    expect(result.route).toBeNull()
  })
})


describe('editor lifetime while closing', () => {
  it('does not merge panes while a tab save is still running', async () => {
    let pending = true
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const group = new AutosaveGroup()
    group.register({ get pending() { return pending }, async flush() { await gate; pending = false; return true } })
    const saving = group.prepareClose()
    const current = layout()
    try {
      expect(toggleSplit(current, 'part')).toBe(current)
      expect(openRoute(current, { k: 'part', file: 'b.tex' })).toBe(current)
      expect(applyWorkspaceOpenRequest(current, { page: 'part', rid: 'r', file: 'a.tex' }, { route: { page: 'part', rid: 'r', file: 'a.tex' }, tab: { k: 'mspdf' } })).toBe(current)
      expect(showBeside(current, { k: 'mspdf' }, 'part:b.tex')).toBe(current)
      expect(pairRoutePdf(current, { k: 'part', file: 'a.tex' }, { k: 'mspdf' })).toBe(current)
    }
    finally { release(); await saving }
    expect(toggleSplit(current, 'part')).not.toBe(current)
  })

  it('keeps editors mounted when their pane is hidden by a section page', () => {
    const current = layout()
    const rendered: string[] = []
    const html = renderToStaticMarkup(createElement(Workspace, {
      rid: 'research', route: { page: 'overview', rid: 'research' }, layout: current,
      setLayout: () => {}, dragging: false, titleOf: tabKey, kindOf: () => null,
      renderTab: (t) => { rendered.push(tabKey(t)); return tabKey(t) },
      home: 'home', context: null, onCloseFailed: () => {},
    }))
    expect(rendered).toContain('mspdf:b')
    expect(html).toContain('display:none')
  })
})

describe('주제를 바꿔 옮겨 간 노트의 탭 (10/13 주제 폴더)', () => {
  const OLD = 'workbench/topics/kempe/proof/note.md'
  const NEW = 'workbench/topics/discharging/proof/note.md'
  const moved = (file: string) => (file === OLD || file === 'workbench/notes/proof/note.md' ? NEW : undefined)
  it('옛 경로 탭을 지금 경로로 바꾸고 고른 탭도 따라간다', () => {
    const l: Layout = { ...layout(), panes: [{ tabs: [{ k: 'part', file: 'a.tex' }, { k: 'part', file: OLD }], active: `part:${OLD}` }, layout().panes[1]] }
    const next = retargetNoteTabs(l, moved)
    expect(next.panes[0]).toEqual({ tabs: [{ k: 'part', file: 'a.tex' }, { k: 'part', file: NEW }], active: `part:${NEW}` })
    expect(next.panes[1]).toBe(l.panes[1])
  })
  it('바꿀 것이 없으면 같은 배치, 같은 노트가 두 번 열렸으면 하나만 둔다', () => {
    const l = layout()
    expect(retargetNoteTabs(l, moved)).toBe(l)
    const twice: Layout = { ...l, panes: [{ tabs: [{ k: 'part', file: NEW }, { k: 'part', file: 'workbench/notes/proof/note.md' }], active: `part:${NEW}` }, l.panes[1]] }
    expect(retargetNoteTabs(twice, moved).panes[0]).toEqual({ tabs: [{ k: 'part', file: NEW }], active: `part:${NEW}` })
  })
})

describe('leaving a section screen from its tab (11/30)', () => {
  const rid = 'r'
  /** 왼쪽 노트, 오른쪽 원고 PDF 탭. 오른쪽 패널에서 기록을 연 모습 (선택이 풀림) */
  const atRecords = (): Layout => ({ ...layout(), panes: [{ tabs: [{ k: 'part', file: 'a.tex' }], active: 'part:a.tex' }, { tabs: [{ k: 'mspdf' }], active: null }], focus: 1, showBothPanes: true })

  it('hides the section only after a tab without an address was picked on it', () => {
    const state = atRecords()
    expect(homeShown(state, 'records')).toBe(true)
    expect(homeShown(state, 'part')).toBe(false)
    // 주소가 없는 탭(PDF)을 누르면 갈래 화면에서 나온다 (Workspace의 activate가 homeOff를 켠다)
    const picked: Layout = { ...state, panes: [state.panes[0], { ...state.panes[1], active: 'mspdf' }], homeOff: true }
    expect(homeShown(picked, 'records')).toBe(false)
    expect(workspaceVisibility(picked, 'records').visibleTabs).toEqual([{ k: 'part', file: 'a.tex' }, { k: 'mspdf' }])
  })

  it('keeps the section shown when splitting, merging, moving or opening beside changes the selection', () => {
    // 한 패널에 노트와 원고 PDF, 기록을 연 모습 (선택이 풀림)
    const one: Layout = { ...layout(), split: false, showBothPanes: false, panes: [{ tabs: [{ k: 'part', file: 'a.tex' }, { k: 'mspdf' }], active: null }, { tabs: [], active: null }], focus: 0 }
    const split = toggleSplit(one, 'records')
    expect(split.panes[0].active).toBe('part:a.tex')
    expect(homeShown(split, 'records')).toBe(true)
    expect(workspaceVisibility(split, 'records').visibleTabs).toEqual([{ k: 'mspdf' }])
    const merged = toggleSplit(split, 'records')
    expect(merged.panes[0].active).not.toBeNull()
    expect(homeShown(merged, 'records')).toBe(true)
    expect(workspaceVisibility(merged, 'records').visibleTabs).toEqual([])
    const moved = moveTab(atRecords(), 'part:a.tex', 1)
    expect(moved.panes[1].active).toBe('part:a.tex')
    expect(homeShown(moved, 'records')).toBe(true)
    const beside = showBeside(atRecords(), { k: 'chat', chat: 'c' }, 'part:a.tex')
    expect(beside.panes[1].active).toBe('chat:c')
    expect(homeShown(beside, 'records')).toBe(true)
  })

  it('does not bring back the hidden-section mark from storage (11/30, #811 review)', () => {
    const picked: Layout = { ...atRecords(), panes: [atRecords().panes[0], { ...atRecords().panes[1], active: 'mspdf' }], homeOff: true }
    expect(restoreLayout(picked).homeOff).toBeUndefined()
  })

  it('opening the picked chat beside while the section is hidden shows the section, not an empty pane (11/30, #811 review)', () => {
    // 갈래 화면에서 대화 탭을 골라(가림) 그 대화를 「나란히」로 옆 패널에 옮긴다: 왼쪽 패널에 고른 탭이 없어진다
    const state: Layout = { ...layout(), panes: [{ tabs: [{ k: 'chat', chat: 'c' }], active: 'chat:c' }, { tabs: [], active: null }], focus: 0, homeOff: true }
    const beside = showBeside(state, { k: 'chat', chat: 'c' }, 'chat:c')
    expect(beside.panes[0].active).toBeNull()
    expect(beside.panes[1].active).toBe('chat:c')
    expect(homeShown(beside, 'records')).toBe(true)
    // 왼쪽에 고른 탭이 남으면 가림은 그대로다
    const other = showBeside({ ...state, panes: [{ tabs: [{ k: 'chat', chat: 'c' }, { k: 'mspdf' }], active: 'mspdf' }, state.panes[1]] }, { k: 'chat', chat: 'd' }, 'mspdf')
    expect(other.homeOff).toBe(true)
  })

  it('× selects a PDF tab that has no address instead of doing nothing', () => {
    const next = leaveHome(atRecords(), 1, rid, null)
    expect(next.route).toBeNull()
    expect(next.layout.panes[1].active).toBe('mspdf')
    expect(next.layout.focus).toBe(1)
    expect(homeShown(next.layout, 'records')).toBe(false)
  })

  it('× returns to the tab selected before the section opened, else the last tab with an address', () => {
    const state: Layout = { ...layout(), panes: [{ tabs: [{ k: 'part', file: 'a.tex' }, { k: 'topic', tid: 't' }, { k: 'chat', chat: 'c' }], active: null }, { tabs: [], active: null }], focus: 0 }
    expect(leaveHome(state, 0, rid, 'part:a.tex')).toEqual({ layout: { ...state, panes: [{ ...state.panes[0], active: 'part:a.tex' }, state.panes[1]], homeOff: false }, route: { page: 'part', rid, file: 'a.tex' } })
    expect(leaveHome(state, 0, rid, 'part:gone.tex').route).toEqual({ page: 'topic', rid, tid: 't' })
    expect(leaveHome(state, 0, rid, null).layout.panes[0].active).toBe('topic:t')
  })

  it('× on an empty pane goes to the other pane, then to the start page', () => {
    const state: Layout = { ...layout(), panes: [{ tabs: [{ k: 'part', file: 'a.tex' }], active: 'part:a.tex' }, { tabs: [], active: null }], focus: 1, showBothPanes: true }
    const next = leaveHome(state, 1, rid, null)
    expect(next.route).toEqual({ page: 'part', rid, file: 'a.tex' })
    expect(next.layout.focus).toBe(0)
    const empty: Layout = { ...state, panes: [{ tabs: [{ k: 'mspdf' }], active: 'mspdf' }, { tabs: [], active: null }] }
    expect(leaveHome(empty, 1, rid, null).route).toEqual({ page: 'overview', rid })
  })
})
