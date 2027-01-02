import { EditorSelection, type EditorState, type TransactionSpec } from '@codemirror/state'
import { toggleMark } from '@rw/core'
import { replaceSpec } from './editorReplace'

/** 폰의 자판 위 글쇠 줄(phone/NoteKeys.tsx)이 편집기에 하는 고침 */

/** 굵게: 입력란의 ⌘B와 같은 규칙 (@rw/core toggleMark) */
export function boldSpec(state: EditorState): TransactionSpec {
  const { from, to } = state.selection.main, r = toggleMark(state.doc.toString(), from, to, '**')
  return { ...replaceSpec(state, r.value), selection: { anchor: r.start, head: r.end }, scrollIntoView: true }
}

/** 고른 글을 짝으로 감싼다. 고른 글이 없으면 짝 가운데에 커서를 두고, 이미 닫는 기호 앞이면 그 뒤로 나간다 */
export function pairSpec(state: EditorState, open: string, close: string): TransactionSpec {
  const { from, to } = state.selection.main
  if (from === to && state.sliceDoc(from, from + close.length) === close) return { selection: { anchor: from + close.length }, scrollIntoView: true }
  return { changes: [{ from, insert: open }, { from: to, insert: close }], selection: EditorSelection.range(from + open.length, to + open.length), scrollIntoView: true, userEvent: 'input' }
}

/** 고른 줄을 글머리 목록으로. 모두 목록이면 푼다 */
export function bulletSpec(state: EditorState): TransactionSpec {
  const { from, to } = state.selection.main, first = state.doc.lineAt(from).number, last = state.doc.lineAt(to).number
  const lines = Array.from({ length: last - first + 1 }, (_, i) => state.doc.line(first + i)).filter((l) => first === last || l.text.trim())
  const mark = /^(\s*)[-*+] /
  const off = lines.every((l) => mark.test(l.text))
  const changes = state.changes(lines.filter((l) => off || !mark.test(l.text)).map((l) => {
    const at = l.from + l.text.search(/\S|$/)
    return off ? { from: at, to: at + 2 } : { from: at, insert: '- ' }
  }))
  // 넣은 기호 뒤에 커서가 선다
  return { changes, selection: state.selection.map(changes, 1), scrollIntoView: true, userEvent: 'input' }
}
