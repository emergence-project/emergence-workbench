import { useSyncExternalStore } from 'react'
import { splitFront, type DocHunk } from '@rw/core'
import { obj, store } from '../store'

/**
 * 고치다 만 글 (명세 133 PR 5): 저장하지 않은 글을 이 브라우저에만 남긴다. 저장하거나 버리거나 처음 글로 되돌리면 사라진다.
 * 한 글에 하나. base = 고치기 시작한 때의 온 글(머리말까지), body = 쓰던 본문
 */
export interface DocDraft {
  path: string; title: string; base: string; body: string; at: number
  /** 여파를 물은 때의 본문과 그 물음의 id: 그 뒤 또 고치면 답은 지난 글의 것이다 */
  asked?: { id: string; body: string }
  /** 바뀐 main의 글에 얹지 못한 내 줄: 저장하거나 버릴 때까지 남긴다 */
  missed?: DocHunk[]
}
const KEY = 'rw-doc-draft:', CHANGED = 'rw:doc-drafts'
const read = (v: unknown): DocDraft | undefined => {
  const o = obj(v)
  if (typeof o?.path !== 'string' || typeof o.title !== 'string' || typeof o.base !== 'string' || typeof o.body !== 'string' || typeof o.at !== 'number') return undefined
  const a = obj(o.asked), lines = (x: unknown) => (Array.isArray(x) ? x.filter((l) => typeof l === 'string') : [])
  const missed = (Array.isArray(o.missed) ? o.missed : []).flatMap((x) => { const h = obj(x); return typeof h?.at === 'number' && typeof h.to === 'number' ? [{ at: h.at, to: h.to, del: lines(h.del), add: lines(h.add) }] : [] })
  return { path: o.path, title: o.title, base: o.base, body: o.body, at: o.at, ...(typeof a?.id === 'string' && typeof a.body === 'string' && { asked: { id: a.id, body: a.body } }), ...(missed.length && { missed }) }
}
export const docDraft = (path: string): DocDraft | null => store.get<DocDraft | null>(KEY + path, null, read)
export const docDrafts = (): DocDraft[] => store.keys(KEY).flatMap((k) => docDraft(k.slice(KEY.length)) ?? []).sort((a, b) => b.at - a.at)
const said = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGED)) }
export function dropDraft(path: string): void { store.remove(KEY + path); said() }
/** 남겼으면 true. 처음 글과 같고 얹지 못한 줄도 없으면 남길 것이 없다 */
export function keepDraft(d: DocDraft): boolean {
  if (splitFront(d.base).body === d.body && !d.missed?.length) { dropDraft(d.path); return true }
  const ok = store.trySet(KEY + d.path, d)
  said()
  return ok
}
const listen = (f: () => void) => { window.addEventListener(CHANGED, f); window.addEventListener('storage', f); return () => { window.removeEventListener(CHANGED, f); window.removeEventListener('storage', f) } }
/** 남긴 글이 바뀔 때마다 다시 그린다 */
export function useDrafts(): DocDraft[] {
  useSyncExternalStore(listen, () => docDrafts().map((d) => `${d.path}:${d.at}`).join('\n'), () => '')
  return docDrafts()
}

// ---------- 다른 화면에서 편집기를 연다 ----------
export interface EditAsk { path: string; how: 'edit' | 'words'; /** 이 글이 있는 줄에서 연다 */ line?: string }
let asked: EditAsk | null = null
/** 글로 가기 바로 앞에 부른다: 그 글이 열리며 한 번 읽는다 */
export const askEdit = (a: EditAsk) => { asked = a }
export const editAsked = (path: string): EditAsk | null => (asked?.path === path ? asked : null)
/** 읽은 뒤에 지운다 (화면이 그려진 다음) */
export const doneAsking = () => { asked = null }
