import { EditorState } from '@codemirror/state'
import { type DecorationSet, EditorView } from '@codemirror/view'
import { CONCEPT_TEMPLATE, summaryPlace } from '@rw/core'
import { describe, expect, it } from 'vitest'
import { summaryHint } from './conceptSummary'

const NEW = `# Half-life\n\n${CONCEPT_TEMPLATE}`
const places = (state: EditorState): number[] => {
  const out: number[] = []
  for (const set of state.facet(EditorView.decorations)) if (typeof set !== 'function') (set as DecorationSet).between(0, state.doc.length, (from) => { out.push(from) })
  return out
}

describe('요약 자리의 흐린 안내 (12/30, 명세 171)', () => {
  it('새 개념노트에서 제목과 Definition 사이에 있고, 한 글자를 적으면 사라지고 지우면 돌아온다', () => {
    const at = summaryPlace(NEW), empty = EditorState.create({ doc: NEW, extensions: summaryHint() })
    expect(places(empty)).toEqual([at])
    const typed = empty.update({ changes: { from: at, insert: '반' } }).state
    expect(places(typed)).toEqual([])
    expect(places(typed.update({ changes: { from: at, to: at + 1 } }).state)).toEqual([at])
  })

  it('요약이 있거나 요약 자리를 두지 않은 노트에는 없다', () => {
    for (const doc of ['# A\n\nText.\n\n## Definition\n', '# A\n\n## Definition\n', '']) expect(places(EditorState.create({ doc, extensions: summaryHint() }))).toEqual([])
  })
})
