// 작업물 글(md · 글 · 코드) 안에서 찾기와 목차 (명세 122). 읽기 화면은 그려진 글에서, 코드 보기는 편집기(CodeMirror)의 글에서 찾는다:
// 코드 보기는 보이는 줄만 그리므로 화면의 글로는 다 찾지 못한다
import { StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view'
import { useEffect, type RefObject } from 'react'
import { latexSections, publishToc } from './noteScreen'
import { headingTitle } from './pageToc'

/** 찾는 중인 글과 지금 보는 자리 (0부터) */
export interface Find { q: string; i: number }
/** 찾은 곳을 칠하는 끝 */
export const HITS_MAX = 2000

/** 글에서 찾은 자리 [처음, 끝). 대소문자를 가리지 않는다 */
export function findAll(text: string, q: string, max = HITS_MAX): [number, number][] {
  const want = q.trim(), out: [number, number][] = []
  if (!want) return out
  for (const m of text.matchAll(new RegExp(want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'gi'))) {
    if (out.push([m.index, m.index + m[0].length]) >= max) break
  }
  return out
}

/** 이어 붙인 글에서 그 자리가 든 조각 (starts: 조각마다 시작한 자리, 커지는 차례) */
export function pieceAt(starts: readonly number[], at: number): number {
  let lo = 0, hi = starts.length - 1
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid]! <= at) lo = mid; else hi = mid - 1 }
  return lo
}

const BLOCK = 'p, li, h1, h2, h3, h4, h5, h6, td, th, pre, blockquote, div, dt, dd'
/** 그려진 글에서 찾은 범위. 수식은 겹쳐 그린 MathML을 빼고, 문단이 바뀌면 이어 읽지 않는다 */
function rangesIn(root: Element, q: string): Range[] {
  const nodes: Text[] = [], starts: number[] = []
  let text = '', block: Element | null = null
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) {
    const n = walk.currentNode
    if (!(n instanceof Text) || !n.data || n.parentElement?.closest('.katex-mathml, style, script')) continue
    const own = n.parentElement?.closest(BLOCK) ?? null
    if (own !== block && text) text += '\u0000'
    block = own
    nodes.push(n); starts.push(text.length); text += n.data
  }
  return findAll(text, q).map(([a, b]) => {
    const r = document.createRange(), i = pieceAt(starts, a), j = pieceAt(starts, b - 1)
    r.setStart(nodes[i]!, a - starts[i]!); r.setEnd(nodes[j]!, b - starts[j]!)
    return r
  })
}

const FOUND = 'output-found', FOUND_ON = 'output-found-on'
function paintFound(ranges: Range[], i: number) {
  if (typeof CSS === 'undefined' || !('highlights' in CSS) || typeof Highlight === 'undefined') return
  if (!ranges.length) { CSS.highlights.delete(FOUND); CSS.highlights.delete(FOUND_ON); return }
  CSS.highlights.set(FOUND, new Highlight(...ranges.filter((_, k) => k !== i)))
  const on = ranges[i] ? new Highlight(ranges[i]) : new Highlight()
  on.priority = 1
  CSS.highlights.set(FOUND_ON, on)
}

const setMarks = StateEffect.define<DecorationSet>()
const marks = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (v, tr) => tr.effects.reduce((now, e) => (e.is(setMarks) ? e.value : now), v),
  provide: (f) => EditorView.decorations.from(f),
})
const hitMark = Decoration.mark({ class: 'ob-found' }), onMark = Decoration.mark({ class: 'ob-found on' })

/** 코드 보기의 편집기 (읽기 화면이면 없음) */
const codeIn = (box: Element | null) => { const el = box?.querySelector<HTMLElement>('.cm-editor'); return el ? EditorView.findFromDOM(el) : null }

/** 찾은 곳을 칠하고 지금 자리로 옮긴다. 찾은 수를 돌려준다 */
function show(box: HTMLElement, { q, i }: Find): number {
  const code = codeIn(box)
  if (code) {
    if (!code.state.field(marks, false)) code.dispatch({ effects: StateEffect.appendConfig.of(marks) })
    const hits = findAll(code.state.doc.toString(), q), at = hits[i]
    code.dispatch({ effects: [setMarks.of(Decoration.set(hits.map(([a, b], k) => (k === i ? onMark : hitMark).range(a, b)))), ...(at ? [EditorView.scrollIntoView(at[0], { y: 'center' })] : [])] })
    return hits.length
  }
  const hits = rangesIn(box, q), at = hits[i]?.getBoundingClientRect()
  paintFound(hits, i)
  if (at) {
    const b = box.getBoundingClientRect()
    if (at.top < b.top + 60 || at.bottom > b.bottom - 40) box.scrollTop += at.top - b.top - b.height / 3
  }
  return hits.length
}
function hide(box: HTMLElement | null) {
  paintFound([], 0)
  const code = codeIn(box)
  if (code?.state.field(marks, false)) code.dispatch({ effects: setMarks.of(Decoration.none) })
}

/** 찾기 글이나 자리가 바뀌면 다시 칠하고 찾은 수를 알린다 */
export function useTextFind(box: RefObject<HTMLElement | null>, source: string, find: Find | null | undefined, onFound?: (n: number) => void) {
  const q = find?.q.trim() ?? '', i = find?.i ?? 0
  useEffect(() => {
    const el = box.current
    if (!el || !q) return
    onFound?.(show(el, { q, i }))
    return () => hide(el)
  }, [box, source, q, i]) // eslint-disable-line react-hooks/exhaustive-deps -- onFound는 그릴 때마다 새것
}

/** md의 제목과 tex의 절을 왼쪽 사이드바 「목차」에 알린다 (노트와 같은 자리). owner가 없으면(앞에 있지 않은 탭) 알리지 않는다 */
export function useTextOutline(box: RefObject<HTMLElement | null>, source: string, kind: 'md' | 'tex' | null, owner: string | undefined) {
  useEffect(() => {
    const el = box.current
    if (!el || !owner || !kind) return
    const secs = kind === 'tex' ? latexSections(source) : []
    let heads: HTMLElement[] = []
    const jump = (i: number) => {
      const code = codeIn(el), s = secs[i], h = heads[i]
      if (code && s) code.dispatch({ effects: EditorView.scrollIntoView(code.state.doc.line(Math.min(s.line, code.state.doc.lines)).from, { y: 'start', yMargin: 8 }) })
      else if (h) el.scrollTo({ top: el.scrollTop + h.getBoundingClientRect().top - el.getBoundingClientRect().top - 8, behavior: 'smooth' })
    }
    const update = () => {
      const top = el.getBoundingClientRect().top + 24, code = codeIn(el)
      if (kind === 'md') heads = [...el.querySelectorAll<HTMLElement>('.page-body :is(h1, h2, h3)')]
      const tops = kind === 'md' ? heads.map((h) => h.getBoundingClientRect().top)
        : code ? secs.map((s) => code.documentTop + code.lineBlockAt(code.state.doc.line(Math.min(s.line, code.state.doc.lines)).from).top * code.scaleY) : []
      const end = el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 4
      const current = !tops.length ? -1 : end ? tops.length - 1 : Math.max(0, tops.filter((y) => y <= top).length - 1)
      const sections = kind === 'md' ? heads.map((h) => ({ title: headingTitle(h), level: h.tagName === 'H3' ? 3 : 2 })) : secs.map(({ title, level }) => ({ title, level }))
      publishToc({ owner, current, jump, sections }, owner)
    }
    // 수식 · 그림이 늦게 그려져 높이가 바뀌므로 잠깐 뒤에도 다시 잰다
    const later = window.setTimeout(update, 300)
    update()
    el.addEventListener('scroll', update, { passive: true })
    return () => { window.clearTimeout(later); el.removeEventListener('scroll', update); publishToc(null, owner) }
  }, [box, source, kind, owner])
}
