import { useEffect } from 'react'
import { rangeHtml, rangeMarkdown } from './copyMarkdown'
import { letterKey } from './letterKey'

/**
 * 대화에서 고르기와 복사 (12/29 사용자 「복사시 대화란 내에서만 선택됨」 · 「아이테마이즈 기능 유지」).
 * - 대화 줄에서 시작한 고르기는 대화 줄 안에 머문다: 끌어서 옆 칸이나 입력란으로 나가도, ⌘A를 눌러도.
 * - 대화와 메모 글(.memo-text)을 복사하면 목록 · 굵게 · 코드 · 수식 · 표가 마크다운으로 남는다.
 * 문서에 한 번만 건다 (App.tsx): 대화가 여럿 떠 있어도 고른 글이 든 대화만 다룬다
 */

/** 고르기가 머물 칸: 에이전트 대화의 줄들 · 피드백의 주고받은 글. 크게 보기 창은 대화 줄 안에 그려지지만 제 칸이다 */
const ROOM = '.ac-items, .fbt-list, .gallery'
const FIELD = 'input, textarea, select, [contenteditable="true"]'
const elementOf = (n: Node | null) => (n instanceof Element ? n : n?.parentElement ?? null)
const roomOf = (n: Node | null) => { const e = elementOf(n)?.closest(ROOM); return e && !e.matches('.gallery') ? e : null }

/** 고르기가 칸 밖으로 나갔으면 칸의 처음이나 끝까지로 줄인다 */
function keepInside(s: Selection, room: Element): void {
  const { anchorNode, focusNode } = s
  if (!anchorNode || !focusNode || !room.contains(anchorNode) || room.contains(focusNode)) return
  const inside = document.createRange()
  inside.selectNodeContents(room)
  const after = inside.comparePoint(focusNode, s.focusOffset) > 0
  s.extend(room, after ? room.childNodes.length : 0)
}

function onCopy(e: ClipboardEvent): void {
  const s = window.getSelection()
  if (e.defaultPrevented || !e.clipboardData || !s?.rangeCount || s.isCollapsed || (e.target instanceof Element && e.target.closest(FIELD))) return
  const room = roomOf(s.anchorNode)
  if (room) keepInside(s, room)
  const range = s.getRangeAt(0)
  if (!room && !elementOf(range.startContainer)?.closest('.memo-text')) return
  const text = rangeMarkdown(range)
  if (!text) return
  e.clipboardData.setData('text/plain', text)
  e.clipboardData.setData('text/html', rangeHtml(range))
  e.preventDefault()
}

export function useChatSelection(): void {
  useEffect(() => {
    let room: Element | null = null
    const done = () => {
      if (!room) return
      const s = window.getSelection()
      if (s) keepInside(s, room)
      document.body.classList.remove('picking-in-room')
      room.classList.remove('picking')
      room = null
    }
    // 끄는 동안 칸 밖의 글은 고를 수 없게 해 두고(styles/agent-chats.css), 놓으면 범위를 칸 안으로 줄인다
    const down = (e: PointerEvent) => {
      done()
      const at = e.target instanceof Element ? e.target : null
      if (e.button !== 0 || e.pointerType === 'touch' || !at || at.closest(FIELD)) return
      room = roomOf(at)
      if (!room) return
      document.body.classList.add('picking-in-room')
      room.classList.add('picking')
    }
    const all = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.defaultPrevented || !letterKey(e, 'a') || elementOf(document.activeElement)?.closest(FIELD)) return
      const s = window.getSelection(), here = roomOf(s?.anchorNode ?? null)
      if (!s || !here) return
      e.preventDefault()
      s.selectAllChildren(here)
    }
    document.addEventListener('pointerdown', down, true)
    window.addEventListener('pointerup', done, true)
    window.addEventListener('pointercancel', done, true)
    window.addEventListener('blur', done)
    document.addEventListener('keydown', all)
    document.addEventListener('copy', onCopy)
    return () => {
      done()
      document.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointerup', done, true)
      window.removeEventListener('pointercancel', done, true)
      window.removeEventListener('blur', done)
      document.removeEventListener('keydown', all)
      document.removeEventListener('copy', onCopy)
    }
  }, [])
}
