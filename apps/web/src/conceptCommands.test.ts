import { describe, expect, it } from 'vitest'
import { snippet } from '@codemirror/autocomplete'
import { EditorState } from '@codemirror/state'
import { embedAlone, templateCommand } from './conceptCommands'

/** 고른 뒤의 줄 */
const picked = (before: string, after: string) => {
  const a = embedAlone(before, after)
  return `${before.slice(0, before.length - a.cut)}${a.lead}![[N#^a]]${a.tail}${after.slice(a.skip)}`
}

describe('choosing a block after ![[', () => {
  it('puts the block on a line of its own, since only there its text is shown', () => {
    expect(picked('Next. ', '')).toBe('Next.\n\n![[N#^a]]')
    expect(picked('Next. ', ' and more')).toBe('Next.\n\n![[N#^a]]\n\nand more')
    expect(picked('', 'and more')).toBe('![[N#^a]]\n\nand more')
  })
  it('leaves an empty line, and a list or quote mark, as they are', () => {
    expect(picked('', '')).toBe('![[N#^a]]')
    expect(picked('  ', '  ')).toBe('  ![[N#^a]]')
    expect(picked('- ', '')).toBe('- ![[N#^a]]')
    expect(picked('> ', '')).toBe('> ![[N#^a]]')
  })
})

describe('the concept note template command (spec 171)', () => {
  /** 빈 노트에서 고른 뒤의 글과 커서의 앞 글 */
  const insert = (text: string) => {
    let state = EditorState.create({ doc: '' })
    snippet(templateCommand(text).tpl)({ state, dispatch: (tr) => { state = tr.state } }, null, 0, 0)
    return { doc: state.doc.toString(), before: state.sliceDoc(0, state.selection.main.head) }
  }
  it('names the sections of the library\'s own template and inserts its text with the cursor under the first heading', () => {
    expect(templateCommand('## 주장\n\n## 근거\n').detail).toBe('주장 · 근거')
    expect(insert('## 주장\n\n## 근거\n')).toEqual({ doc: '## 주장\n\n\n\n## 근거\n', before: '## 주장\n\n' })
  })
  it('keeps braces of formulas as they are', () => {
    expect(insert('## A\n\n$\\{x\\}$ and ${y}$\n').doc).toBe('## A\n\n\n\n$\\{x\\}$ and ${y}$\n')
  })
})
