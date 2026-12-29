import { useEffect, useRef, useState, type RefObject } from 'react'
import type { ImageIn } from './api'

/**
 * 에이전트 입력란에 파일 끌어 놓기 (12/2 「그림 파일 드롭이 안 된다」, 12/26부터 그림이 아닌 파일도: chatFiles.ts).
 * - 놓을 자리는 입력란만이 아니라 그 입력란이 든 대화 칸 전체(`DROP_ZONE`): 대화 줄 위에 놓아도 입력란에 붙는다 (Claude 앱처럼).
 * - dragenter도 받는다: dragover만 받으면 표준(HTML 끌어 놓기 처리 모형)과 WebKit(맥 데스크톱 앱 · Safari)은 들어올 때 놓을 자리를
 *   body로 넘기고, 글 칸(textarea)은 파일을 글로 받으려 해 첫 순간 입력란이 놓을 자리가 되지 않는다.
 * - 창의 다른 곳에 놓은 파일은 막는다(`guardFileDrops`): 막지 않으면 브라우저는 창을 그 파일로 넘기고(쓰던 글이 사라짐),
 *   데스크톱 앱은 그 주소를 밖(미리보기 등)으로 연다.
 */

/** 입력란이 든 대화 칸: 연 대화 · 오른쪽 패널 · 새 대화와 중앙 시작 화면. 없으면 입력란 자신 */
export const DROP_ZONE = '.ac-chat, .ac-panel, .ac-start'

/** 끄는 것에 파일이 있나. 끄는 동안에는 파일 내용은 못 보고 종류 이름만 보인다 */
export const hasFiles = (dt: { types?: ArrayLike<string> | null } | null | undefined): boolean =>
  !!dt?.types && Array.from(dt.types).includes('Files')

const TYPE: Record<string, ImageIn['type'] | undefined> = { 'image/png': 'image/png', 'image/jpeg': 'image/jpeg', 'image/gif': 'image/gif', 'image/webp': 'image/webp' }
// Finder에서 끌어 온 파일은 종류(type)가 비어 올 때가 있어 확장자로도 본다
const EXT_TYPE: Record<string, ImageIn['type'] | undefined> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }
/** 붙일 수 있는 그림의 종류 (png · jpeg · gif · webp), 아니면 없음 */
export const imageType = (f: { type: string; name: string }): ImageIn['type'] | undefined =>
  f.type ? TYPE[f.type] : EXT_TYPE[f.name.split('.').pop()?.toLowerCase() ?? '']

/** 글을 고치는 칸(노트 편집기 등)은 파일 놓기를 스스로 처리하니 건드리지 않는다 */
const editable = (t: EventTarget | null) => typeof Element !== 'undefined' && t instanceof Element && !!t.closest('[contenteditable="true"], .cm-editor')

/**
 * 창 어디에 파일을 놓아도 창이 그 파일로 넘어가지 않게 한다 (main.tsx에서 한 번).
 * 놓을 자리(입력란 · 자료 · 논문 · 그림 등)가 먼저 받으면(preventDefault) 그대로 두고, 아무도 받지 않은 파일만
 * 「놓을 수 없음」(dropEffect none)으로 보이고 놓아도 아무 일이 없다
 */
const isDrag = (e: Event): e is DragEvent => 'dataTransfer' in e

export function guardFileDrops(target: EventTarget = window): () => void {
  const stop = (d: Event) => {
    if (!isDrag(d) || d.defaultPrevented || !hasFiles(d.dataTransfer) || editable(d.target)) return
    d.preventDefault()
    if (d.type !== 'drop' && d.dataTransfer) d.dataTransfer.dropEffect = 'none'
  }
  for (const type of ['dragenter', 'dragover', 'drop']) target.addEventListener(type, stop)
  return () => { for (const type of ['dragenter', 'dragover', 'drop']) target.removeEventListener(type, stop) }
}

/**
 * 입력란(root)이 든 대화 칸에 파일을 끌어 놓으면 onFiles. 끄는 동안 over = true (입력란이 놓을 자리로 보인다).
 * 안쪽 칸이 먼저 받은 것(defaultPrevented)은 건드리지 않는다
 */
export function useFileDrop(root: RefObject<HTMLElement | null>, onFiles: (files: File[]) => void): boolean {
  const [over, setOver] = useState(false)
  const take = useRef(onFiles)
  take.current = onFiles
  useEffect(() => {
    const el = root.current
    if (!el) return
    const zone = el.closest<HTMLElement>(DROP_ZONE) ?? el
    // 칸 안의 자식 사이를 지날 때마다 enter · leave가 오므로 센다. 놓거나 창 밖으로 나가면 처음으로
    let depth = 0
    const reset = () => { depth = 0; setOver(false) }
    const mine = (e: DragEvent) => !e.defaultPrevented && hasFiles(e.dataTransfer)
    const enter = (e: DragEvent) => { if (!mine(e)) return; e.preventDefault(); depth++; setOver(true) }
    const overIt = (e: DragEvent) => { if (!mine(e)) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; setOver(true) }
    const leave = (e: DragEvent) => { if (!hasFiles(e.dataTransfer)) return; depth = Math.max(0, depth - 1); if (!depth) setOver(false) }
    const drop = (e: DragEvent) => {
      if (!mine(e)) return
      e.preventDefault()
      reset()
      const files = [...(e.dataTransfer?.files ?? [])]
      if (files.length) take.current(files)
    }
    const away = (e: DragEvent) => { if (e.type !== 'dragleave' || !e.relatedTarget) reset() }
    zone.addEventListener('dragenter', enter)
    zone.addEventListener('dragover', overIt)
    zone.addEventListener('dragleave', leave)
    zone.addEventListener('drop', drop)
    // 다른 곳에 놓거나 끌기를 그만두거나 창 밖으로 나가면 표시를 끈다
    window.addEventListener('drop', reset)
    window.addEventListener('dragend', reset)
    window.addEventListener('dragleave', away)
    return () => {
      zone.removeEventListener('dragenter', enter)
      zone.removeEventListener('dragover', overIt)
      zone.removeEventListener('dragleave', leave)
      zone.removeEventListener('drop', drop)
      window.removeEventListener('drop', reset)
      window.removeEventListener('dragend', reset)
      window.removeEventListener('dragleave', away)
    }
  }, [root])
  return over
}
