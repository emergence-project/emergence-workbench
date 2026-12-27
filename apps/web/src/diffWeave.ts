/**
 * 바뀐 글을 한 글 안에 함께 보이기 (12/27 피드백 「본문에서 이전 것과 바뀐 것」): 그린 글에 맞은편 글에만 있는 것을 제자리에 끼우고, 이 글에만 있는 것을 칠한다.
 * 뺀 글은 분홍 취소선(.rv-del), 넣은 글은 초록(.rv-ins). 많이 바뀐 문단은 낱말로 섞지 않고 이전 문단과 새 문단을 위아래로 둔다.
 * 끼운 글(.rv-foreign)은 노트 파일에 없는 글이라, 기록 하이라이트의 자리 찾기(recordMarks.ts) · 글 고르기 · 낱말 비교(diffPaint.ts)에서 빠진다
 */
import { changedFlags } from '@rw/core'
import { atomsOf, worthPainting, type Atom } from './diffPaint'

type Flags = { a: boolean[]; b: boolean[] }
/** 바뀐 구간 하나: a의 [a0, a1)이 b의 [b0, b1)로 바뀌었다 (한쪽이 비면 더하기 · 빼기) */
export interface Seg { a0: number; a1: number; b0: number; b1: number }
/** 그린 글이 바꾸기 전 글(old)인가 바꾼 글(new)인가 */
export type Side = 'old' | 'new'

export function segmentsOf(flags: Flags): Seg[] {
  const out: Seg[] = []
  let i = 0, j = 0
  while (i < flags.a.length || j < flags.b.length) {
    const a0 = i, b0 = j
    while (i < flags.a.length && flags.a[i]) i++
    while (j < flags.b.length && flags.b[j]) j++
    if (i > a0 || j > b0) out.push({ a0, a1: i, b0, b1: j })
    i++; j++
  }
  return out
}

/** 한 문단으로 섞어 보일 만한가: 어느 쪽도 절반 넘게 바뀌지 않았거나, 한쪽 글이 통째로 남고 더하기만(빼기만) 했을 때 */
export function weavable(flags: Flags): boolean {
  if (worthPainting(flags)) return true
  const whole = (f: boolean[]) => f.length > 2 && !f.some(Boolean)
  return whole(flags.a) || whole(flags.b)
}

const same = (x: readonly string[], y: readonly string[]) => x.length === y.length && x.every((k, i) => k === y[i])

/** 두 글의 덩어리(문단 · 목록 · 그림)를 짝짓는다: 섞어 보일 만큼 닮은 것끼리, 차례를 지키며 같은 낱말이 가장 많게. 짝이 없는 것은 [번호, -1] · [-1, 번호]이고 a의 것이 먼저다 */
export function pairBlocks(a: readonly string[][], b: readonly string[][]): [number, number][] {
  const n = a.length, m = b.length, many = n * m > 400
  const score = a.map((x) => b.map((y) => {
    if (same(x, y)) return x.length + 1
    const f = many ? null : changedFlags(x, y)
    return f && weavable(f) ? f.a.filter((v) => !v).length : 0
  }))
  const best = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    const s = score[i]![j]!
    best[i]![j] = Math.max(best[i + 1]![j]!, best[i]![j + 1]!, s ? s + best[i + 1]![j + 1]! : 0)
  }
  const out: [number, number][] = []
  let i = 0, j = 0
  while (i < n || j < m) {
    const s = i < n && j < m ? score[i]![j]! : 0
    if (s && best[i]![j] === s + best[i + 1]![j + 1]!) out.push([i++, j++])
    else if (i < n && (j >= m || best[i]![j] === best[i + 1]![j]!)) out.push([i++, -1])
    else out.push([-1, j++])
  }
  return out
}

// ── 그린 화면에 ──────────────────────────────────────────────────

const keys = (atoms: Atom[]) => atoms.map((x) => x.key)
/** 자리를 견줄 때의 글: 기록 하이라이트가 낱말 가운데를 나눠도 같게 이어 붙인다 */
export const squash = (el: Element) => atomsOf(el).map((x) => x.key.replace(/^t:/, '')).join('')

const BLOCK = 'p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, pre, figure, figcaption, div'
const homeOf = (x: Atom) => (x.el ?? x.node)?.parentElement?.closest(BLOCK) ?? null
const oneHome = (run: Atom[]) => run.every((x) => homeOf(x) === homeOf(run[0]!))

const dropNames = (el: Element) => {
  for (const x of [el, ...el.querySelectorAll('[id], [data-record-id]')]) { x.removeAttribute('id'); x.removeAttribute('data-record-id') }
  el.querySelectorAll('.md-secno, .md-figno').forEach((x) => x.remove()) // 떼어 그린 글의 번호는 노트의 번호가 아니다
}

/** 이어진 비교 단위를 그린 모습 그대로 베낀 조각. 앞뒤의 빈칸도 함께 (끼운 자리에서 낱말이 붙지 않게) */
function cloneRun(run: Atom[], cls: string): HTMLSpanElement {
  const first = run[0]!, last = run[run.length - 1]!, range = document.createRange()
  if (first.node) {
    let s = first.start!
    while (s > 0 && /\s/.test(first.node.data[s - 1]!)) s--
    range.setStart(first.node, s)
  } else range.setStartBefore(first.el!)
  if (last.node) {
    let e = last.end!
    while (e < last.node.length && /\s/.test(last.node.data[e]!)) e++
    range.setEnd(last.node, e)
  } else range.setEndAfter(last.el!)
  const span = document.createElement('span')
  span.className = cls
  span.append(range.cloneContents())
  dropNames(span)
  return span
}

/** 끼울 낱말들: 앞뒤 빈칸은 칠 밖에 둔다. mark가 칠한 것, box가 끼우고 뺄 것 */
function foreignRun(run: Atom[], cls: string): { box: HTMLElement; mark: HTMLElement } {
  const mark = cloneRun(run, cls), box = document.createElement('span')
  const lead = mark.firstChild, tail = mark.lastChild, trimmed = (n: ChildNode | null, by: RegExp) => {
    if (!(n instanceof Text) || !by.test(n.data)) return ''
    n.data = n.data.replace(by, '')
    return ' '
  }
  box.className = 'rv-foreign'
  box.append(trimmed(lead, /^\s+/), mark, trimmed(tail, /\s+$/))
  return { box, mark }
}

export interface Shown { els: HTMLElement[]; /** 바뀐 것이 든 마지막 덩어리 (「제안 n」 태그의 자리) */ last: Element | null; undo(): void }

/** 이어진 비교 단위를 칠한다: 글은 글 노드마다 감싸고(수식과의 사이 빈칸도 함께), 수식 · 그림은 이름만 단다 */
function paintRun(run: Atom[], cls: string, els: HTMLElement[]): { first: Element; undo(): void } {
  const marks: HTMLElement[] = [], blocks: HTMLElement[] = []
  const parts: { node: Text; from: number; to: number }[] = []
  run.forEach((x, k) => {
    if (x.el) { if (x.el instanceof HTMLElement) { x.el.classList.add(cls); blocks.push(x.el) } return }
    const prev = run[k - 1], next = run[k + 1], joined = (y?: Atom) => !!y && y.node !== x.node && homeOf(y) === homeOf(x)
    if (prev?.node !== x.node) parts.push({ node: x.node!, from: joined(prev) ? 0 : x.start!, to: 0 })
    parts[parts.length - 1]!.to = joined(next) ? x.node!.length : x.end!
  })
  for (const p of parts) {
    const range = document.createRange(), mark = document.createElement('span')
    range.setStart(p.node, p.from)
    range.setEnd(p.node, p.to)
    mark.className = cls
    range.surroundContents(mark)
    marks.push(mark)
  }
  els.push(...marks, ...blocks)
  return { first: run[0]!.el ?? marks[0]!, undo: () => {
    for (const el of blocks) el.classList.remove(cls)
    for (const m of marks) { const up = m.parentNode; m.replaceWith(...m.childNodes); up?.normalize() }
  } }
}

/** 비교 단위의 앞이나 뒤에 끼운다. 글 노드를 나누면 원래 노드에는 늘 앞부분이 남는다: 뒤에서부터 끼우면 앞의 자리는 그대로다 */
function put(at: Atom, where: 'before' | 'after', node: Node) {
  if (at.el) { if (where === 'after') at.el.after(node); else at.el.before(node); return }
  const range = document.createRange()
  range.setStart(at.node!, where === 'after' ? at.end! : at.start!)
  range.insertNode(node)
}

/** 한 덩어리 안에서 바뀐 낱말을 섞어 보인다. 끼울 글이 여러 칸(표의 칸 · 문단)에 걸치면 null: 그때는 위아래로 둔다 */
function weave(own: Element, other: Element, side: Side, els: HTMLElement[]): (() => void) | null {
  const a = atomsOf(own), b = atomsOf(other), flags = changedFlags(keys(a), keys(b))
  if (!flags || !weavable(flags)) return null
  const segs = segmentsOf(flags)
  /** 끼울 자리: 이 글에서 바뀐 것이 있으면 그 옆(이전 글이 앞), 없으면 같은 칸의 앞 낱말 뒤나 뒷 낱말 앞 */
  const spots = segs.map((s): [Atom, 'before' | 'after'] | null => {
    if (s.b1 === s.b0) return null
    if (s.a1 > s.a0) return side === 'old' ? [a[s.a1 - 1]!, 'after'] : [a[s.a0]!, 'before']
    const home = homeOf(b[s.b0]!)
    if (s.b0 > 0 && homeOf(b[s.b0 - 1]!) === home) return [a[s.a0 - 1]!, 'after']
    return s.b1 < b.length && homeOf(b[s.b1]!) === home ? [a[s.a0]!, 'before'] : null
  })
  if (segs.some((s, i) => s.b1 > s.b0 && (!spots[i] || !oneHome(b.slice(s.b0, s.b1))))) return null
  const [mine, theirs] = side === 'old' ? ['rv-del', 'rv-ins'] : ['rv-ins', 'rv-del']
  const undo: (() => void)[] = []
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i]!, spot = spots[i], run = a.slice(s.a0, s.a1)
    const put1 = spot && foreignRun(b.slice(s.b0, s.b1), theirs!), span = put1?.box
    // 뒤에 끼울 것은 칠하기 전에, 앞에 끼울 것은 칠한 뒤에: 칠하면 그 낱말은 원래 글 노드를 떠난다
    const late = spot?.[1] === 'before' && run.length > 0
    if (spot && span && !late) put(spot[0], spot[1], span)
    if (run.length) {
      const p = paintRun(run, mine!, els)
      undo.push(p.undo)
      if (span && late) p.first.before(span)
    }
    if (put1 && span) { els.push(put1.mark); undo.push(() => { const up = span.parentNode; span.remove(); up?.normalize() }) }
  }
  return () => { for (const f of undo.reverse()) f() }
}

/** 글 줄로 된 덩어리: 「제안 n」 태그도 그 줄 안에 둔다 */
export const LINES: ReadonlySet<string> = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI'])
/** 한 덩어리를 통째로 칠한다: 글 줄로 된 것은 글을, 그 밖(그림 · 표 · 수식 · 코드)은 덩어리를 */
function paintWhole(el: Element, cls: string, els: HTMLElement[]): () => void {
  const atoms = LINES.has(el.tagName) ? atomsOf(el) : []
  if (atoms.length) return paintRun(atoms, cls, els).undo
  el.classList.add(`${cls}-block`)
  if (el instanceof HTMLElement) els.push(el)
  return () => el.classList.remove(`${cls}-block`)
}

/** 안의 덩어리로 들어가 견줄 틀: 목록 · 접은 증명 · 인용 · 정리 블록 */
const FRAME = new Set(['UL', 'OL', 'DETAILS', 'BLOCKQUOTE'])
/** 견줄 덩어리들: 끼운 것 · 태그 자리 · 각주 목록은 뺀다. 정리 블록은 그 글(.nb-body)로 */
export function partsOf(el: Element): Element[] {
  const box = el.matches('section.nb') ? el.querySelector(':scope > .nb-body') ?? el : el
  return [...box.children].filter((c) => !c.matches('.ns-host, .rv-foreign, .md-fns, summary'))
}
const framed = (x: Element, y: Element) => (FRAME.has(x.tagName) && x.tagName === y.tagName || x.matches('section.nb') && y.matches('section.nb') && squash(x.firstElementChild!) === squash(y.firstElementChild!)) && partsOf(x).length > 0 && partsOf(y).length > 0

/**
 * 나란히 놓인 덩어리들(own)에 맞은편 글(other)과 다른 곳을 보인다. own이 비면(문단째 지우거나 더한 것) at의 자리에 맞은편 글만 끼운다.
 * 이전 것이 늘 새 것의 앞이다
 */
export function showChange(own: readonly Element[], other: readonly Element[], side: Side, at?: { after?: Element; before?: Element }): Shown {
  const els: HTMLElement[] = [], undo: (() => void)[] = []
  let last: Element | null = null
  const run = (mine: readonly Element[], theirs: readonly Element[], spot?: { after?: Element; before?: Element }) => {
    const mk = mine.map((x) => keys(atomsOf(x))), tk = theirs.map((x) => keys(atomsOf(x)))
    const pairs = side === 'old' ? pairBlocks(mk, tk) : pairBlocks(tk, mk).map(([t, m]): [number, number] => [m, t])
    let cursor = spot?.after ?? null
    for (const [m, t] of pairs) {
      const x = mine[m], y = theirs[t]
      if (x && y) {
        cursor = x
        if (same(mk[m]!, tk[t]!)) continue
        if (framed(x, y)) { run(partsOf(x), partsOf(y)); continue }
        const woven = weave(x, y, side, els)
        if (woven) { undo.push(woven); last = x; continue }
      }
      const foreign = () => {
        if (!y) return
        const el = document.importNode(y, true)
        dropNames(el)
        el.classList.add('rv-foreign')
        paintWhole(el, side === 'old' ? 'rv-ins' : 'rv-del', els)
        if (side === 'new' && x) x.before(el)
        else if (cursor) {
          // 새 문단만 더하는 제안은, 같은 문단을 통째로 바꾸는 다른 제안의 새 글 뒤에: 이전 글과 새 글이 떨어지지 않게
          if (side === 'old' && !x) while (cursor.nextElementSibling?.matches('.rv-foreign, .ns-host')) cursor = cursor.nextElementSibling
          cursor.after(el)
        }
        else (mine[0] ?? spot?.before)?.before(el)
        cursor = el; last = el
        undo.push(() => el.remove())
      }
      const paint = () => { if (x) { undo.push(paintWhole(x, side === 'old' ? 'rv-del' : 'rv-ins', els)); cursor = x; last = x } }
      if (side === 'new') { foreign(); paint() } else { paint(); foreign() }
    }
  }
  run(own, other, at)
  return { els, last, undo: () => { for (const f of undo.reverse()) f() } }
}

/** 사이드바에 보일 바뀐 낱말: 바뀐 곳마다 뺀 글과 넣은 글의 HTML. 절반 넘게 바뀌었으면 null */
export function changedRuns(before: Element, after: Element): { del: string; ins: string }[] | null {
  const a = atomsOf(before), b = atomsOf(after), flags = changedFlags(keys(a), keys(b))
  if (!flags || !weavable(flags)) return null
  const html = (run: Atom[]) => (run.length ? cloneRun(run, '').innerHTML.trim() : '')
  return segmentsOf(flags).map((s) => ({ del: html(a.slice(s.a0, s.a1)), ins: html(b.slice(s.b0, s.b1)) }))
}
