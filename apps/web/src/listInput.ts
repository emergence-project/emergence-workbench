import type { ClipboardEvent, KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { bulletOnSpace, copiedBullets, listKey, pastedBullets, toggleMark, wrapOnKey, type ListEdit } from '@rw/core'
import { letterKey } from './letterKey'

/**
 * 입력란의 글을 r로 바꾸고 커서를 옮긴다. 바뀐 부분만 insertText로 넣어 ⌘Z로 되돌릴 수 있다.
 * 값을 바로 바꾸면(setValue) 브라우저가 그 입력란의 되돌리기 기록을 버린다. 브라우저가 넣지 못할 때만 setValue로
 */
export function applyEdit(t: HTMLTextAreaElement, r: ListEdit, setValue: (v: string) => void): void {
  const old = t.value, most = Math.min(old.length, r.value.length)
  let head = 0, tail = 0
  while (head < most && old[head] === r.value[head]) head++
  while (tail < most - head && old[old.length - 1 - tail] === r.value[r.value.length - 1 - tail]) tail++
  if (old !== r.value) {
    const text = r.value.slice(head, r.value.length - tail)
    t.focus()
    t.setSelectionRange(head, old.length - tail)
    document.execCommand(text ? 'insertText' : 'delete', false, text)
    // 바로 그려서 커서를 옮긴다 (다음 프레임까지 미루면 그사이 친 글자가 엉뚱한 자리에 들어간다)
    if (t.value !== r.value) flushSync(() => setValue(r.value))
  }
  t.setSelectionRange(r.start, r.end)
}

/** 글 꾸미기: ⌘B 굵게 · ⌘E 코드, 글을 고른 채 " · ` · * 를 치면 감싸기. 처리했으면 true. 한글 조합 중에는 건드리지 않는다 */
export function onMarkKey(e: KeyboardEvent<HTMLTextAreaElement>, setValue: (v: string) => void): boolean {
  if (e.nativeEvent.isComposing || e.altKey) return false
  const t = e.currentTarget, cmd = e.metaKey || e.ctrlKey
  const mark = !cmd || e.shiftKey ? null : letterKey(e.nativeEvent, 'b') ? '**' : letterKey(e.nativeEvent, 'e') ? '`' : null
  const r = mark ? toggleMark(t.value, t.selectionStart, t.selectionEnd, mark) : cmd ? null : wrapOnKey(t.value, t.selectionStart, t.selectionEnd, e.key)
  if (!r) return false
  e.preventDefault()
  applyEdit(t, r, setValue)
  return true
}

/** 복사 · 잘라내기: 이 입력란에서만 보이는 「• 」를 「- 」로 바꿔 담는다. 바꿀 것이 없으면 브라우저에 맡긴다 */
export function onListCopy(e: ClipboardEvent<HTMLTextAreaElement>): void {
  const t = e.currentTarget, raw = t.value.slice(t.selectionStart, t.selectionEnd)
  const text = copiedBullets(t.value.slice(0, t.selectionStart), raw)
  if (e.defaultPrevented || text === raw) return
  e.clipboardData.setData('text/plain', text)
  e.preventDefault()
  if (e.type === 'cut') document.execCommand('delete')
}

/**
 * 글 입력칸에서 목록 쓰기 (Claude 채팅 입력처럼): "- "로 시작한 줄에서 Enter는 다음 항목, 빈 항목에서 Enter는 목록 끝,
 * Tab / Shift+Tab은 들여쓰기 / 내어쓰기. bullets면 줄 맨 앞의 「- 」 · 「* 」를 글머리 「• 」로 보인다(보낼 때 bulletsToMarkdown으로 되돌림. 대화 입력란, 그 밖의 여러 줄 입력란은 ListArea.tsx). 처리했으면 true. 한글 조합 중이거나 ⌘·Ctrl·Alt·Shift+Enter는 건드리지 않는다
 */
export function onListKey(e: KeyboardEvent<HTMLTextAreaElement>, setValue: (v: string) => void, o: { bullets?: boolean } = {}): boolean {
  if (e.nativeEvent.isComposing || e.metaKey || e.ctrlKey || e.altKey || (e.key !== 'Tab' && e.shiftKey)) return false
  const t = e.currentTarget
  const r = e.key === ' ' ? (o.bullets ? bulletOnSpace(t.value, t.selectionStart, t.selectionEnd) : null)
    : e.key === 'Enter' || e.key === 'Tab' ? listKey(t.value, t.selectionStart, t.selectionEnd, e.key, e.shiftKey) : null
  if (!r) return false
  e.preventDefault()
  applyEdit(t, r, setValue)
  return true
}

/**
 * 붙여 넣는 글의 「- 」 목록을 친 글처럼 「• 」로 넣는다 (12/26). insertText라 ⌘Z로 되돌린다. value = 넣을 글을 앞에서 바꿨을 때(대화 입력란의 링크).
 * 바꿀 것이 없거나 브라우저가 넣지 못하면 원래 붙여넣기에 맡긴다
 */
export function onListPaste(e: ClipboardEvent<HTMLTextAreaElement>, value?: string): void {
  if (e.defaultPrevented) return
  const plain = e.clipboardData.getData('text/plain')
  const el = e.currentTarget
  const next = pastedBullets(el.value.slice(0, el.selectionStart), (value ?? plain).replace(/\r\n?/g, '\n'))
  if (next !== plain && document.execCommand('insertText', false, next)) e.preventDefault()
}
