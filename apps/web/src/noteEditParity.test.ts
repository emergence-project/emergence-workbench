import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { markdown } from '@codemirror/lang-markdown'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { livePreview, notePreviewFacet } from './conceptLive'
import { renderNote } from './noteRender'
import { dropNoteTitle } from './noteNumbers'
import { versionBody } from './NoteHistory'

/**
 * 명세 70: 개념노트와 프로젝트 노트는 편집 미리보기 · 읽기 · 이력이 같은 길로 그린다.
 * 개념노트는 본문 첫 줄에 "# 제목"을 두므로, 그 줄을 뺀 나머지가 프로젝트 노트와 같아야 한다.
 */
const TITLE = 'Render test'
const BODY = String.raw`## Definition \label{sec:def}

See \eqref{second}, \ref{first} and section \ref{sec:def}.^[A footnote with $x_y$.]

$$\begin{equation}a=1 \label{first}\end{equation}$$

$$\begin{equation}b=2 \label{second}\end{equation}$$

End`
const HEAD = `# ${TITLE}\n\n`
const CONCEPT = HEAD + BODY

function widgets(doc: string, title?: string) {
  const state = EditorState.create({ doc, selection: { anchor: doc.length }, extensions: [markdown(), livePreview(), notePreviewFacet.of({ options: {}, asset: (name) => `/assets/${name}`, title })] })
  const out: { from: number; tex?: string; html?: string; hidden?: string }[] = []
  for (const set of state.facet(EditorView.decorations)) {
    if (typeof set === 'function') continue
    set.between(0, doc.length, (from, to, d) => {
      const w = d.spec.widget as { tex?: string; html?: string } | undefined
      if (w?.tex !== undefined || w?.html !== undefined) out.push({ from, tex: w.tex, html: w.html })
      else if (!d.spec.class && !d.spec.widget && doc.slice(from, to).startsWith('\\label')) out.push({ from, hidden: doc.slice(from, to) })
    })
  }
  return out
}

describe('concept and project notes share the edit preview (spec 70)', () => {
  it('turns the note preview on in both note screens', () => {
    for (const file of ['ConceptNotes.tsx', 'MarkdownNote.tsx']) {
      const src = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')
      const editors = [...src.matchAll(/<ConceptEditor\b[^>]*>/g)].map((m) => m[0])
      expect(editors.length, file).toBeGreaterThan(0)
      for (const e of editors) expect(e, file).toMatch(/\bnotePreview\b[\s\S]*\basset=/)
    }
  })

  it('draws the same numbers, references, footnotes and hidden labels in the live preview', () => {
    const project = widgets(BODY)
    const concept = widgets(CONCEPT, TITLE).map((w) => ({ ...w, from: w.from - HEAD.length }))
    expect(concept).toEqual(project)
    const tex = project.flatMap((w) => (w.tex ? [w.tex] : []))
    expect(tex[0]).toContain('\\tag{1}')
    expect(tex[1]).toContain('\\tag{2}')
    const html = project.flatMap((w) => (w.html ? [w.html] : []))
    expect(html).toEqual(expect.arrayContaining(['(2)', '1', expect.stringContaining('class="md-fn"')]))
    // 절 참조는 제목을 세지 않은 번호 (읽기와 같다)
    expect(html.filter((h) => h === '1')).toHaveLength(2)
    // 식 안의 \label은 식 위젯이 지우고, 제목의 \label은 따로 숨긴다
    expect(project.filter((w) => w.hidden)).toHaveLength(1)
  })

  it('renders the split preview like the read view, without numbering the title', () => {
    const read = renderNote(dropNoteTitle(CONCEPT, TITLE), {})
    const split = renderNote(CONCEPT, {}, undefined, TITLE)
    expect(split).toContain(`<h1>${TITLE}</h1>`)
    expect(split.replace(/<h1>[^<]*<\/h1>\s*/, '')).toBe(read)
    expect(read).toBe(renderNote(BODY, {}))
  })

  it('shows a history version the way the read view shows the note', () => {
    const file = `---\ntitle: ${TITLE}\n---\n${CONCEPT}`
    expect(versionBody(file, TITLE)).toBe(dropNoteTitle(CONCEPT, TITLE))
    // 그 판의 머리말 제목이 지금과 달라도 그 판의 제목을 뺀다
    expect(versionBody(file.replaceAll(TITLE, 'Old name'), TITLE)).toBe(dropNoteTitle(CONCEPT, TITLE))
    const html = renderNote(versionBody(file, TITLE), {})
    expect(html).not.toContain(TITLE)
    expect(html).toContain('<span class="md-secno">1</span>')
    // 프로젝트 노트(ownTitle 없음)는 본문을 그대로 둔다
    expect(versionBody(`---\ntitle: x\n---\n${BODY}`)).toBe(BODY)
  })
})
