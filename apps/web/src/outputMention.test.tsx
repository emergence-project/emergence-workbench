// 노트 속 작업물 칩 (12/22): 무엇이 칩이 되나 · 없는 작업물은 글 그대로 · 읽기와 바로 보기 · 어디에 열리나
import { EditorSelection, EditorState } from '@codemirror/state'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { EditorView } from '@codemirror/view'
import { describe, expect, it } from 'vitest'
import { livePreview, notePreviewFacet } from './conceptLive'
import { renderNote } from './noteRender'
import { findOutputMentions } from './outputMention'
import { type Layout, openRoute } from './Workspace'

const ID = '2026-12-22-damping'
const nameOf = (id: string) => (id === ID ? '감쇠 진폭.svg' : undefined)
const P = `workbench/outputs/${ID}/감쇠 진폭.svg`
const GONE = 'workbench/outputs/2026-01-01-gone/a.csv'
const found = (text: string) => findOutputMentions(text, nameOf).map((m) => text.slice(m.from, m.to))

describe('노트 속 작업물 찾기', () => {
  it('코드 글씨 · 그냥 글 · 링크 · 상대 경로 · 폴더만', () => {
    expect(found(`앞 \`${P}\` 뒤`)).toEqual([`\`${P}\``])
    expect(found(`값은 ${P}에 있다`)).toEqual([P])
    expect(found(`[표](<../../outputs/${ID}/감쇠 진폭.svg>)와 ../../outputs/${ID}/옛이름.svg.`)).toEqual([`[표](<../../outputs/${ID}/감쇠 진폭.svg>)`, `../../outputs/${ID}/옛이름.svg`])
    expect(found(`(workbench/outputs/${ID})`)).toEqual([`workbench/outputs/${ID}`])
    expect(found(`[\`${P}\`](<${P}>)`)).toEqual([`[\`${P}\`](<${P}>)`])
  })
  it('링크에 적은 글은 그대로, 적은 글이 경로면 이름으로', () => {
    expect(findOutputMentions(`[표](${P.replace(' ', '%20')})`, nameOf)[0]).toMatchObject({ id: ID, label: '표' })
    expect(findOutputMentions(`[${P}](<${P}>)`, nameOf)).toMatchObject([{ name: '감쇠 진폭.svg' }])
    expect(findOutputMentions(`[${P}](<${P}>)`, nameOf)[0]).not.toHaveProperty('label')
  })
  it('없는 작업물 · 그림 · 명령 속 경로 · 웹 주소는 두고, 건너뛸 자리는 보지 않는다', () => {
    for (const s of [`\`${GONE}\` ${GONE}`, `![진폭](<${P}>)`, `![[${P}]]`, `\`cat ${P}\``, `https://example.com/outputs/${ID}/x.svg`, `[밖](https://example.com/outputs/${ID}/x)`]) expect(found(s)).toEqual([])
    expect(findOutputMentions(P, nameOf, [[0, P.length]])).toEqual([])
  })
})

describe('읽기 화면', () => {
  it('경로 대신 이름 칩, 없는 것은 적은 그대로, 코드 블록과 그림은 건드리지 않는다', () => {
    const html = renderNote(`변위 \`${P}\`, \`${GONE}\`\n\n\`\`\`\n${P}\n\`\`\`\n\n![진폭](a.svg)`, { output: nameOf }, (n) => `/asset/${n}`)
    expect(html.match(/class="ob-output/g)).toHaveLength(1)
    expect(html).toMatch(new RegExp(`role="link" tabindex="0" data-output="${ID}" data-source="${P}"`))
    expect(html).toMatch(/link-chip lc-research.*<svg viewBox="0 0 24 24"><path d="[^"]+"><\/path>/)
    expect(html).toContain(`<code>${GONE}</code>`)
    expect(html).toContain(`<pre><code>${P}`)
    expect(html).toContain('<img src="/asset/a.svg"')
    expect(renderNote(`\`${P}\``, {})).toContain(`<code>${P}</code>`)
  })
})

describe('바로 보기', () => {
  const chips = (doc: string, cursor: number) => {
    const state = EditorState.create({ doc, selection: EditorSelection.cursor(cursor), extensions: [markdown({ base: markdownLanguage }), notePreviewFacet.of({ options: { output: nameOf } }), livePreview()] })
    const out: string[] = []
    for (const set of state.facet(EditorView.decorations)) {
      if (typeof set === 'function') continue
      set.between(0, doc.length, (from, to, d) => { if (String(d.spec.widget?.html).includes('ob-output')) out.push(state.sliceDoc(from, to)) })
    }
    expect(state.doc.toString()).toBe(doc)
    return out
  }
  it('커서가 없는 줄만 칩이고, 커서가 든 줄은 원문이다. 코드 블록은 그대로', () => {
    const doc = `첫 줄\n값 \`${P}\`\n\n\`\`\`\n${P}\n\`\`\`\n`
    expect(chips(doc, 0)).toEqual([`\`${P}\``])
    expect(chips(doc, 6)).toEqual([])
  })
})

describe('칩이 여는 자리', () => {
  const note = { k: 'part', file: 'workbench/notes/a/note.md' } as const, out = { k: 'output', id: ID } as const
  const layout = (split: boolean): Layout => ({ panes: [{ tabs: [note], active: `part:${note.file}` }, { tabs: [], active: null }], focus: 0, split, ctx: false, ctxWidth: 300, frac: 0.5 })
  it('나눈 화면이면 옆 칸에 열어 노트가 그대로 보인다', () => {
    const l = openRoute(layout(true), out, null, { newTab: true })
    expect(l.panes.map((p) => p.active)).toEqual([`part:${note.file}`, `output:${ID}`])
    expect(l.focus).toBe(1)
  })
  it('나누지 않았으면 같은 칸의 새 탭이고 노트 탭이 남는다. 이미 열었으면 그 탭으로', () => {
    const l = openRoute(layout(false), out, null, { newTab: true })
    expect(l.panes[0]).toEqual({ tabs: [note, out], active: `output:${ID}` })
    expect(openRoute({ ...l, panes: [{ ...l.panes[0], active: `part:${note.file}` }, l.panes[1]] }, out, null, { newTab: true }).panes[0]).toEqual(l.panes[0])
  })
})
