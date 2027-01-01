/**
 * 수정 검토의 제안이 읽는 본문의 어디인지 찾는다 (12/27). 파일에 있는 쪽 글(아직 넣지 않은 제안은 이전 글, 이미 들어간 고침은 새 글)을
 * 본문과 같은 방법으로 떼어 그려, 글이 똑같은 덩어리가 이어진 자리를 찾는다. 그렇게 못 찾으면 앞머리 글로 문단 하나를 찾는다(suggestionText.ts)
 */
import { isInfo } from '@rw/core/contract/conceptInfo'
import { partsOf, showChange, squash, type Side } from './diffWeave'
import type { Around } from './notePreview'
import type { ReviewItem } from './reviewItems'
import { placeKey, shownHas } from './suggestionText'

/** 떼어 그린 글 (화면에 붙지 않은 요소). 같은 글이면 같은 요소를 준다 */
export type Draw = (md: string) => Element

export function drawer(render: (md: string) => string): Draw {
  const kept = new Map<string, Element>()
  return (md) => {
    const old = kept.get(md)
    if (old) return old
    // template 안에서는 그림을 받지 않는다
    const box = document.createElement('template')
    box.innerHTML = `<div class="ob-md">${render(md)}</div>`
    const el = box.content.firstElementChild!
    kept.set(md, el)
    return el
  }
}

/** 이 제안에서 본문에 자리가 있을 수 있는가: 정보의 고침과 LaTeX 노트는 없다 */
export const inBodyKind = (x: Pick<ReviewItem, 'before' | 'after' | 'target'>) =>
  !isInfo(x.before) && !isInfo(x.after) && (x.target.kind !== 'note' || x.target.file.endsWith('.md'))

/** 고치는 문단의 앞뒤 글 (번호를 노트 전체에서 세려고). 문단이 노트에 없으면(지운 문단 · 새 문단) 노트의 끝으로 본다 */
export function aroundOf(note: string, own: string): Around {
  const at = own.trim() ? note.indexOf(own) : -1
  return at < 0 ? { before: `${note}\n\n`, after: '' } : { before: note.slice(0, at), after: note.slice(at + own.length) }
}

export interface Place { own: Element[]; other: Element[]; side: Side; at?: { after?: Element; before?: Element } }

/** 그 덩어리 앞의 가까운 제목 */
function headingOf(root: Element, el: Element): string {
  let found = ''
  for (const h of root.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
    if (h === el || h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) found = squash(h)
    else break
  }
  return found
}

type Twin = NonNullable<ReviewItem['s']>['twin']

/** 이어진 덩어리들의 글이 똑같은 자리. 여럿이면 제안이 적은 차례(twin)의 것, 없으면 다른 제안이 차지하지 않은 것, 같은 절의 것을 먼저 */
function findRun(root: Element, want: readonly Element[], section: string | undefined, taken: ReadonlySet<Element>, twin?: Twin): Element[] | null {
  const text = want.map(squash), hits: Element[][] = []
  if (!text.length || !text.some(Boolean)) return null
  for (const box of [root, ...root.querySelectorAll('section.nb, ul, ol, details, blockquote')]) {
    if (box.closest('.rv-foreign')) continue
    const kids = partsOf(box), shown = kids.map(squash)
    for (let i = 0; i + text.length <= kids.length; i++) if (text.every((s, k) => s === shown[i + k] && kids[i + k]!.tagName === want[k]!.tagName)) hits.push(kids.slice(i, i + text.length))
  }
  const free = hits.filter((h) => !taken.has(h[0]!)), pool = free.length ? free : hits
  const name = section?.split(' › ').pop()?.replace(/\s+/g, '')
  if (twin) {
    const under = hits.map((hit) => ({ hit, head: headingOf(root, hit[0]!) })), named = under.filter((h) => name && h.head.includes(name))
    // 노트의 제목은 본문에 그려지지 않을 수 있다: 그 이름의 제목이 없으면 첫 제목 앞의 것
    const here = (named.length ? named : under.filter((h) => !h.head)).map((h) => h.hit)
    here.sort((a, b) => (a[0]!.compareDocumentPosition(b[0]!) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    if (here.length === twin.of) return here[twin.nth]!
  }
  return (pool.length > 1 && name ? pool.find((h) => headingOf(root, h[0]!).includes(name)) : undefined) ?? pool[0] ?? null
}

/** 한 덩어리 틀(목록 · 접은 증명) 하나만이면 그 안의 것으로: 본문에서는 이웃 항목과 한 목록이다 */
const inside = (els: Element[]) => (els.length === 1 && ['UL', 'OL', 'DETAILS'].includes(els[0]!.tagName) ? partsOf(els[0]!) : null)

function find(root: Element, md: string, draw: Draw, section: string | undefined, taken: ReadonlySet<Element>, twin?: Twin): { own: Element[]; into: boolean } | null {
  const piece = partsOf(draw(md)), hit = findRun(root, piece, section, taken, twin)
  if (hit) return { own: hit, into: false }
  const kids = inside(piece), deep = kids && findRun(root, kids, section, taken, twin)
  if (deep) return { own: deep, into: true }
  // 그리는 값이 달라 글이 조금 다르게 보이는 문단: 앞머리로 찾는다
  const key = piece.length === 1 ? placeKey(md) : ''
  const near = key ? partsOf(root).find((c) => c.tagName === piece[0]!.tagName && shownHas(squash(c), key)) : undefined
  return near ? { own: [near], into: false } : null
}

export function placeOf(root: Element, x: ReviewItem, draw: Draw, taken: ReadonlySet<Element>): Place | null {
  if (!inBodyKind(x)) return null
  const side: Side = x.edit ? 'new' : 'old', own = x.edit ? x.after : x.before, other = partsOf(draw(x.edit ? x.before : x.after))
  if (own.trim()) {
    const hit = find(root, own, draw, x.section, taken, x.s?.twin)
    if (!hit) return null
    return { own: hit.own, other: hit.into ? inside(other) ?? other : other, side }
  }
  // 문단째 지운 고침: 앞뒤의 바뀌지 않은 문단이나 붙어 있는 다른 고침 옆에
  if (!x.edit) return null
  const { rv, h } = x.edit, i = rv.hunks.findIndex((y) => y.id === h.id)
  const beside = (md: string | undefined) => (md?.trim() ? find(root, md, draw, x.section, new Set()) : null)
  const at = (hit: NonNullable<ReturnType<typeof beside>>, where: 'after' | 'before'): Place =>
    ({ own: [], other: hit.into ? inside(other) ?? other : other, side, at: where === 'after' ? { after: hit.own[hit.own.length - 1]! } : { before: hit.own[0]! } })
  const after = beside(h.prev) ?? beside(rv.hunks[i - 1]?.current)
  if (after) return at(after, 'after')
  const before = beside(h.next) ?? beside(rv.hunks[i + 1]?.current)
  return before ? at(before, 'before') : null
}

// ── 문단만 떼어 보이기: 왼쪽 「수정 검토」 화면 (ReviewNote.tsx, 12/28) ──

/** 노트 전체를 그린 글에서 이 제안의 자리 */
export interface Spot { place: Place }

/** 제안마다의 자리와, 노트의 차례로 놓은 id. 자리를 찾지 못한 것은 둘 다에 없다 */
export function spotsOf(root: Element, items: readonly ReviewItem[], draw: Draw): { spots: ReadonlyMap<string, Spot>; order: string[] } {
  const taken = new Set<Element>(), spots = new Map<string, Spot>(), anchors: { id: string; el: Element }[] = []
  for (const x of items) {
    const place = placeOf(root, x, draw, taken)
    if (!place) continue
    if (x.edit) place.own.forEach((b) => taken.add(b))
    const { own, at } = place
    spots.set(x.id, { place })
    const el = own[0] ?? at?.after ?? at?.before
    if (el) anchors.push({ id: x.id, el })
  }
  anchors.sort((a, b) => (a.el === b.el ? 0 : a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
  return { spots, order: anchors.map((a) => a.id) }
}

/** 베낀 덩어리들. 목록의 항목이면 그 목록의 틀에 담는다(글머리표와 번호가 남게). 앵커와 기록 표시는 원래 자리의 것이라 뺀다 */
function copyInto(box: Element, els: readonly Element[]): Element[] {
  const copies = els.map((el) => document.importNode(el, true)), from = els[0]?.parentElement
  for (const c of copies) for (const x of [c, ...c.querySelectorAll('[id], [data-record-id]')]) { x.removeAttribute('id'); x.removeAttribute('data-record-id') }
  if (from?.matches('ul, ol')) {
    const list = document.importNode(from, false)
    if (list instanceof HTMLOListElement) list.start = from instanceof HTMLOListElement ? from.start + [...from.children].indexOf(els[0]!) : 1
    list.append(...copies)
    box.replaceChildren(list)
  } else box.replaceChildren(...copies)
  return copies
}

/** 바뀌지 않은 덩어리들을 그대로 */
export const showBlocks = (box: Element, els: readonly Element[]) => void copyInto(box, els)

/** 노트 전체를 읽는 차례로 나눈 조각: 바뀌지 않은 덩어리들이거나 제안 하나 (명세 156 PR 4) */
export type Piece = { els: Element[] } | { id: string }

/** 노트를 그린 글(root)을 제안의 자리에서 끊는다. 제안이 목록 · 정리 블록 안에 있으면 그 틀 안에서 끊고, 문단째 지운 제안은 이웃 문단 옆에 놓는다 */
export function flowOf(root: Element, spots: ReadonlyMap<string, Spot>, order: readonly string[]): Piece[] {
  const own = new Map<Element, string[]>(), after = new Map<Element, string[]>(), before = new Map<Element, string[]>(), rest = new Set<Element>()
  const add = (m: Map<Element, string[]>, el: Element, id: string) => void m.set(el, [...m.get(el) ?? [], id])
  for (const id of order) {
    const place = spots.get(id)?.place
    if (!place) continue
    if (place.own[0]) { add(own, place.own[0], id); place.own.slice(1).forEach((el) => rest.add(el)) }
    else if (place.at?.after) add(after, place.at.after, id)
    else if (place.at?.before) add(before, place.at.before, id)
  }
  const marks = [...own.keys(), ...after.keys(), ...before.keys()], out: Piece[] = []
  let run: Element[] = []
  const flush = () => { if (run.length) out.push({ els: run }); run = [] }
  const put = (ids: readonly string[] | undefined) => { if (ids) { flush(); for (const id of ids) out.push({ id }) } }
  const walk = (box: Element) => {
    for (const el of box.children) {
      put(before.get(el))
      const mine = own.get(el)
      if (mine) put(mine)
      else if (!rest.has(el)) {
        if (marks.some((m) => m !== el && el.contains(m))) { flush(); walk(el); flush() } else run.push(el)
      }
      put(after.get(el))
    }
  }
  walk(root)
  flush()
  return out
}

/** 원문을 제안의 자리에서 끊는다 (LaTeX 노트 · 「원문」 보기). 글이 그대로 있는 자리만 찾고, 못 찾은 제안은 빠진다 */
export function sourceFlow(text: string, items: readonly ReviewItem[]): ({ text: string } | { id: string })[] {
  const at: { id: string; from: number; to: number }[] = []
  for (const x of items) {
    if (isInfo(x.before) || isInfo(x.after)) continue
    const own = (x.edit ? x.after : x.before).trim()
    if (own) {
      const twin = x.s?.twin, parts = twin ? text.split(own) : []
      let from = twin && parts.length === twin.of + 1 ? parts.slice(0, twin.nth + 1).join(own).length : text.indexOf(own)
      while (from >= 0 && at.some((y) => y.from < from + own.length && from < y.to)) from = text.indexOf(own, from + 1)
      if (from < 0) from = text.indexOf(own)
      if (from >= 0) at.push({ id: x.id, from, to: from + own.length })
      continue
    }
    const prev = x.edit?.h.prev?.trim(), next = x.edit?.h.next?.trim(), i = prev ? text.indexOf(prev) : -1, j = next ? text.indexOf(next) : -1
    const spot = prev && i >= 0 ? i + prev.length : j
    if (spot >= 0) at.push({ id: x.id, from: spot, to: spot })
  }
  const out: ({ text: string } | { id: string })[] = []
  let done = 0
  for (const y of at.sort((a, b) => a.from - b.from || a.to - b.to)) {
    const part = text.slice(done, Math.max(done, y.from)).trim()
    if (part) out.push({ text: part })
    out.push({ id: y.id })
    done = Math.max(done, y.to)
  }
  const tail = text.slice(done).trim()
  if (tail) out.push({ text: tail })
  return out
}

/** 바뀐 문단을 본문과 같은 모양으로 한 번만: 뺀 글과 넣은 글이 제자리에. 돌려주는 값 = 보이는 글에 바뀐 것이 있다 */
export function showWoven(box: Element, x: Pick<ReviewItem, 'before' | 'after'>, place: Place | undefined, draw: Draw): boolean {
  if (place?.own.length) return showChange(copyInto(box, place.own), place.other, place.side).els.length > 0
  const side: Side = x.after.trim() ? 'new' : 'old', [own, other] = side === 'new' ? [x.after, x.before] : [x.before, x.after]
  return showChange(copyInto(box, partsOf(draw(own))), partsOf(draw(other)), side).els.length > 0
}

/** 원문 그대로 그리기 (LaTeX 노트 · 「원문」 보기) */
export const rawDraw: Draw = (md) => {
  const box = document.createElement('div')
  if (md.trim()) { const p = document.createElement('p'); p.className = 'is-raw'; p.textContent = md; box.append(p) }
  return box
}
