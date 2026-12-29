import { blockEmbeds, parseNoteBlocks } from '@rw/core'
import { ensureSyntaxTree, HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language'
import { type EditorState, Facet, type Range, StateField } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import katex from 'katex'
import { findCites, findMath, findWikiLinks, spanIndex } from './conceptLiveParse'
import { conceptLinkHtml, linkChipClass } from './linkMark'
import { notePreview as prepareNotePreview, type Around } from './notePreview'
import { CITE, renderObsidian, type RenderOptions } from './ObsidianMarkdown'
import { findOutputMentions, outputChipHtml } from './outputMention'
import { noteInline, noteRenderOptions, renderNoteFigure, renderNoteFootnote } from './noteRender'

/**
 * 개념노트 편집기의 "바로 보기" (Obsidian처럼): 커서가 없는 줄은 읽기 화면처럼 보이고, 커서가 들어간 줄·수식만 원문이 드러난다.
 * - 제목은 크게, `#`·`**`·`` ` `` 표시는 숨김
 * - `$…$`, `$$…$$`는 KaTeX로 그림 (기호 모음 macros 적용)
 * - `[[링크]]`는 보이는 이름만, `[@인용]`은 흐린 글자
 */
export const macrosFacet = Facet.define<Record<string, string> | undefined, Record<string, string> | undefined>({ combine: (v) => v[v.length - 1] })
/** title: 본문 첫 줄의 노트 제목 (개념노트). 절 번호를 세지 않아 \\ref가 읽기와 같은 번호가 된다. around: 한 문단만 고칠 때 그 앞뒤의 글 */
type NotePreviewOptions = { options: RenderOptions; asset?(name: string): string; title?: string; around?: Around } | undefined
export const notePreviewFacet = Facet.define<NotePreviewOptions, NotePreviewOptions>({ combine: (v) => v[v.length - 1] })

/** 인용 · 블록(> …) 안의 여러 줄 수식에서 줄 앞의 인용 표시를 뺀다. before는 수식이 시작하는 줄의 앞 글 */
export function unquoted(tex: string, before: string): string {
  const depth = /^(?:\s*>)*/.exec(before)![0].replace(/\s/g, '').length
  return depth ? tex.replace(new RegExp(`^(?:[ \\t]*>){1,${depth}} ?`, 'gm'), '').trim() : tex
}

class HtmlWidget extends WidgetType {
  constructor(readonly html: string, readonly block = false) { super() }
  eq(o: HtmlWidget) { return o.html === this.html && o.block === this.block }
  toDOM(view: EditorView) {
    const el = document.createElement(this.block ? 'div' : 'span')
    el.className = 'cm-note-widget'
    el.innerHTML = this.html
    el.addEventListener('click', (event) => { if ((event.target as Element).closest('.ob-cite')) event.preventDefault() })
    for (const img of el.querySelectorAll('img')) img.addEventListener('load', () => view.requestMeasure(), { once: true })
    return el
  }
  ignoreEvent() { return false }
}

/** 작업물 칩: 누르면 커서를 옮기지 않고 탭을 연다 (MarkdownNote.tsx). 원문은 커서를 그 줄로 옮기면 보인다 */
class OutputWidget extends HtmlWidget {
  ignoreEvent() { return true }
}

class MathWidget extends WidgetType {
  constructor(readonly tex: string, readonly block: boolean, readonly macros?: Record<string, string>) { super() }
  eq(o: MathWidget) { return o.tex === this.tex && o.block === this.block && o.macros === this.macros }
  toDOM() {
    const el = document.createElement(this.block ? 'div' : 'span')
    el.className = this.block ? 'cm-math cm-math-block' : 'cm-math'
    // KaTeX는 macros 객체에 \gdef를 적어 넣을 수 있어 수식마다 새로 복사한다
    el.innerHTML = katex.renderToString(this.tex, { displayMode: this.block, throwOnError: false, ...(this.macros && { macros: { ...this.macros } }) })
    return el
  }
  ignoreEvent() { return false } // 누르면 그 자리로 커서가 가서 원문이 열린다
}

class LabelWidget extends WidgetType {
  constructor(readonly label: string, readonly cls: string) { super() }
  eq(o: LabelWidget) { return o.label === this.label && o.cls === this.cls }
  toDOM() { const el = document.createElement('span'); el.className = this.cls; el.textContent = this.label; return el }
  ignoreEvent() { return false }
}

/** 글의 블록마다 읽기 화면과 같은 그림. 번호 · 참조 · 각주는 문서 전체에서 센 것을 쓴다 */
export function blockPreviews(state: EditorState, preview?: ReturnType<typeof prepareNotePreview>, options?: RenderOptions): { from: number; to: number; html: string }[] {
  const text = state.doc.toString()
  const note = state.facet(notePreviewFacet)
  const opts = options ?? { macros: state.facet(macrosFacet) }
  return parseNoteBlocks(text).map((b, n) => {
    const edits = preview ? [
      ...preview.math.map((m) => ({ ...m, s: m.block ? `$$${m.tex}$$` : `$${m.tex}$` })),
      ...preview.comments.map((c) => ({ ...c, s: '' })), ...preview.labels.map((l) => ({ ...l, s: '' })),
      ...preview.references.map((r) => ({ ...r, s: r.label })),
      ...preview.footnotes.map((f) => ({ ...f, s: `\u0003N${f.n - 1}\u0003` })),
      ...preview.figures.map((f, i) => ({ ...f, s: `\u0003F${i}\u0003` })),
    ].filter((e) => e.from >= b.from && e.to <= b.to).sort((x, y) => x.from - y.from || y.to - x.to) : []
    let src = '', at = b.from
    for (const e of edits) if (e.from >= at) { src += text.slice(at, e.from) + e.s; at = e.to }
    const html = renderObsidian(src + text.slice(at, b.to), opts)
      .replace(/\u0003F(\d+)\u0003/g, (_, k: string) => renderNoteFigure(preview!.figures[Number(k)]!, opts, note?.asset, true))
      .replace(/\u0003N(\d+)\u0003/g, (_, k: string) => renderNoteFootnote(preview!.footnotes.find((f) => f.n - 1 === Number(k))!.content, Number(k), opts))
      .replace(' data-n="0"', ` data-n="${n}"`)
    return { from: b.from, to: b.to, html: `<div class="ob-md">${html}</div>` }
  })
}

/** 한 줄에 혼자 적은 끼워 넣은 블록: 읽기 화면과 같은 모양으로 (명세 123) */
export function blockEmbedPreviews(text: string, options: RenderOptions): { from: number; to: number; html: string }[] {
  if (!options.block) return []
  return blockEmbeds(text).filter((e) => options.block!(e.ref) !== undefined).map((e) => ({ from: e.from, to: e.to, html: `<div class="ob-md">${renderObsidian(text.slice(e.from, e.to), options)}</div>` }))
}

const hide = Decoration.replace({})
/** 줄을 다 차지하는 숨은 글: 빈 줄을 남기지 않고 줄째 접는다 */
const hideLine = Decoration.replace({ block: true })
const listIndent = Decoration.mark({ class: 'cm-list-indent' })
const quoteLine = Decoration.line({ class: 'cm-quote' })
const bullets = ['•', '◦', '▪'].map((label) => Decoration.replace({ widget: new LabelWidget(label, 'cm-bullet') }))

function build(state: EditorState): DecorationSet {
  const doc = state.doc
  const text = doc.toString()
  const tree = ensureSyntaxTree(state, doc.length, 200) ?? syntaxTree(state)
  const sel = state.selection.ranges
  const touches = (from: number, to: number) => sel.some((r) => r.from <= to && r.to >= from)
  const lineOf = (p: number) => doc.lineAt(p)
  const lineTouched = (p: number) => { const l = lineOf(p); return touches(l.from, l.to) }

  // 1) 코드 자리 (그 안의 $는 수식이 아니다)
  const code: [number, number][] = [], blocks: [number, number][] = []
  tree.iterate({ enter: (n) => { if (n.name === 'InlineCode' || n.name === 'FencedCode' || n.name === 'CodeBlock') { code.push([n.from, n.to]); if (n.name !== 'InlineCode') blocks.push([n.from, n.to]); return false } } })
  const note = state.facet(notePreviewFacet)
  const preview = note ? prepareNotePreview(text, code, note.title, note.around) : undefined
  const options = note && noteRenderOptions(note.around ? note.around.before + text + note.around.after : text, note.options)
  const math = preview?.math ?? findMath(text, code)
  // Markdown의 _ · * 해석이 수식 안에서 시작하거나 끝나면 글의 강조가 아니다
  const codeAt = spanIndex(code.map(([from, to]) => ({ from, to }))), mathAt = spanIndex(math)

  const out: Range<Decoration>[] = []
  // 블록은 커서가 안에 없을 때 통째로 그린다. 그 안의 수식 · 그림은 블록 그림이 맡는다
  const cards = [...blockPreviews(state, preview, options), ...(options ? blockEmbedPreviews(text, options) : [])].filter((b) => !touches(b.from, b.to))
  const spans = [...cards, ...(preview?.comments ?? []), ...(preview?.footnotes ?? []), ...(preview?.figures ?? [])]
  // 큰 위젯 안의 각주·그림·주석은 그 위젯이 그린다. 겹친 replacement를 만들지 않는다.
  const covered = spans.filter((r) => !spans.some((outer) => outer !== r && outer.from <= r.from && outer.to >= r.to)
    && !(preview?.comments.includes(r) && math.some((m) => m.from <= r.from && m.to >= r.to)))
  const replace = (span: { from: number; to: number }, html: string) => {
    if (touches(span.from, span.to)) return
    const block = lineOf(span.from).from === span.from && lineOf(span.to).to === span.to
    out.push((html ? Decoration.replace({ widget: new HtmlWidget(html, block), block }) : block ? hideLine : hide).range(span.from, span.to))
  }
  let coveredAt = spanIndex(covered)
  /** 자리를 더한다 (더하면 찾는 표도 새로 만든다) */
  const cover = (more: { from: number; to: number }[]) => { if (more.length) { covered.push(...more); coveredAt = spanIndex(covered) } }
  const drawn = (from: number, to: number) => mathAt.overlaps(from, to) || coveredAt.overlaps(from, to)
  for (const b of cards) if (covered.includes(b)) replace(b, b.html)
  if (preview && options) {
    for (const c of preview.comments) if (covered.includes(c)) replace(c, '')
    for (const f of preview.figures) if (covered.includes(f)) replace(f, renderNoteFigure(f, options, note?.asset, true))
    for (const f of preview.footnotes) if (covered.includes(f)) replace(f, renderNoteFootnote(f.content, f.n - 1, options))
    for (const r of preview.references) if (!drawn(r.from, r.to)) replace(r, noteInline(r.label, options))
    for (const l of preview.labels) if (!drawn(l.from, l.to)) replace(l, '')
    // 그림만 있는 문단 외의 Markdown 그림과 Obsidian 그림도 간결하게 보여 준다.
    const images: { from: number; to: number; html: string }[] = []
    tree.iterate({ enter: (n) => {
      if (n.name !== 'Image') return
      const m = /^!\[([^]*)\]\((?:<([^<>\n]+)>|([^()\s]+))\)$/.exec(text.slice(n.from, n.to))
      if (m) images.push({ from: n.from, to: n.to, html: renderNoteFigure({ n: '', caption: m[1]!, file: (m[2] ?? m[3])! }, options, note?.asset, true) })
      return false
    } })
    for (const m of text.matchAll(/!\[\[[^\]\n]+\]\]/g)) {
      images.push({ from: m.index, to: m.index + m[0].length, html: noteInline(m[0], options).replace(/<canvas[^>]*aria-label="([^"]*)"[^>]*><\/canvas>/g, '<span class="md-fig-missing">$1</span>') })
    }
    for (const img of images) if (!drawn(img.from, img.to) && !codeAt.overlaps(img.from, img.to)) {
      cover([img])
      replace(img, img.html)
    }
  }
  // 작업물 경로는 읽기 화면처럼 이름 칩으로 (커서가 있는 줄은 원문)
  if (options?.output) {
    const chips: { from: number; to: number }[] = []
    for (const m of findOutputMentions(text, options.output, [...blocks, ...[...math, ...covered].map((r) => [r.from, r.to] as const)])) {
      if (lineTouched(m.from)) continue
      chips.push(m)
      out.push(Decoration.replace({ widget: new OutputWidget(outputChipHtml(m, m.label && noteInline(m.label, { ...options, output: undefined }))) }).range(m.from, m.to))
    }
    cover(chips)
  }
  const macros = state.facet(macrosFacet)
  for (const m of math) {
    if (coveredAt.overlaps(m.from, m.to)) continue
    if (touches(m.from, m.to)) { out.push(Decoration.mark({ class: 'cm-math-src' }).range(m.from, m.to)); continue }
    // 줄 전체를 차지하는 $$…$$만 블록으로 그린다 (글 사이의 $$는 줄 안에)
    const whole = m.block && lineOf(m.from).from === m.from && lineOf(m.to).to === m.to
    out.push(Decoration.replace({ widget: new MathWidget(m.block ? unquoted(m.tex, doc.sliceString(lineOf(m.from).from, m.from)) : m.tex, m.block, macros), block: whole }).range(m.from, m.to))
  }

  // 2) Markdown 표시
  tree.iterate({
    enter: (n) => {
      if (coveredAt.overlaps(n.from, n.to) && coveredAt.holds(n.from, n.to)) return false
      if (n.name === 'Emphasis' || n.name === 'StrongEmphasis') {
        if (drawn(n.from, n.to)) return false
        out.push(Decoration.mark({ class: n.name === 'Emphasis' ? 'cm-emphasis' : 'cm-strong' }).range(n.from, n.to))
      }
      const h = /^ATXHeading(\d)$/.exec(n.name)
      if (h) { out.push(Decoration.line({ class: `cm-h cm-h${h[1]}` }).range(lineOf(n.from).from)); return }
      // 11/4 17:06 피드백: > 인용 줄은 읽기 화면처럼 왼쪽 선으로 (커서가 있는 줄만 > 를 보인다)
      if (n.name === 'Blockquote') {
        for (let p = lineOf(n.from).from; ; p = lineOf(p).to + 1) {
          out.push(quoteLine.range(p))
          if (lineOf(p).to >= Math.min(n.to, doc.length - 1)) break
        }
        return
      }
      if (n.name === 'QuoteMark') {
        if (lineTouched(n.from)) return
        const to = doc.sliceString(n.to, n.to + 1) === ' ' ? n.to + 1 : n.to
        out.push(hide.range(n.from, to))
        return
      }
      if (mathAt.at(n.from)) return mathAt.holds(n.from, n.to) ? false : undefined
      switch (n.name) {
        case 'HeaderMark': {
          if (lineTouched(n.from)) return
          const to = doc.sliceString(n.to, n.to + 1) === ' ' ? n.to + 1 : n.to
          out.push(hide.range(n.from, to))
          return
        }
        case 'EmphasisMark':
          if (!lineTouched(n.from)) out.push(hide.range(n.from, n.to))
          return
        case 'CodeMark':
          if (n.node.parent?.name === 'InlineCode' && !lineTouched(n.from)) out.push(hide.range(n.from, n.to))
          return
        case 'ListMark': {
          // 10/8 11:55 피드백: 하위 항목의 들여쓰기 칸을 넓게 보인다 (글은 그대로, 커서가 있는 줄도 같은 폭)
          const line = lineOf(n.from)
          if (n.from > line.from && /^\s+$/.test(doc.sliceString(line.from, n.from))) out.push(listIndent.range(line.from, n.from))
          if (!/^[-*+]$/.test(doc.sliceString(n.from, n.to)) || lineTouched(n.from)) return
          let depth = 0
          for (let node = n.node.parent; node; node = node.parent) if (node.name === 'BulletList') depth++
          out.push(bullets[Math.min(depth, 3) - 1]!.range(n.from, n.to))
          return
        }
        case 'InlineCode': out.push(Decoration.mark({ class: 'cm-icode' }).range(n.from, n.to)); return
      }
    },
  })

  // 3) [[링크]]와 [@인용]
  for (const l of findWikiLinks(text)) {
    if (drawn(l.from, l.to) || codeAt.at(l.from)) continue
    out.push(touches(l.from, l.to) ? Decoration.mark({ class: 'cm-wikilink' }).range(l.from, l.to) : Decoration.replace({ widget: new HtmlWidget(conceptLinkHtml(l.label, `class="cm-wikichip app-link ${linkChipClass('concept')}"`)) }).range(l.from, l.to))
  }
  if (options) {
    for (const c of text.matchAll(new RegExp(CITE))) {
      const span = { from: c.index, to: c.index + c[0].length }
      if (drawn(span.from, span.to) || codeAt.at(span.from)) continue
      replace(span, noteInline(c[0], options))
    }
  } else {
    for (const c of findCites(text)) if (!mathAt.at(c.from)) out.push(Decoration.mark({ class: 'cm-cite' }).range(c.from, c.to))
  }

  return Decoration.set(out, true)
}

const liveField = StateField.define<DecorationSet>({
  create: build,
  update: (deco, tr) => (tr.docChanged || tr.selection || tr.reconfigured ? build(tr.state) : deco),
  provide: (f) => EditorView.decorations.from(f),
})

const style = HighlightStyle.define([
  { tag: tags.strong, fontWeight: 'var(--fw-strong)' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.link, textDecoration: 'underline' },
  { tag: tags.processingInstruction, color: 'var(--text-3)' }, // 숨기지 않은 # * ` 표시
  { tag: tags.quote, color: 'var(--text-2)' },
  { tag: tags.monospace, fontFamily: 'var(--editor-font)' },
])
// 강조만은 syntaxHighlighting에 맡기지 않는다: Markdown 트리는 수식 안의 _도 강조로 읽는다.
const liveStyle = HighlightStyle.define(style.specs.filter((s) => s.tag !== tags.emphasis && s.tag !== tags.strong))

/** 바로 보기: 읽기 화면처럼 그리기 */
export function livePreview() {
  return [liveField, syntaxHighlighting(liveStyle)]
}

/** 원문 보기: 색만 입힌 원문 (# * ` 표시가 그대로 보인다) */
export function sourceHighlight() {
  return syntaxHighlighting(style)
}
