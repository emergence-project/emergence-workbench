import { history, undo } from '@codemirror/commands'
import { EditorState } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { replaceSpec } from './editorReplace'

const start = () => EditorState.create({ doc: '첫 줄', extensions: [history()] })
const type = (s: EditorState, insert: string) => s.update({ changes: { from: s.doc.length, insert }, userEvent: 'input.type' }).state
const undone = (s: EditorState) => { let next = s; undo({ state: s, dispatch: (tr) => { next = tr.state } }); return next.doc.toString() }

describe('replaceSpec (LaTeX · Markdown 편집기의 글 바꾸기)', () => {
  it('바깥에서 바뀐 것은 되돌리기에 넣지 않는다: ⌘Z는 내가 적은 것만 되돌린다', () => {
    const mine = type(start(), '\n내 줄')
    const s = mine.update(replaceSpec(mine, '첫 줄\n내 줄\n에이전트 줄', true)!).state
    expect(s.doc.toString()).toBe('첫 줄\n내 줄\n에이전트 줄')
    expect(undone(s)).toBe('첫 줄\n에이전트 줄')
  })
  it('사용자가 고침을 버리고 다시 읽은 것은 ⌘Z로 되돌린다', () => {
    const mine = type(start(), '\n내 줄')
    const s = mine.update(replaceSpec(mine, '첫 줄')!).state
    expect(undone(s)).toBe('첫 줄\n내 줄')
  })
  it('줄바꿈만 다르면 바꾸지 않는다', () => {
    const s = EditorState.create({ doc: 'a\nb' })
    expect(replaceSpec(s, 'a\r\nb')).toBeNull()
  })
})
