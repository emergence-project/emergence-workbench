import { recordMarkLook, type PaintedRecord } from './recordHelpers'
import type { RecordSelection } from './RecordContext'
import { findRecordRange, renderedRangeFromSource, selectionAnchor, sourceRangeFromRendered } from './recordAnchors'
import { scrollParent } from './pageToc'
import { t } from './i18n'

/** A text-node span, or a whole rendered formula (node = the .katex element) that stands for its TeX source. */
interface TextPoint { node: Text | Element; from: number; to: number }
const BLOCKS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'PRE', 'BLOCKQUOTE', 'TR', 'TD', 'TH', 'FIGCAPTION'])

/** Visible text plus text-node offsets; block boundaries and <br> share source newline whitespace. */
function visibleText(root: HTMLElement): { text: string; points: (TextPoint | null)[] } {
  const chars: string[] = [], points: (TextPoint | null)[] = []
  const append = (char: string, point: TextPoint | null) => {
    const c = /\s/.test(char) ? ' ' : char
    if (c === ' ' && chars[chars.length - 1] === ' ') return
    chars.push(c); points.push(point)
  }
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node as Text
      for (let i = 0; i < text.length; i++) append(text.data[i]!, { node: text, from: i, to: i + 1 })
      return
    }
    if (!(node instanceof HTMLElement)) return
    // .rv-foreign: 수정 검토가 끼워 보인 글, .ns-host: 그 태그와 본문에서 고치는 글. 노트 파일에 없다 (diffWeave.ts · NoteSuggestions.tsx)
    if (node.matches('.katex-mathml, .md-eqno, .md-secno, .md-figno, .memo-path-note, .rv-foreign, .ns-host, script, style, [hidden]')) return
    // A formula reads as its TeX source between $ marks, as in the note source, so a selection
    // that starts or ends inside rendered math still maps to the source (10/7 12:12).
    // 작업물 · 파일 칩은 이름을 보이지만 원문은 경로다: 고른 글을 원문에서 찾게 경로로 읽는다 (12/22 · 12/23)
    const path = node.matches('.ob-output, .ob-file') ? node.dataset.source : undefined
    if (path) { for (const char of path) append(char, { node, from: 0, to: node.childNodes.length }); return }
    const tex = node.matches('.katex') ? node.querySelector('.katex-mathml annotation')?.textContent : null
    if (tex) {
      const mark = node.closest('.katex-display') ? '$$' : '$'
      for (const char of mark + tex + mark) append(char, { node, from: 0, to: node.childNodes.length })
      return
    }
    if (node.tagName === 'BR') { append(' ', null); return }
    const block = BLOCKS.has(node.tagName)
    if (block) append(' ', null)
    node.childNodes.forEach(walk)
    if (block) append(' ', null)
  }
  root.childNodes.forEach(walk)
  return { text: chars.join(''), points }
}

/** The part of `range` inside `node` has text. A triple click ends at the start of the next block, which it does not select. */
function selectsTextOf(range: Range, node: Element): boolean {
  if (!range.intersectsNode(node)) return false
  const part = document.createRange()
  part.selectNodeContents(node)
  if (part.comparePoint(range.startContainer, range.startOffset) === 0) part.setStart(range.startContainer, range.startOffset)
  if (part.comparePoint(range.endContainer, range.endOffset) === 0) part.setEnd(range.endContainer, range.endOffset)
  return !!part.toString().trim()
}

/**
 * Read mode/split preview selection. The quote comes from source, never HTML textContent.
 * When its place in the source is not found (or the text is not in the source at all, as a report's conclusion line),
 * the selection keeps the visible text alone, with line 0 = no place, so the menu still opens.
 */
export function readRecordSelection(root: HTMLElement, selection: Selection, source: string, contentOffset = 0): RecordSelection | null {
  if (!selection.rangeCount || selection.isCollapsed) return null
  const range = selection.getRangeAt(0).cloneRange()
  if (!root.contains(range.startContainer)) return null
  if (!root.contains(range.endContainer)) {
    // A triple click on the last paragraph ends at the start of what follows the note
    const over = range.cloneRange()
    over.setStart(root, root.childNodes.length)
    if (over.toString().trim()) return null
    range.setEnd(root, root.childNodes.length)
  }
  const visible = visibleText(root)
  let from = -1, to = -1
  const touched = new Map<Element, boolean>()
  visible.points.forEach((point, index) => {
    if (!point) return
    // Any touched formula is taken whole; text characters must lie inside the selection.
    if (point.node instanceof Text) {
      if (range.comparePoint(point.node, point.from) !== 0 || range.comparePoint(point.node, point.to) !== 0) return
    } else {
      if (!touched.has(point.node)) touched.set(point.node, selectsTextOf(range, point.node))
      if (!touched.get(point.node)) return
    }
    if (from < 0) from = index
    to = index + 1
  })
  if (from < 0) return null
  const raw = sourceRangeFromRendered(source, visible.text, { from, to }, contentOffset)
  const quote = visible.text.slice(from, to).trim()
  const anchor = (raw && selectionAnchor(source, raw.from, raw.to)) ?? (quote ? { quote, line: 0, prefix: '', suffix: '' } : null)
  if (!anchor) return null
  const rect = range.getBoundingClientRect()
  // 캡션을 고르면 그 그림에 대한 기록: 가리킨 곳에 「그림」과 파일 이름을 함께 남긴다 (11/8 16:03 피드백, 11/13 진행)
  const container = range.commonAncestorContainer
  const figure = (container instanceof Element ? container : container.parentElement)?.closest<HTMLElement>('figure.md-fig[data-file]')
  return { ...anchor, x: rect.left, y: rect.bottom, ...(figure && root.contains(figure) && { part: FIGURE_PART, partText: figure.dataset.file }) }
}

/** 읽기 화면(root)을 실제로 스크롤하는 칸: scroller나 그 안의 칸 (root 자신일 수도 있다) */
export const readingBox = (scroller: HTMLElement | null, root: HTMLElement | null): HTMLElement | null =>
  scroller && root && scrollParent(root.firstElementChild instanceof HTMLElement ? root.firstElementChild : root, scroller)

/**
 * 읽던 자리: 읽기 화면(root)의 맨 위에 보이는 글이 든 원문 줄의 처음. contentOffset 뒤의 본문에서 센다.
 * 고치기를 누르면 편집기를 그 줄에서 연다 (개념노트 · 프로젝트 노트). 맨 위를 읽는 중이거나 찾지 못하면 0
 */
export function readingAt(scroller: HTMLElement | null, root: HTMLElement | null, source: string, contentOffset = 0): number {
  const box = readingBox(scroller, root)
  if (!root || !box || box.scrollTop < 8) return 0
  const top = box.getBoundingClientRect().top + 8
  const visible = visibleText(root)
  let seen: Node | null = null, tries = 0
  for (let i = 0; i < visible.points.length && tries < 12; i++) {
    const node = visible.points[i]?.node
    if (!node || node === seen) continue
    seen = node
    const box = (node instanceof Element ? node : node.parentElement)?.getBoundingClientRect()
    if (!box?.height || box.bottom <= top) continue
    let to = i + 1
    while (to < visible.points.length && to - i < 40 && visible.points[to]?.node === node) to++
    if (to - i < 3) continue
    tries++
    const at = sourceRangeFromRendered(source, visible.text, { from: i, to }, contentOffset)
    if (at) return Math.max(0, source.lastIndexOf('\n', at.from - 1) + 1 - contentOffset)
  }
  return 0
}

/** 그림 캡션에 단 기록의 가리킨 곳 이름 (data-ui 이름표의 「그림」) */
export const FIGURE_PART = '그림'

/** Add only DOM decorations, preserving the source text and every existing inline element. */
export function paintRecordMarks(root: HTMLElement, source: string, contentOffset: number, highlights: PaintedRecord[]): () => void {
  const marks: HTMLElement[] = []
  for (const highlight of highlights) {
    if (highlight.page || highlight.lost) continue
    const raw = findRecordRange(source, highlight)
    if (!raw) continue
    const visible = visibleText(root)
    const range = renderedRangeFromSource(source, raw, visible.text, contentOffset)
    if (!range) continue
    const nodes = new Map<Text | Element, { from: number; to: number }>()
    for (const point of visible.points.slice(range.from, range.to)) {
      if (!point) continue
      const prev = nodes.get(point.node)
      nodes.set(point.node, { from: Math.min(prev?.from ?? point.from, point.from), to: Math.max(prev?.to ?? point.to, point.to) })
    }
    for (const [node, part] of nodes) {
      // A formula is wrapped whole; a text node is split to the highlighted part.
      let selected: Node = node
      if (node instanceof Text) {
        if (part.to < node.length) node.splitText(part.to)
        selected = part.from ? node.splitText(part.from) : node
      }
      const mark = document.createElement('mark')
      const look = recordMarkLook(highlight)
      mark.className = look.className
      mark.dataset.recordId = highlight.id
      mark.style.backgroundColor = look.background
      mark.style.color = 'inherit'
      mark.setAttribute('role', 'button')
      mark.setAttribute('aria-label', highlight.turn ? t('에이전트가 물은 곳', 'Where an agent asked you') : t('하이라이트 메뉴', 'Highlight menu'))
      mark.tabIndex = 0
      ;(selected as ChildNode).replaceWith(mark)
      mark.append(selected)
      marks.push(mark)
    }
  }
  return () => {
    for (const mark of marks.reverse()) if (mark.parentNode) mark.replaceWith(...mark.childNodes)
    root.normalize()
  }
}
