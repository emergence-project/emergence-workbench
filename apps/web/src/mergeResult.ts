/**
 * 병합 편집기의 결과 칸 (CodeMirror): 글을 직접 고칠 수 있고, 토막마다 자리와 고름을 함께 쥔다.
 * 고름도 되돌리기(⌘Z)에 든다: 글이 바뀔 때마다 그 앞의 자리와 고름을 되돌리기에 얹어 둔다
 */
import { defaultKeymap, history, historyKeymap, invertedEffects, isolateHistory } from '@codemirror/commands'
import { EditorState, RangeSetBuilder, type RangeSet, StateEffect, StateField, type ChangeSet, type Text, type TransactionSpec } from '@codemirror/state'
import { Decoration, EditorView, gutterLineClass, GutterMarker, gutterWidgetClass, keymap, lineNumbers, WidgetType, type DecorationSet } from '@codemirror/view'
import { changedPart } from './lineBreaks'
import { chunkAt } from './mergeFile'
import { isOpen, pickLines, type Chunk, type Mark, type Pick } from './mergeText'
import { editorTheme } from './TextEditDialog'

const setMarks = StateEffect.define<Mark[]>()
const setCurrent = StateEffect.define<number>()
export const posOf = (doc: Text, line: number) => (line >= doc.lines ? doc.length : doc.line(line + 1).from)

/** 고친 뒤의 자리: 줄 앞에 적은 것은 그 토막의 것, 앞줄 끝에 적은 것은 앞 토막의 것이다. 글이 닿은 토막은 「직접 편집」이 된다 */
export function mapMarks(marks: Mark[], chunks: Chunk[], before: Text, after: Text, changes: ChangeSet): Mark[] {
  const hit = new Set<number>()
  changes.iterChangedRanges((a, z) => {
    const first = before.lineAt(a).number - 1, last = before.lineAt(z).number - 1
    for (let i = chunkAt(marks, first); i < marks.length && marks[i]!.at <= last; i++) {
      const from = marks[i]!.at, to = marks[i + 1]?.at ?? before.lines
      // 토막의 글에 닿았을 때만: 앞줄 끝에서 줄만 늘린 것은 아니다
      if (to > from && z >= posOf(before, from) && (to >= before.lines || a < posOf(before, to))) hit.add(i)
    }
  })
  let prev = 0
  return marks.map((m, i) => {
    let at = 0
    if (m.at > 0) {
      const pos = m.at >= before.lines ? changes.mapPos(before.length, -1) : changes.mapPos(posOf(before, m.at), -1), line = after.lineAt(pos)
      at = m.at >= before.lines || pos > line.from ? line.number : line.number - 1
    }
    prev = Math.max(prev, at)
    return { at: prev, pick: hit.has(i) && chunks[i]!.kind !== 'same' ? 'edited' : m.pick }
  })
}

class Say extends WidgetType {
  constructor(readonly text: string, readonly cls: string, readonly act: string, readonly run: () => void) { super() }
  override eq(o: Say) { return o.text === this.text && o.cls === this.cls && o.act === this.act }
  override toDOM() {
    const el = document.createElement('div'), b = document.createElement('span')
    el.className = `mg-say ${this.cls}`
    b.textContent = this.text
    el.append(b)
    if (this.act) {
      const act = document.createElement('button')
      act.type = 'button'; act.className = 'a'; act.textContent = this.act
      act.addEventListener('mousedown', (e) => e.preventDefault())
      act.addEventListener('click', () => this.run())
      el.append(act)
    }
    return el
  }
  override ignoreEvent() { return true }
}

/** 줄 번호 칸에도 같은 상태를 칠한다: 막대가 위 칸처럼 맨 왼쪽에 선다 */
class Edge extends GutterMarker {
  constructor(override readonly elementClass: string) { super() }
  override eq(o: Edge) { return o.elementClass === this.elementClass }
}

export interface ResultWords { /** 토막 위의 한 줄: 지금 상태 */ say(i: number, pick: Pick): string; /** 아직 고르지 않은 충돌에 둘 단추 */ keepBase: string; /** 읽어 주는 이름 */ label: string }
interface ResultSpec { chunks: Chunk[]; lines: string[]; marks: Mark[]; words: ResultWords; head?(line: string): boolean; onChange(lines: string[], marks: Mark[]): void; onSave(): void }
const now = StateField.define<number>({ create: () => -1, update: (v, tr) => tr.effects.reduce((x, e) => (e.is(setCurrent) ? e.value : x), v) })

/** 결과 글의 상태 (화면 없이도 시험한다). keepBase = 충돌 위의 「처음 글 유지」를 눌렀다 */
export function resultState(o: ResultSpec, keepBase: (i: number) => void = () => {}) {
  const { chunks } = o
  const field = StateField.define<Mark[]>({
    create: () => o.marks,
    update(marks, tr) {
      let next = tr.docChanged ? null : marks
      for (const e of tr.effects) if (e.is(setMarks)) next = e.value // 묶인 되돌리기는 마지막 것이 가장 앞의 상태다
      return next ?? mapMarks(marks, chunks, tr.startState.doc, tr.newDoc, tr.changes)
    },
  })
  const paint = (state: EditorState): { text: DecorationSet; edge: RangeSet<GutterMarker> } => {
    const marks = state.field(field), at = state.field(now), b = new RangeSetBuilder<Decoration>(), edge = new RangeSetBuilder<GutterMarker>(), { doc } = state
    marks.forEach((m, i) => {
      const c = chunks[i]!, end = marks[i + 1]?.at ?? doc.lines, open = isOpen(c, m.pick)
      const cls = c.kind === 'same' ? '' : `mg-hit ${open ? 'open' : m.pick === 'none' || m.pick === 'base' ? 'out' : 'in'}${i === at ? ' at' : ''}`
      if (cls) b.add(posOf(doc, m.at), posOf(doc, m.at), Decoration.widget({ block: true, side: m.at >= doc.lines ? 1 : -1, widget: new Say(o.words.say(i, m.pick), cls, open ? o.words.keepBase : '', () => keepBase(i)) }))
      for (let n = m.at; n < end && n < doc.lines; n++) {
        const line = doc.line(n + 1), full = [cls, o.head?.(line.text) ? 'mg-h' : ''].filter(Boolean).join(' ')
        if (full) b.add(line.from, line.from, Decoration.line({ class: full }))
        if (cls) edge.add(line.from, line.from, new Edge(cls))
      }
    })
    return { text: b.finish(), edge: edge.finish() }
  }
  const state = EditorState.create({
    doc: o.lines.join('\n'),
    extensions: [
      field, now, EditorView.decorations.compute([field, now, 'doc'], (s) => paint(s).text), gutterLineClass.compute([field, now, 'doc'], (s) => paint(s).edge), gutterWidgetClass.of((_, w) => (w instanceof Say ? new Edge(`mg-say-no ${w.cls}`) : null)), lineNumbers(), history(), EditorView.lineWrapping, editorTheme, EditorView.contentAttributes.of({ 'aria-label': o.words.label }),
      invertedEffects.of((tr) => (tr.docChanged || tr.effects.some((e) => e.is(setMarks)) ? [setMarks.of(tr.startState.field(field))] : [])),
      keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => { o.onSave(); return true } }, ...defaultKeymap, ...historyKeymap]),
      EditorView.updateListener.of((u) => { if (u.state.field(field) !== u.startState.field(field) || u.docChanged) o.onChange(u.state.doc.toString().split('\n'), u.state.field(field)) }),
    ],
  })
  /** 토막 하나의 고름을 바꾸는 고침 */
  const pick = (s: EditorState, i: number, next: Pick): TransactionSpec => {
    const marks = s.field(field), old = s.doc.toString().split('\n')
    // 줄이 하나도 없는 글은 빈 줄 하나로 보인다: 빈 글에 넣을 때 그 빈 줄을 남기지 않는다
    const own = old.length === 1 && old[0] === '' ? [] : old
    const from = Math.min(marks[i]!.at, own.length), to = Math.min(marks[i + 1]?.at ?? own.length, own.length)
    const lines = [...own.slice(0, from), ...pickLines(chunks[i]!, next), ...own.slice(to)], by = lines.length - own.length
    const change = changedPart(old.join('\n'), lines.join('\n'))
    return { ...(change && { changes: change }), effects: [setMarks.of(marks.map((m, k): Mark => (k === i ? { at: from, pick: next } : k > i ? { ...m, at: m.at + by } : m))), setCurrent.of(i)], annotations: isolateHistory.of('full') }
  }
  return { state, marks: (s: EditorState) => s.field(field), pick }
}

export interface ResultView { view: EditorView; marks(): Mark[]; pick(i: number, pick: Pick): void; /** 지금 보는 변경을 표시한다 */ focusChunk(i: number): void; destroy(): void }
export function resultView(parent: HTMLElement, o: ResultSpec): ResultView {
  const r = resultState(o, (i) => api.pick(i, 'base')), view = new EditorView({ parent, state: r.state })
  const api: ResultView = {
    view, marks: () => r.marks(view.state),
    pick: (i, pick) => view.dispatch(r.pick(view.state, i, pick)),
    focusChunk: (i) => { if (view.state.field(now) !== i) view.dispatch({ effects: setCurrent.of(i) }) },
    destroy: () => view.destroy(),
  }
  return api
}
