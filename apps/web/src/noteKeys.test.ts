import { EditorState, type TransactionSpec } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { boldSpec, bulletSpec, pairSpec } from './noteKeys'

/** | = 커서 (둘이면 고른 글) */
const run = (text: string, spec: (s: EditorState) => TransactionSpec): string => {
  const at = text.indexOf('|'), rest = text.slice(0, at) + text.slice(at + 1), end = rest.indexOf('|')
  const state = EditorState.create({ doc: end < 0 ? rest : rest.slice(0, end) + rest.slice(end + 1), selection: { anchor: at, head: end < 0 ? at : end } })
  const next = state.update(spec(state)).state, { from, to } = next.selection.main, doc = next.doc.toString()
  return from === to ? `${doc.slice(0, from)}|${doc.slice(from)}` : `${doc.slice(0, from)}|${doc.slice(from, to)}|${doc.slice(to)}`
}
const dollar = (s: EditorState) => pairSpec(s, '$', '$')

describe('keys above the phone keyboard', () => {
  it('wraps the selection, or puts the cursor inside an empty pair and steps out of it', () => {
    expect(run('색 |i| 하나', dollar)).toBe('색 $|i|$ 하나')
    expect(run('색 |', dollar)).toBe('색 $|$')
    expect(run('색 $i|$', dollar)).toBe('색 $i$|')
    expect(run('\\frac|', (s) => pairSpec(s, '{', '}'))).toBe('\\frac{|}')
  })
  it('makes text bold and plain again', () => {
    expect(run('한 |낱말|', boldSpec)).toBe('한 **|낱말|**')
    expect(run('한 **|낱말|**', boldSpec)).toBe('한 |낱말|')
  })
  it('makes lines a list and plain again', () => {
    expect(run('하|나', bulletSpec)).toBe('- 하|나')
    expect(run('|', bulletSpec)).toBe('- |')
    expect(run('- 하|나', bulletSpec)).toBe('하|나')
    expect(run('|하나\n\n- 둘|', bulletSpec)).toBe('- |하나\n\n- 둘|')
  })
})
