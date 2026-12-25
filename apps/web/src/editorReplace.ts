import { isolateHistory } from '@codemirror/commands'
import { Transaction, type EditorState, type TransactionSpec } from '@codemirror/state'
import { changedPart } from './lineBreaks'

/**
 * 편집기의 글을 raw로 바꾸는 고침 (같으면 null). 편집기 안은 \n 하나 (꺼낼 때 keepLineBreaks가 원래 줄바꿈으로 되돌린다).
 * outside(에이전트나 다른 편집기가 바꾼 것)는 되돌리기에 넣지 않는다: ⌘Z가 남의 고침을 지우고 그대로 저장하지 않게
 */
export function replaceSpec(state: EditorState, raw: string, outside = false): TransactionSpec | null {
  const changes = changedPart(state.doc.toString(), raw.replace(/\r\n?/g, '\n'))
  return changes && { changes, annotations: outside ? Transaction.addToHistory.of(false) : isolateHistory.of('full') }
}
