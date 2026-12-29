// 노트 글 속 작업물 (12/22 사용자 「노트 속 작업물 이름 누르면 탭 열리는 것도 더해줘」): 경로를 이름 칩으로 보이고, 누르면 가운데 탭.
// 무엇이 작업물을 가리키는지는 쓰임을 세는 규칙과 하나다 (@rw/core OUTPUT_IN_TEXT). 파일의 글은 바꾸지 않는다
import { OUTPUT_IN_TEXT } from '@rw/core'
import { linkChipClass, linkMarkHtml } from './linkMark'
import { t } from './i18n'
import { opensOutside } from './outputOpen'

/** label: [글](경로)의 글 (그 글이 경로가 아닐 때만). source: 글에서 고른 자리를 찾을 때 칩이 대신한 원문 (recordMarks.ts) */
export interface OutputMention { from: number; to: number; id: string; name: string; label?: string; source: string }
type Span = readonly [number, number]

const IMAGES = /!\[\[[^\]\n]*\]\]|!\[[^\]\n]*\]\((?:<[^<>\n]*>|[^()\n]*)\)/g
const LINKS = /(?<!!)\[([^[\]\n]*)\]\((<[^<>\n]*>|[^()\n]*)\)/g
const CODES = /(?<!`)(`+)(?!`)([^\n]*?[^`\n])\1(?!`)/g
const idIn = (s: string) => s.matchAll(OUTPUT_IN_TEXT).next().value?.[1]

/**
 * 글에서 칩이 될 자리 (차례대로, 겹치지 않게). nameOf: 있는 작업물의 이름, 없으면 undefined(글 그대로 둔다).
 * `…` 안은 전부가 경로일 때만(명령 속 경로는 코드 그대로), 그림(![…])은 그림으로 둔다. skip: 수식 · 코드 블록처럼 건너뛸 자리
 */
export function findOutputMentions(text: string, nameOf: (id: string) => string | undefined, skip: readonly Span[] = []): OutputMention[] {
  if (!text.includes('outputs/')) return []
  const out: OutputMention[] = []
  const taken: Span[] = [...skip]
  const free = (from: number, to: number) => !taken.some(([a, b]) => from < b && to > a)
  for (const m of text.matchAll(IMAGES)) taken.push([m.index, m.index + m[0].length])
  for (const m of text.matchAll(CODES)) {
    const from = m.index, to = from + m[0].length, inner = m[2]!.trim()
    if (!free(from, to)) continue
    taken.push([from, to])
    const id = /^[\w.\-/]*$/.test(inner.slice(0, inner.indexOf('outputs/'))) ? idIn(inner) : undefined
    const rest = id ? inner.slice(inner.indexOf(id) + id.length) : 'x'
    const name = id && (rest === '' || rest.startsWith('/')) ? nameOf(id) : undefined
    if (id && name) out.push({ from, to, id, name, source: inner })
  }
  for (const m of text.matchAll(LINKS)) {
    const from = m.index, to = from + m[0].length, label = m[1]!.trim()
    const url = m[2]!.replace(/^<|>$/g, '')
    const id = /^[a-z][a-z0-9+.-]*:|^\/\//i.test(url) ? undefined : idIn(url)
    // [`경로`](경로)는 앞에서 이미 칩이 된 안쪽을 빼고 링크 전체를 한 칩으로
    const inside = out.findIndex((x) => x.from > from && x.to < to)
    if (skip.some(([a, b]) => from < b && to > a)) continue
    const name = id && nameOf(id)
    if (id && name) {
      if (inside !== -1) out.splice(inside, 1)
      out.push({ from, to, id, name, source: label, ...(label && !idIn(label) && { label }) })
    }
    if ((id && name) || inside === -1) taken.push([from, to])
  }
  for (const m of text.matchAll(OUTPUT_IN_TEXT)) {
    const id = m[1]!, name = nameOf(id)
    if (!name) continue
    let from = m.index + m[0].indexOf('outputs/'), to = m.index + m[0].length
    while (from > 0 && /[\w.\-/]/.test(text[from - 1]!)) from--
    if (text.startsWith('//', from) || text[from - 1] === ':') continue // 웹 주소
    if (text.startsWith(`/${name}`, to)) to += name.length + 1
    else to += /^\/[^\s`'"()<>[\]{}|*,;\u0001]*/.exec(text.slice(to))?.[0].replace(/[.:!?]+$/, '').length ?? 0
    if (free(from, to)) out.push({ from, to, id, name, source: text.slice(from, to) })
  }
  return out.sort((a, b) => a.from - b.from)
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** 칩의 HTML: 읽기 화면과 바로 보기가 같이 쓴다. label: 링크에 적은 글을 그린 HTML (없으면 작업물 이름) */
export function outputChipHtml(m: OutputMention, label?: string): string {
  const tip = opensOutside({ ext: m.name.split('.').pop()?.toLowerCase() ?? '' })
    ? t(`작업물 「${m.name}」 · 다른 앱으로 엽니다`, `Output "${m.name}" · opens in another app`)
    : t(`작업물 「${m.name}」 · 가운데 탭으로 엽니다`, `Output "${m.name}" · opens as a tab in the center`)
  return `<span class="ob-output memo-path ${linkChipClass('file')}" role="link" tabindex="0" data-output="${esc(m.id)}" data-source="${esc(m.source)}" title="${esc(tip)}">${linkMarkHtml('file')}${label ?? esc(m.name)}</span>`
}

/** 누른 곳(또는 Enter를 누른 곳)의 작업물 칩. 칩이 아니면 null */
export function outputPressed(e: { target: EventTarget | null; key?: string }): string | null {
  if (e.key !== undefined && e.key !== 'Enter') return null
  return e.target instanceof Element ? e.target.closest('.ob-output')?.getAttribute('data-output') ?? null : null
}
