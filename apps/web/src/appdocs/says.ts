import { useSyncExternalStore } from 'react'
import { t } from '../i18n'
import { tiny } from '../noteScreen'
import { obj, store } from '../store'

/**
 * 글의 자리마다 적은 의견 (명세 177 PR 3): 보내기 전까지 글마다 이 브라우저에만 남는다. 다른 화면을 보고 와도, 앱을 다시 열어도 남는다.
 * 하단 띠가 한 글의 의견을 모두 묶어 한 요청으로 보낸다 (SayParts.tsx)
 */
export interface DocSay {
  id: string; words: string
  /** 사람과 에이전트가 읽는 자리: 칸이나 절의 이름. 글 전체면 빈 글 */ part: string
  /** 그 자리의 글: 고른 글, 물음, 조건 */ quote: string
  /** 물음이나 조건의 번호: 그 카드 아래에 보인다 */ item?: string
  /** 의견을 둘 문단의 글(sayBlock)과 같은 글 가운데 몇째인지 */ block?: string; nth?: number
}
const KEY = 'rw-doc-says:', CHANGED = 'rw:doc-says'
const read = (v: unknown): DocSay[] | undefined => (Array.isArray(v) ? v.flatMap((x) => {
  const o = obj(x)
  if (typeof o?.id !== 'string' || typeof o.words !== 'string' || typeof o.part !== 'string' || typeof o.quote !== 'string') return []
  return [{ id: o.id, words: o.words, part: o.part, quote: o.quote, ...(typeof o.item === 'string' && { item: o.item }), ...(typeof o.block === 'string' && { block: o.block, nth: typeof o.nth === 'number' ? o.nth : 0 }) }]
}) : undefined)
export const docSays = (path: string): DocSay[] => store.get<DocSay[]>(KEY + path, [], read)
function put(path: string, list: DocSay[]) {
  if (list.length) store.set(KEY + path, list); else store.remove(KEY + path)
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGED))
}
/** 고치는 중인 의견. 한 번에 하나다 */
const open = tiny<string | null>(null)
export const closeSay = () => open.set(null)
export const editSay = (id: string) => open.set(id)
export const useOpenSay = () => useSyncExternalStore(open.subscribe, open.get, () => null)

/** 그 자리에 입력란을 연다. 적지 않고 둔 다른 입력란은 없앤다 */
export function startSay(path: string, at: Omit<DocSay, 'id' | 'words'>): void {
  const id = crypto.randomUUID()
  put(path, [...docSays(path).filter((x) => x.words.trim()), { ...at, id, words: '' }])
  open.set(id)
}
export const writeSay = (path: string, id: string, words: string) => put(path, docSays(path).map((x) => (x.id === id ? { ...x, words } : x)))
export const dropSays = (path: string, ids: readonly string[]) => put(path, docSays(path).filter((x) => !ids.includes(x.id)))
const listen = (f: () => void) => { window.addEventListener(CHANGED, f); window.addEventListener('storage', f); return () => { window.removeEventListener(CHANGED, f); window.removeEventListener('storage', f) } }
/** 그 글들의 의견. 바뀔 때마다 다시 그린다 */
export function useSays(paths: readonly string[]): { path: string; says: DocSay[] }[] {
  const all = useSyncExternalStore(listen, () => JSON.stringify(paths.map((p) => docSays(p))), () => '[]')
  return (JSON.parse(all) as DocSay[][]).map((says, i) => ({ path: paths[i]!, says }))
}
/** 보낼 것: 글이 있는 의견 */
export const written = (list: readonly { path: string; says: DocSay[] }[]) => list.map((x) => ({ path: x.path, says: x.says.filter((s) => s.words.trim()) })).filter((x) => x.says.length)

/** 에이전트가 받는 말: 의견마다 자리와 그 자리의 글, 적은 말 */
export const saysText = (says: readonly DocSay[]): string => `${t('글의 자리마다 적은 의견입니다. 질문이면 답해 주세요.', 'Comments on places in the document. If one is a question, answer it.')}\n\n${says.map((s, i) =>
  `${i + 1}. ${s.part || t('글 전체', 'The whole doc')}${s.quote ? ` · 「${s.quote}」` : ''}\n${s.words.trim()}`).join('\n\n')}`

// ---------- 글의 자리 ----------
const BLOCK = 'li, p, h1, h2, h3, h4, h5, h6, td, th, pre'
export const SAY_HOST = 'ad-say-host'
const squash = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()
const cut = (s: string) => (s.length > 160 ? `${s.slice(0, 159)}…` : s)
/** 그 문단의 글: 안에 든 목록과 의견은 뺀다 */
export function blockText(el: Element): string {
  if (!el.querySelector(`ul, ol, .${SAY_HOST}`)) return squash(el.textContent)
  const copy = el.cloneNode(true) as Element
  copy.querySelectorAll(`ul, ol, .${SAY_HOST}`).forEach((x) => x.remove())
  return squash(copy.textContent)
}
const own = (root: Element, sel: string) => [...root.querySelectorAll(sel)].filter((x) => x.closest('[data-say-root]') === root && !x.closest(`.${SAY_HOST}`))
const sameBlocks = (root: Element, text: string) => own(root, BLOCK).filter((x) => blockText(x) === text)
/** 의견을 둘 문단. 글이 바뀌어 없으면 null */
export const sayBlock = (root: Element, s: Pick<DocSay, 'block' | 'nth'>): Element | null => { const found = s.block ? sameBlocks(root, s.block) : []; return found[s.nth ?? 0] ?? found[0] ?? null }
/** 그 번호의 물음이나 조건이 화면에 있다 */
export const hasItem = (root: Element, item: string) => own(root, '[data-say-item]').some((x) => x.getAttribute('data-say-item') === item)
/** 문단 바로 아래. 목록 항목이면 그 항목 안, 딸린 목록의 앞이고, 표면 표의 아래다 */
export function placeHost(block: Element, host: Element): void {
  const table = block.matches('td, th') ? block.closest('table') : null, li = block.closest('li')
  const [parent, next] = table ? [table.parentNode, table.nextSibling] : block === li ? [li, [...li.children].find((x) => x.matches('ul, ol')) ?? null] : [block.parentNode, block.nextSibling]
  // 이미 그 자리면 두고, 같은 문단의 앞선 의견 뒤에 놓는다
  let at = next
  while (at instanceof Element && at.classList.contains(SAY_HOST)) { if (at === host) return; at = at.nextSibling }
  if (block === li && host.parentNode === li) return
  parent?.insertBefore(host, at)
}
/** 화면에서 고른 글의 자리. 앱 문서의 글 안이 아니면 null */
export function pickedSay(start: Element, picked: string): { path: string; at: Omit<DocSay, 'id' | 'words'> } | null {
  const root = start.closest('[data-say-root]'), path = root?.getAttribute('data-say-root')
  if (!root || !path || start.closest(`.${SAY_HOST}, .cn-edit`)) return null
  const part = start.closest('[data-ui="명세의 칸"]')?.querySelector('h2')?.textContent
    ?? own(root, 'h1, h2, h3, h4, h5, h6').filter((h) => h.contains(start) || !!(h.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING)).at(-1)?.textContent
  const at = { part: squash(part), quote: cut(squash(picked)) }, card = start.closest('[data-say-item]')
  if (card && root.contains(card)) return { path, at: { ...at, item: card.getAttribute('data-say-item')! } }
  const el = start.closest(BLOCK), block = el && root.contains(el) ? blockText(el) : ''
  return { path, at: { ...at, ...(el && block && { block, nth: Math.max(0, sameBlocks(root, block).indexOf(el)) }) } }
}
