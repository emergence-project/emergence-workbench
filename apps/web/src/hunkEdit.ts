import { useEffect, useSyncExternalStore } from 'react'
import type { EditHunk, EditReview, EditTarget } from './api'
import { draftSource } from './unsent'

/**
 * 수정 검토에서 변경사항에 적던 글(「수정」의 글 · 묻기 글)을 쥔다. 수정 검토 화면과 좁은 칸의 작은 검토가 함께 쓴다.
 * 서버의 변경사항 id는 문단의 자리 번호라 하나를 정하면 나머지도 바뀐다. 그래서 적기 시작한 때의 글(전 · 후 · 절)과 그런 것이 몇 가운데 몇째인지를 함께 쥐고,
 * 바뀐 목록에서 하나로 정해질 때만 잇는다. 정해지지 않으면 말없이 붙이지도 지우지도 않고 「적던 글이 남아 있습니다」(LeftDrafts.tsx)로 보인다.
 * 앱을 새로 열면 없어진다 (unsent.ts: 쥐는 동안은 저절로 하는 새로 고침을 미룬다)
 */
type Place = Pick<EditHunk, 'base' | 'current' | 'section'>
type Review = Pick<EditReview, 'key' | 'title' | 'target'> & { hunks: readonly EditHunk[] }
/** 적기 시작한 때의 자리: 전 · 후 · 절이 같은 변경사항 of개 가운데 n째, 전 글이 같은 것은 ofBase개 */
export interface Anchor { base: string; seen: string; section?: string; n: number; of: number; ofBase: number }
export interface HunkDraft extends Anchor { id: number; review: string; title: string; target: EditTarget; kind: 'edit' | 'ask'; text: string; left?: true }

const alike = (h: Place, base: string, current: string, section?: string) => h.base === base && h.current === current && h.section === section

export function anchorOf(h: Place, hunks: readonly Place[]): Anchor {
  const same = hunks.filter((x) => alike(x, h.base, h.current, h.section))
  return { base: h.base, seen: h.current, ...(h.section !== undefined && { section: h.section }), n: same.indexOf(h), of: same.length, ofBase: hunks.filter((x) => x.base === h.base).length }
}

/** 쥔 글의 변경사항. 하나로 정해지지 않으면 없다 */
export function hunkOf<H extends Place>(a: Anchor, hunks: readonly H[]): H | undefined {
  const same = hunks.filter((h) => alike(h, a.base, a.seen, a.section))
  // 글이 똑같은 것이 여럿이었는데 수가 달라졌으면 어느 것이 정해졌는지 알 수 없다
  if (same.length) return same.length === a.of ? same[a.n] : undefined
  // 적는 사이 후 글이 바뀌었다: 전 글이 하나뿐이면 그 문단이다. 새 문단은 전 글이 없어 알 수 없다
  const byBase = a.base && a.ofBase === 1 ? hunks.filter((h) => h.base === a.base) : []
  return byBase.length === 1 ? byBase[0] : undefined
}

/** 화면에서 줄을 잇는 이름 (React key · 펼침 · 묻기 열림): 전 글, 새 문단이면 후 글. 적던 글은 여기에 매지 않는다 */
export function hunkKeys(hunks: readonly Place[]): string[] {
  const seen = new Map<string, number>()
  return hunks.map((h) => {
    const name = h.base ? `전 ${h.base}` : `후 ${h.current}`, n = seen.get(name) ?? 0
    seen.set(name, n + 1)
    return `${n} ${name}`
  })
}

const drafts = new Map<number, HunkDraft>()
const listeners = new Set<() => void>()
let version = 0, last = 0
const changed = () => { version++; listeners.forEach((f) => f()) }
/** 열어 두기만 한 「수정」은 잃을 글이 없다 */
const written = (d: HunkDraft) => (d.kind === 'edit' ? d.text !== d.seen : !!d.text.trim())
draftSource(() => [...drafts.values()].some(written))

export function dropHunkDraft(id: number): void { if (drafts.delete(id)) changed() }

/** 이 변경사항에 적던 글 */
export const draftAt = (rv: Review, h: EditHunk, kind: HunkDraft['kind']): HunkDraft | undefined =>
  [...drafts.values()].find((d) => d.review === rv.key && d.kind === kind && !d.left && hunkOf(d, rv.hunks) === h)

export function writeHunkDraft(rv: Review, h: EditHunk, kind: HunkDraft['kind'], text: string): void {
  const old = draftAt(rv, h, kind), id = old?.id ?? ++last
  if (kind === 'ask' && !text) { dropHunkDraft(id); return }
  drafts.set(id, old ? { ...old, text } : { ...anchorOf(h, rv.hunks), id, review: rv.key, title: rv.title, target: rv.target, kind, text })
  changed()
}

/** 새 목록을 받았다: 이을 곳이 정해지지 않는 글은 남은 글로 둔다(뒤의 목록에서 다시 붙지 않게). hunks가 비면 검토가 끝난 것이다 */
export function settleHunkDrafts(review: string, hunks: readonly EditHunk[]): void {
  let moved = false
  for (const d of [...drafts.values()]) {
    if (d.review !== review || d.left || hunkOf(d, hunks)) continue
    if (written(d)) drafts.set(d.id, { ...d, left: true })
    else drafts.delete(d.id)
    moved = true
  }
  if (moved) changed()
}

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
const useVersion = () => useSyncExternalStore(subscribe, () => version, () => version)

/** rv: undefined는 읽는 중, null은 다 검토함 */
export function useSettledDrafts(review: string, rv: EditReview | null | undefined): void {
  useEffect(() => { if (rv !== undefined) settleHunkDrafts(review, rv?.hunks ?? []) }, [review, rv])
}

/** 보일 남은 글: 이을 곳을 잃은 것과, 검토가 끝나 목록(open)에서 빠진 노트의 것 */
export const leftDrafts = (match: (tg: EditTarget) => boolean, open: readonly string[]): HunkDraft[] =>
  [...drafts.values()].filter((d) => match(d.target) && (d.left || !open.includes(d.review)) && written(d))

export function useLeftDrafts(match: (tg: EditTarget) => boolean, open: readonly string[]): HunkDraft[] {
  useVersion()
  return leftDrafts(match, open)
}

/** 「수정」이 열린 것들 (본문이 그 문단을 편집기로 바꾼다). 값 = 적는 사이 그 문단이 바뀌었다 */
export function useOpenEdits(list: readonly { id: string; at: { rv: Review; h: EditHunk } }[]): ReadonlyMap<string, boolean> {
  useVersion()
  return new Map(list.flatMap(({ id, at }) => { const d = draftAt(at.rv, at.h, 'edit'); return d ? [[id, d.seen !== at.h.current] as const] : [] }))
}

/** 변경사항 하나에 적는 글. text가 null이면 적던 것이 없다. moved = 적는 사이 에이전트가 그 문단을 다시 바꾸었다. close는 id로 지워, 그사이 목록이 바뀌어도 듣는다 */
export function useHunkDraft(rv: Review, h: EditHunk, kind: HunkDraft['kind']) {
  useVersion()
  const d = draftAt(rv, h, kind)
  return {
    text: d?.text ?? null,
    moved: !!d && d.seen !== h.current,
    write: (text: string) => writeHunkDraft(rv, h, kind, text),
    close: () => { if (d) dropHunkDraft(d.id) },
  }
}
