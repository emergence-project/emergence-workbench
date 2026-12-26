import type { ClipboardEvent, KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { bulletOnSpace, listKey, pastedBullets } from '@rw/core'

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
  // 바로 그려서 커서를 옮긴다 (다음 프레임까지 미루면 그사이 친 글자가 엉뚱한 자리에 들어간다)
  flushSync(() => setValue(r.value))
  t.setSelectionRange(r.start, r.end)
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
