import { useEffect, useRef, useState } from 'react'
import type { EditHunk } from './api'
import { forgetKept, useKept } from './keptEdit'

/**
 * 수정 검토에서 바뀐 곳에 적던 글(「수정」의 글 · 묻기 글)을 지킨다. 수정 검토 화면과 좁은 칸의 작은 검토가 함께 쓴다.
 * 서버의 바뀐 곳 id는 문단의 자리 번호라, 다른 곳을 승인하거나 되돌리면 바뀐다. 그 id로 줄을 이으면 줄이 새로 만들어져 적던 글이 사라졌다.
 */

/** 바뀐 곳의 변하지 않는 이름: 고치기 전 글. 새 문단은 전 글이 없으니 든 절과 바로 앞 문단으로 가린다 */
export function hunkScopes(review: string, hunks: readonly Pick<EditHunk, 'base' | 'section' | 'prev'>[]): string[] {
  const seen = new Map<string, number>()
  return hunks.map((h) => {
    const name = JSON.stringify(h.base ? ['edit', review, h.base] : ['edit', review, '', h.section ?? '', h.prev ?? ''])
    const n = seen.get(name) ?? 0
    seen.set(name, n + 1)
    return n ? `${name}#${n}` : name
  })
}

/** 검토가 끝나 목록에서 빠진 곳의 글은 지운다 (쥐고 있으면 앱의 새로 고침을 계속 미룬다). 읽는 중(null)이거나 다른 노트로 옮긴 것은 끝난 것이 아니다 */
export function useForgetGone(review: string, scopes: readonly string[] | null): void {
  const last = useRef<{ review: string; scopes: readonly string[] } | null>(null)
  useEffect(() => {
    if (!scopes) return
    if (last.current?.review === review) for (const s of last.current.scopes) if (!scopes.includes(s)) forgetKept(s)
    last.current = { review, scopes }
  })
}

/** 「수정」의 글. text가 null이면 닫혀 있다. moved = 적는 사이 에이전트가 그 문단을 다시 바꾸었다 */
export function useHunkEdit(scope: string, current: string) {
  const [kept, setKept] = useKept<{ text: string; seen: string } | null>(scope, 'edit', null)
  const [open, setOpen] = useState(kept !== null)
  return {
    text: open ? kept?.text ?? current : null,
    moved: open && !!kept && kept.seen !== current,
    start: () => setOpen(true),
    write: (text: string) => setKept((k) => (text === current ? null : { text, seen: k?.seen ?? current })),
    close: () => { setKept(null); setOpen(false) },
  }
}
