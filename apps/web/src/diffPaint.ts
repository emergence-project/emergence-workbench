/**
 * 고침 검토의 바뀐 낱말 칠하기 (10/13 시안 ⑤): 전 · 후 문단을 평소처럼 다 그린 뒤, 보이는 글자끼리 낱말 단위로 비교해
 * 빠진 낱말(전)과 들어간 낱말(후)에 색을 입힌다. 그린 뒤에 칠하므로 Markdown · 수식 문법을 깨지 않고, 비교가 틀려도 색이 어긋날 뿐이다.
 * - 수식(KaTeX) · 그림 · 넣은 파일은 한 덩어리: 조금이라도 바뀌면 통째로 칠한다(그림은 테두리).
 * - 절반 넘게 바뀐 문단은 칠하지 않는다 (낱말마다 칠하면 오히려 읽기 어렵다).
 */
import { changedFlags } from '@rw/core'

/** 비교 단위 하나: 글 조각(어느 글 노드의 [start, end)) 또는 덩어리(수식 · 그림) */
export interface Atom { key: string; node?: Text; start?: number; end?: number; el?: Element }

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null

/** 글을 낱말 · 기호로 나눈다 (빈칸은 뺀다). 한국어는 어절 안의 조사도 브라우저의 단어 나누기를 따른다 */
export function wordsOf(text: string): { start: number; end: number; key: string }[] {
  const out: { start: number; end: number; key: string }[] = []
  if (segmenter) {
    for (const s of segmenter.segment(text)) if (s.segment.trim()) out.push({ start: s.index, end: s.index + s.segment.length, key: s.segment })
    return out
  }
  for (const m of text.matchAll(/[\p{L}\p{N}]+|\S/gu)) out.push({ start: m.index!, end: m.index! + m[0].length, key: m[0] })
  return out
}

/** 칠할지: 양쪽 다 낱말이 있고, 어느 쪽도 절반 넘게 바뀌지 않았을 때 */
export function worthPainting(flags: { a: boolean[]; b: boolean[] }): boolean {
  const share = (f: boolean[]) => (f.length ? f.filter(Boolean).length / f.length : 1)
  return flags.a.length > 0 && flags.b.length > 0 && share(flags.a) <= 0.5 && share(flags.b) <= 0.5
}

/** 같은 글 노드 안의 바뀐 낱말을 이어 붙인 칠할 구간 (사이 빈칸도 함께 칠해 한 덩어리로 보인다) */
export function rangesOf(words: { start: number; end: number }[], changed: boolean[]): [number, number][] {
  const out: [number, number][] = []
  words.forEach((w, k) => {
    if (!changed[k]) return
    const last = out[out.length - 1]
    if (last && k > 0 && changed[k - 1]) last[1] = w.end
    else out.push([w.start, w.end])
  })
  return out
}

/** 띄어쓰기 · 줄바꿈만 다른가 */
export const onlySpacing = (a: string, b: string) => a !== b && a.replace(/\s+/g, '') === b.replace(/\s+/g, '')

// ── 그린 화면에 칠하기 ────────────────────────────────────────────

const ATOM = '.katex, img, canvas, .ob-embed, .md-fig-missing'
/** 노트에 적힌 글이 아닌 것: 앱이 붙인 번호 · 단추 · 태그 · 끼워 보인 글 */
const NOT_TEXT = 'button, script, style, .ns-host, .rv-foreign, .md-secno, .md-eqno, .md-figno, .nb-from, .nb-more, .nb-mark'

/** 덩어리의 이름: 수식은 원문(앱이 단 번호 \tag는 뺀다), 노트의 그림은 파일 이름(그리는 길이 자리마다 다르다), 그 밖은 주소나 글 */
function blockKey(n: Element): string {
  const tex = n.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.replace(/\s*\\tag\{[^{}]*\}/g, '')
  return tex ?? n.closest<HTMLElement>('.md-fig')?.dataset.file ?? n.getAttribute('src') ?? n.getAttribute('data-src') ?? n.textContent ?? ''
}

/** 그린 글의 비교 단위: 글 노드는 낱말로, 수식 · 그림은 덩어리 하나로 */
export function atomsOf(root: Element): Atom[] {
  const out: Atom[] = []
  const walk = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) {
      const tn = n as Text
      for (const w of wordsOf(tn.data)) out.push({ key: `t:${w.key}`, node: tn, start: w.start, end: w.end })
      return
    }
    if (!(n instanceof Element)) return
    if (n !== root && n.matches(NOT_TEXT)) return
    if (n.matches(ATOM)) {
      out.push({ key: `a:${blockKey(n)}`, el: n })
      return
    }
    n.childNodes.forEach(walk)
  }
  walk(root)
  return out
}

/** 문장이 끝나는 낱말인가: 마침 기호이고 그 뒤가 빈칸이거나 글의 끝 (3.14나 a.b는 끝이 아니다) */
export const closesSentence = (text: string, start: number, end: number) => /^[.!?。]+$/.test(text.slice(start, end)) && !/^\S/.test(text.slice(end))

const BLOCK = 'p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, pre, div'

/** 비교 단위를 문장으로 묶는다: 마침 기호에서, 그리고 문단 · 목록 줄이 바뀌면 끊는다 */
function sentencesOf(atoms: Atom[]): Atom[][] {
  const out: Atom[][] = []
  let block: Element | null = null, open = false
  for (const a of atoms) {
    const at: Element | null = (a.el ? a.el.parentElement : a.node!.parentElement)?.closest(BLOCK) ?? null
    if (!open || at !== block) out.push([])
    out[out.length - 1]!.push(a)
    block = at
    open = !(a.node && closesSentence(a.node.data, a.start!, a.end!))
  }
  return out
}

/** 문장끼리 견주어, 다른 쪽에 없는 문장의 낱말을 모두 바뀐 것으로 본다 (낱말마다의 표시로 돌려준다) */
export function sentenceFlags(a: string[][], b: string[][]): { a: boolean[]; b: boolean[] } | null {
  const f = changedFlags(a.map((s) => s.join('\n')), b.map((s) => s.join('\n')))
  if (!f) return null
  const spread = (ss: string[][], flags: boolean[]) => ss.flatMap((s, k) => s.map(() => flags[k]!))
  return { a: spread(a, f.a), b: spread(b, f.b) }
}

/** 칠하고, 칠을 지우는 함수를 돌려준다 */
function paintAtoms(atoms: Atom[], changed: boolean[], cls: string): () => void {
  const marks: HTMLElement[] = [], blocks: Element[] = []
  // 글 노드마다 모아 뒤에서부터 감싼다 (앞쪽 자리가 밀리지 않게)
  const byNode = new Map<Text, { words: { start: number; end: number }[]; changed: boolean[] }>()
  atoms.forEach((a, k) => {
    if (a.el) { if (changed[k]) { a.el.classList.add(cls); blocks.push(a.el) } return }
    const g = byNode.get(a.node!) ?? { words: [], changed: [] }
    g.words.push({ start: a.start!, end: a.end! })
    g.changed.push(changed[k]!)
    byNode.set(a.node!, g)
  })
  for (const [node, g] of byNode) {
    for (const [s, e] of rangesOf(g.words, g.changed).reverse()) {
      const range = document.createRange()
      range.setStart(node, s)
      range.setEnd(node, e)
      const mark = document.createElement('span')
      mark.className = cls
      range.surroundContents(mark)
      marks.push(mark)
    }
  }
  return () => {
    for (const el of blocks) el.classList.remove(cls)
    for (const m of marks) { const up = m.parentNode; m.replaceWith(...m.childNodes); up?.normalize() }
  }
}

/** 전 · 후 칸의 그린 글을 비교해 칠한다. 칠한 것이 있으면 true. always: 절반 넘게 바뀌어도 칠한다 (이름처럼 짧은 값) */
export function paintDiff(base: Element, current: Element, always = false): boolean {
  const a = atomsOf(base), b = atomsOf(current)
  const flags = changedFlags(a.map((x) => x.key), b.map((x) => x.key))
  if (!flags || !(always || worthPainting(flags))) return false
  paintAtoms(a, flags.a, 'ae-del')
  paintAtoms(b, flags.b, 'ae-ins')
  return true
}

/**
 * 제안 카드의 칠 (12/27 피드백 「이러면 다 읽어야 하잖아」): 바뀐 낱말만, 절반 넘게 바뀌었으면 바뀐 문장만 칠한다.
 * 칠했으면 지우는 함수를, 남은 글이 하나도 없으면(모두 새로 씀) null을 준다: 그때는 부르는 쪽의 줄 칠이 그대로 맞다
 */
export function paintChange(base: Element, current: Element): (() => void) | null {
  const a = atomsOf(base), b = atomsOf(current)
  const keys = (atoms: Atom[]) => atoms.map((x) => x.key)
  const words = changedFlags(keys(a), keys(b))
  const flags = words && worthPainting(words) ? words : sentenceFlags(sentencesOf(a).map(keys), sentencesOf(b).map(keys))
  if (!flags || (flags.a.every(Boolean) && flags.b.every(Boolean))) return null
  const undo = [paintAtoms(a, flags.a, 'ae-del'), paintAtoms(b, flags.b, 'ae-ins')]
  return () => undo.forEach((f) => f())
}
