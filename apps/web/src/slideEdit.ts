// HTML 슬라이드의 글 고치기: 원본 쪽 (12/27 시안 A). 화면 쪽은 SlideEditor.tsx, 가둔 틀은 서버 slideFrame.ts
// - 원본의 글자는 여기서만 바뀐다. 고친 글(data-text-path가 있는 요소)의 자리만 갈아 끼우고 나머지는 한 글자도 바꾸지 않는다.
// - 틀은 「몇째 글이 어떤 조각들로 바뀌었나」를 돌려준다. 슬라이드의 스크립트가 지어낸 말일 수 있어 html은 받지 않는다:
//   글은 글로 넣고, 태그는 원본의 그 글에 있던 것만 다시 쓰고, 모양은 색 · 크기 · 굵기만 정해진 꼴로 받는다
import { t } from './i18n'

export interface SlideStyle { color?: string; size?: number; bold?: boolean }
/** 틀이 돌려주는 조각: 글 · 줄바꿈 · 원본에 있던 태그(t = 그 글 안에서 몇째) · 새로 칠한 글(s만) */
type Piece = string | { br: true } | { t?: number; s: SlideStyle; c: Piece[] }
export interface SlideChange { n: number; s: SlideStyle; c: Piece[]; /** 처음 연 것과 같다 (되돌림) */ same: boolean }

interface Tag { start: number; end: number; name: string }
/** 고칠 수 있는 글 하나: 여는 태그, 안의 글 [end, close), 안에 있는 여는 태그들 */
export interface SlideText extends Tag { close: number; tags: Tag[] }

const TOKEN = /<!--[\s\S]*?-->|<(\/?)([a-z][^\s/>]*)([^>"']*(?:"[^"]*"[^>"']*|'[^']*'[^>"']*)*)>/gi
const RAW = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript'])
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])
export const SIZE_MIN = 6, SIZE_MAX = 400
const COLOR = /^rgb\((\d{1,3}), (\d{1,3}), (\d{1,3})\)$/

/** 원본에서 고칠 수 있는 글들 (차례대로). 닫히지 않았거나 안에 스크립트 · 스타일이 있는 글은 뺀다 */
export function slideTexts(html: string): SlideText[] {
  const found: SlideText[] = []
  let cur: SlideText | null = null, depth = 0, bad = false
  const re = new RegExp(TOKEN)
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const name = m[2]?.toLowerCase()
    if (!name) continue
    const attrs = m[3] ?? '', tag = { start: m.index, end: re.lastIndex, name }
    if (m[1]) {
      if (cur && name === cur.name && --depth === 0) {
        if (!bad) found.push({ ...cur, close: m.index })
        cur = null
      }
      continue
    }
    if (RAW.has(name)) {
      bad = true
      const end = new RegExp(`</${name}(?=[\\s/>])`, 'gi')
      end.lastIndex = re.lastIndex
      const at = end.exec(html)
      if (!at) break
      re.lastIndex = at.index
    }
    const alone = VOID.has(name) || attrs.endsWith('/')
    if (cur) {
      cur.tags.push(tag)
      if (name === cur.name && !alone) depth++
    } else if (!alone && attrs.includes('data-text-path') && /\sdata-text-path\s*=/.test(attrs.replace(/"[^"]*"|'[^']*'/g, '""'))) {
      cur = { ...tag, close: 0, tags: [] }
      depth = 1
      bad = false
    }
  }
  return found
}

/** 조각을 차례로 갈아 끼운다: [start, end)를 text로 */
function splice(html: string, cuts: { start: number; end: number; text: string }[]): string {
  const out: string[] = []
  let at = 0
  for (const c of cuts) { out.push(html.slice(at, c.start), c.text); at = c.end }
  return out.join('') + html.slice(at)
}

/** 틀에 넣을 사본: 글마다 번호(data-rw-n), 그 안의 태그마다 몇째인지(data-rw-t)를 붙인다. 원본에는 남지 않는다 */
export function stampSlides(html: string, texts: SlideText[]): string {
  const mark = (tag: Tag, text: string) => { const at = tag.start + 1 + tag.name.length; return { start: at, end: at, text } }
  return splice(html, texts.flatMap((x, n) => [mark(x, ` data-rw-n="${n}"`), ...x.tags.map((tag, i) => mark(tag, ` data-rw-t="${i}"`))]))
}

const record = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? { ...v } : null)

/** 받은 모양에서 색 · 크기 · 굵기만, 정해진 꼴일 때만 */
export function readStyle(v: unknown): SlideStyle {
  const s = record(v) ?? {}
  return {
    ...(typeof s.color === 'string' && COLOR.test(s.color) && { color: s.color }),
    ...(typeof s.size === 'number' && Number.isInteger(s.size) && s.size >= SIZE_MIN && s.size <= SIZE_MAX && { size: s.size }),
    ...(typeof s.bold === 'boolean' && { bold: s.bold }),
  }
}

/** 틀에서 온 말을 읽는다. 원본에 없는 글 · 태그를 가리키거나 너무 길면 null */
export function readChange(v: unknown, texts: SlideText[]): SlideChange | null {
  const m = record(v), n = m?.n
  const text = typeof n === 'number' ? texts[n] : undefined
  if (!m || typeof n !== 'number' || !text) return null
  let left = 200_000
  const pieces = (list: unknown, depth: number): Piece[] | null => {
    if (!Array.isArray(list) || depth > 20) return null
    const out: Piece[] = []
    for (const x of list) {
      left -= typeof x === 'string' ? x.length + 1 : 1
      if (left < 0) return null
      if (typeof x === 'string') { out.push(x); continue }
      const r = record(x)
      if (!r) return null
      if (r.br) { out.push({ br: true }); continue }
      const at = r.t, c = pieces(r.c, depth + 1)
      if (!c || (at !== undefined && !(typeof at === 'number' && text.tags[at]))) return null
      out.push({ ...(typeof at === 'number' && { t: at }), s: readStyle(r.s), c })
    }
    return out
  }
  const c = pieces(m.c, 0)
  return c && { n, s: readStyle(m.s), c, same: m.same === true }
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;')
const css = (s: SlideStyle): [string, string][] => [
  ...(s.color === undefined ? [] : [['color', s.color] satisfies [string, string]]),
  ...(s.size === undefined ? [] : [['font-size', `${s.size}px`] satisfies [string, string]]),
  ...(s.bold === undefined ? [] : [['font-weight', s.bold ? '700' : '400'] satisfies [string, string]]),
]

/** style 글의 한 속성을 바꾸거나 끝에 더한다. 값 속의 &quot; 같은 것의 `;`는 끝으로 보지 않는다 */
function setProp(style: string, prop: string, value: string): string {
  let hit = false
  const next = style.replace(new RegExp(`(^|;)(\\s*)${prop}(\\s*:\\s*)(?:&#?\\w+;|[^;])*`, 'gi'), (_, a: string, b: string, colon: string) => { hit = true; return `${a}${b}${prop}${colon}${value}` })
  if (hit) return next
  const body = style.trimEnd()
  return `${body}${!body ? '' : body.endsWith(';') && !/&#?\w+;$/.test(body) ? ' ' : '; '}${prop}: ${value}`
}

/** 여는 태그의 style에서 고친 것만 바꾼다. 다른 속성은 그대로 */
export function styleTag(tag: string, s: SlideStyle): string {
  const props = css(s)
  if (!props.length) return tag
  const put = (style: string) => props.reduce((now, [k, v]) => setProp(now, k, v), style)
  const attr = /([^\s"'>/=]+)(?:(\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+))?/g
  attr.lastIndex = /^<[^\s/>]+/.exec(tag)?.[0].length ?? 1
  for (let m = attr.exec(tag); m; m = attr.exec(tag)) {
    if (m[1]?.toLowerCase() !== 'style') continue
    const value = m[3] ?? '', q = value.startsWith("'") ? "'" : '"'
    return `${tag.slice(0, m.index)}${m[1]}${m[2] ?? '='}${q}${put(/^["']/.test(value) ? value.slice(1, -1) : value)}${q}${tag.slice(attr.lastIndex)}`
  }
  const at = tag.endsWith('/>') ? tag.length - 2 : tag.length - 1
  return `${tag.slice(0, at)} style="${put('')}"${tag.slice(at)}`
}

/** 고친 글들을 원본에 끼운다. 고치지 않은 곳은 한 글자도 바뀌지 않는다 */
export function applyChanges(html: string, texts: SlideText[], changes: ReadonlyMap<number, SlideChange>): string {
  const render = (text: SlideText, list: Piece[]): string => list.map((p): string => {
    if (typeof p === 'string') return escape(p)
    if ('br' in p) return '<br>'
    const inner = render(text, p.c), tag = p.t === undefined ? undefined : text.tags[p.t]
    if (!tag) return css(p.s).length ? `${styleTag('<span>', p.s)}${inner}</span>` : inner
    const open = styleTag(html.slice(tag.start, tag.end), p.s)
    return VOID.has(tag.name) || (open.endsWith('/>') && !inner) ? open : `${open}${inner}</${tag.name}>`
  }).join('')
  return splice(html, [...changes.values()].sort((a, b) => a.n - b.n).flatMap((c) => {
    const x = texts[c.n]
    return x ? [{ start: x.start, end: x.close, text: styleTag(html.slice(x.start, x.end), c.s) + render(x, c.c) }] : []
  }))
}

/** 판의 한 줄에 적을 이름: 고치기 전의 글 앞부분 */
export function slideTextName(html: string, x: SlideText): string {
  const s = html.slice(x.end, x.close).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
  return s.length > 24 ? `${s.slice(0, 24)}…` : s || t('빈 글', 'empty text')
}

/** 이 슬라이드의 글이 이미 쓰는 색 (많이 쓴 차례, 비슷한 색은 하나로). 어울리지 않는 색이 섞이지 않게 여기서만 고른다 */
export function slideColors(html: string, texts: SlideText[], max = 8): string[] {
  const count = new Map<string, number>()
  for (const x of texts) for (const tag of [x, ...x.tags]) {
    const m = /["';\s]color\s*:\s*(?:rgb\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*\)|#([0-9a-f]{6})\b)/i.exec(html.slice(tag.start, tag.end))
    if (!m) continue
    const rgb = m[4] ? [0, 2, 4].map((i) => parseInt(m[4]!.slice(i, i + 2), 16)) : [Number(m[1]), Number(m[2]), Number(m[3])]
    const key = `rgb(${rgb.join(', ')})`
    count.set(key, (count.get(key) ?? 0) + 1)
  }
  const parts = (c: string) => (COLOR.exec(c) ?? []).slice(1).map(Number)
  const near = (a: string, b: string) => { const y = parts(b); return Math.hypot(...parts(a).map((v, i) => v - (y[i] ?? 0))) < 16 }
  const out: string[] = []
  for (const [c] of [...count].sort((a, b) => b[1] - a[1])) if (out.length < max && !out.some((o) => near(o, c))) out.push(c)
  return out
}
