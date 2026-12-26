import { useSyncExternalStore } from 'react'
import { docHunks, hasChange, mergeDoc, splitFront, withBody, type DocHunk } from '@rw/core'
import { flash } from '../flash'
import { t } from '../i18n'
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
/** 보내지 못하고 돌아온 글을 남긴다. 이미 쓰던 글이 있으면 덮지 않고 그 위에 얹는다. 같은 줄을 고쳐 얹지 못한 줄은 missed에 남는다 */
export function joinDraft(path: string, title: string, back: { base: string; text: string; missed?: DocHunk[] }): boolean {
  const had = docDraft(path), at = Date.now(), was = splitFront(back.base), is = splitFront(back.text)
  // 편집기는 본문만 고친다: 속성에서 바꾼 줄은 얹지 못한 줄로 남긴다
  const left = [...(had?.missed ?? []), ...(back.missed ?? []), ...docHunks(was.front, is.front)], keep = (d: DocDraft, more: DocHunk[] = []) => { const missed = [...left, ...more]; return keepDraft({ ...d, at, ...(missed.length && { missed }) }) }
  if (!had) return keep({ path, title, base: back.base, body: is.body, at })
  const mine = withBody(had.base, had.body), text = was.front + is.body
  // 돌아온 고침 위에서 쓰던 글이면 이미 그 고침이 들어 있다. 처음 글에서는 빼야 새 글 위에 얹을 때 함께 옮겨진다. 빼지 못한 줄은 옮겨지지 않으니 따로 남긴다
  if (hasChange(back.base, text, had.base)) { const m = mergeDoc(text, back.base, had.base); return keep({ ...had, base: m.text }, m.missed.map((h) => ({ at: h.to, to: h.at, del: h.add, add: h.del }))) }
  const m = mergeDoc(back.base, text, mine)
  return keep({ ...had, body: splitFront(m.text).body }, m.missed)
}
/** 버리거나 막혀 돌아온 글을 초안에 남긴다. 편집기에서 바로 잇지 못하면(폰 · 속성까지 고친 글) 「변경사항」으로 보일 것을 준다 */
export function takeBack(path: string, title: string, back: { base: string; text: string }, phone: boolean): { from: string; to: string; note: string } | null {
  joinDraft(path, title, back)
  const front = splitFront(back.base).front !== splitFront(back.text).front
  if (!phone && !front) return null
  return { from: back.base, to: back.text, note: front ? t('적지 못한 내용입니다. 이 기기에 남겨 두었습니다. 속성은 초안에 얹지 못하니 아래를 보고 다시 고칩니다.', 'This was not written. It is kept on this device. The editor does not carry properties, so change them again from the lines below.') : t('적지 못한 내용입니다. 이 기기에 남겨 두었습니다.', 'This was not written. It is kept on this device.') }
}
/** 사용자가 버린 글: 바로 지우고, 잘못 눌렀으면 되살린다 */
export function discardDraft(path: string): void {
  const d = docDraft(path)
  dropDraft(path)
  if (d) flash(t('고치던 글을 버렸습니다', 'Edit discarded'), { label: t('복원', 'Restore'), run: () => { joinDraft(path, d.title, { base: d.base, text: withBody(d.base, d.body), ...(d.missed && { missed: d.missed }) }) } })
}
const listen = (f: () => void) => { window.addEventListener(CHANGED, f); window.addEventListener('storage', f); return () => { window.removeEventListener(CHANGED, f); window.removeEventListener('storage', f) } }
/** 남긴 글이 바뀔 때마다 다시 그린다 */
export function useDrafts(): DocDraft[] {
  useSyncExternalStore(listen, () => docDrafts().map((d) => `${d.path}:${d.at}`).join('\n'), () => '')
  return docDrafts()
}

// ---------- 다른 화면에서 편집기를 연다 ----------
export interface EditAsk { path: string; how: 'edit' | 'words'; /** 이 글이 있는 줄에서 연다 */ line?: string; /** 닫으면 온 화면(소개의 글)으로 돌아간다 */ back?: boolean }
let asked: EditAsk | null = null
/** 글로 가기 바로 앞에 부른다: 그 글이 열리며 한 번 읽는다 */
export const askEdit = (a: EditAsk) => { asked = a }
export const editAsked = (path: string): EditAsk | null => (asked?.path === path ? asked : null)
/** 읽은 뒤에 지운다 (화면이 그려진 다음) */
export const doneAsking = () => { asked = null }
