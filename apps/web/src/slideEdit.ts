// HTML 슬라이드의 글 고치기: 원본 쪽 (12/27 시안 A). 화면 쪽은 SlideEditor.tsx, 가둔 틀은 서버 slideFrame.ts
// - 원본의 글자는 여기서만 바뀐다. 고친 글(data-text-path가 있는 요소)의 자리만 갈아 끼우고 나머지는 한 글자도 바꾸지 않는다.
// - 틀은 「몇째 글이 어떤 조각들로 바뀌었나」를 돌려준다. 슬라이드의 스크립트가 지어낸 말일 수 있어 html은 받지 않는다:
//   글은 글로 넣고, 태그는 원본의 그 글에 있던 것만 다시 쓰고, 모양은 색 · 크기 · 굵기만 정해진 꼴로 받는다
import { t } from './i18n'

export interface SlideStyle { color?: string; size?: number; bold?: boolean }
/** 틀이 돌려주는 조각: 글 · 줄바꿈 · 원본에 있던 태그(t = 그 글 안에서 몇째) · 새로 칠한 글(s만) */
type Piece = string | { br: true } | { t?: number; s: SlideStyle; c: Piece[] }
export interface SlideChange { n: number; s: SlideStyle; c: Piece[]; /** 처음 연 것과 같다 (되돌림) */ same: boolean }

export interface Tag { start: number; end: number; name: string }
/** 고칠 수 있는 글 하나: 여는 태그, 안의 글 [end, close), 안에 있는 여는 태그들 */
export interface SlideText extends Tag { close: number; tags: Tag[] }

const TOKEN = /<!--[\s\S]*?-->|<(\/?)([a-z][^\s/>]*)([^>"']*(?:"[^"]*"[^>"']*|'[^']*'[^>"']*)*)>/gi
const RAW = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript'])
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])
export const SIZE_MIN = 6, SIZE_MAX = 400
const COLOR = /^rgb\((\d{1,3}), (\d{1,3}), (\d{1,3})\)$/

/** 상자가 아닌 것: 쪽의 머리와 틀. 글 속의 태그와 svg 속의 도형도 따로 옮기지 않는다 */
const NO_BOX = new Set(['html', 'head', 'body', 'title', 'meta', 'link', 'base'])

/** 원본에서 고칠 수 있는 글들 (차례대로). 닫히지 않았거나 안에 스크립트 · 스타일이 있는 글은 뺀다 */
export const slideTexts = (html: string): SlideText[] => scanSlides(html).texts

/** 글 속에 있으면 글 하나가 아니라 여러 글을 담은 상자다 */
const BLOCK = new Set(['address', 'article', 'aside', 'blockquote', 'body', 'button', 'dd', 'div', 'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'select', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul', 'svg', 'video', 'canvas'])
/** 안의 글까지 손대지 않는 것 */
const SEALED = new Set(['head', 'select', 'svg', 'math'])
/** 주소가 하나도 없는 쪽에서 앱이 찾은 글들의 자리 (명세 169): 글자를 바로 담고, 안에 다른 상자가 없고, 제대로 닫힌 요소. 에이전트가 주소를 붙이지 않아도 된다 */
function plainTexts(html: string): Set<number> {
  const out = new Set<number>(), open: { start: number; name: string; text: boolean; block: boolean; sealed: boolean }[] = []
  const re = new RegExp(TOKEN)
  let last = 0
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const name = m[2]?.toLowerCase(), top = open.at(-1)
    if (top && /\S/.test(html.slice(last, m.index).replace(/&nbsp;/g, ' '))) top.text = true
    last = re.lastIndex
    if (!name) continue
    if (m[1]) {
      const i = open.map((x) => x.name).lastIndexOf(name)
      if (i < 0) continue
      const x = open[i]
      if (x && i === open.length - 1 && x.text && !x.block && !x.sealed && x.name !== 'html' && x.name !== 'body') out.add(x.start)
      open.length = i
      continue
    }
    if (BLOCK.has(name)) for (const x of open) x.block = true
    if (RAW.has(name)) {
      const end = new RegExp(`</${name}(?=[\\s/>])`, 'gi')
      end.lastIndex = re.lastIndex
      const at = end.exec(html)
      if (!at) break
      re.lastIndex = last = at.index
    }
    if (!VOID.has(name) && !(m[3] ?? '').endsWith('/')) open.push({ start: m.index, name, text: false, block: false, sealed: SEALED.has(name) || RAW.has(name) || !!top?.sealed })
  }
  return out
}
/** 앱이 더한 글(data-placeholder)만 주소가 있는 쪽도 앱이 찾는다 */
const addressed = (html: string) => [...html.matchAll(TOKEN)].some((m) => !m[1] && /\sdata-text-path\s*=/.test(m[3] ?? '') && !/\sdata-placeholder\s*=/.test(m[3] ?? ''))

/** 원본을 한 번 읽어 고칠 수 있는 글들과, 끌어 옮길 수 있는 상자의 여는 태그들(장도 든다)을 찾는다 */
export function scanSlides(html: string): { texts: SlideText[]; boxes: Tag[] } {
  const found: SlideText[] = [], boxes: Tag[] = []
  let cur: SlideText | null = null, depth = 0, bad = false, svg = 0
  const plain = addressed(html) ? null : plainTexts(html)
  const re = new RegExp(TOKEN)
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const name = m[2]?.toLowerCase()
    if (!name) continue
    const attrs = m[3] ?? '', tag = { start: m.index, end: re.lastIndex, name }
    if (m[1]) {
      if (name === 'svg' && svg) svg--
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
    if (!cur && !svg && !RAW.has(name) && !NO_BOX.has(name) && (!VOID.has(name) || name === 'img')) boxes.push(tag)
    if (name === 'svg' && !alone) svg++
    if (cur) {
      cur.tags.push(tag)
      if (name === cur.name && !alone) depth++
    } else if (!alone && (plain?.has(tag.start) || attrs.includes('data-text-path') && /\sdata-text-path\s*=/.test(attrs.replace(/"[^"]*"|'[^']*'/g, '""')))) {
      cur = { ...tag, close: 0, tags: [] }
      depth = 1
      bad = false
    }
  }
  return { texts: found, boxes }
}

/** 조각을 차례로 갈아 끼운다: [start, end)를 text로 */
function splice(html: string, cuts: { start: number; end: number; text: string }[]): string {
  const out: string[] = []
  let at = 0
  for (const c of cuts) { out.push(html.slice(at, c.start), c.text); at = c.end }
  return out.join('') + html.slice(at)
}

/** 틀에 넣을 사본: 글마다 번호(data-rw-n), 그 안의 태그마다 몇째인지(data-rw-t), 상자마다 번호(data-rw-b)를 붙인다. 원본에는 남지 않는다 */
export function stampSlides(html: string, texts: SlideText[], boxes: Tag[] = []): string {
  const mark = (tag: Tag, text: string) => { const at = tag.start + 1 + tag.name.length; return { start: at, end: at, text } }
  const cuts = [...boxes.map((tag, i) => mark(tag, ` data-rw-b="${i}"`)), ...texts.flatMap((x, n) => [mark(x, ` data-rw-n="${n}"`), ...x.tags.map((tag, i) => mark(tag, ` data-rw-t="${i}"`))])]
  return splice(html, cuts.sort((a, b) => a.start - b.start))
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
export const styleTag = (tag: string, s: SlideStyle): string => putStyle(tag, css(s))
function putStyle(tag: string, props: [string, string][]): string {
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

/** 상자를 옮긴 자리: 원본의 translate (장의 px) */
export interface SlideMove { b: number; x: number; y: number; /** 처음 자리로 돌아왔다 */ same: boolean }
/** 틀에서 온 「상자를 옮겼다」. 원본에 없는 상자나 터무니없는 자리면 null */
export function readMove(v: unknown, boxes: readonly unknown[]): SlideMove | null {
  const m = record(v), ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 20_000
  if (!m || typeof m.b !== 'number' || !boxes[m.b] || !ok(m.x) || !ok(m.y)) return null
  return { b: m.b, x: Math.round(m.x), y: Math.round(m.y), same: m.same === true }
}

/** 고친 글들과 옮긴 상자들을 원본에 끼운다. 고치지 않은 곳은 한 글자도 바뀌지 않는다 */
export const applyChanges = (html: string, texts: SlideText[], changes: ReadonlyMap<number, SlideChange>, boxes: Tag[] = [], moves: ReadonlyMap<number, SlideMove> = new Map()): string => editDeck(html, texts, changes, boxes, moves).html

/**
 * applyChanges에 더해, 고친 원본에서 상자마다의 새 자리를 같은 번호로 돌려준다.
 * 고친 원본을 다시 읽어 찾으면 안 된다: 주소가 없는 쪽에서는 글 전체를 칠한 태그가 새 상자로 세어져 뒤의 번호가 밀린다
 */
export function editDeck(html: string, texts: SlideText[], changes: ReadonlyMap<number, SlideChange>, boxes: Tag[], moves: ReadonlyMap<number, SlideMove>): { html: string; boxes: Tag[] } {
  const moved = new Map([...moves.values()].flatMap((m): [number, SlideMove][] => { const b = boxes[m.b]; return b ? [[b.start, m]] : [] }))
  const shift = (tag: string, start: number) => { const m = moved.get(start); return m ? putStyle(tag, [['translate', `${m.x}px ${m.y}px`]]) : tag }
  const edited = new Set([...changes.keys()].map((n) => texts[n]?.start))
  const render = (text: SlideText, list: Piece[]): string => list.map((p): string => {
    if (typeof p === 'string') return escape(p)
    if ('br' in p) return '<br>'
    const inner = render(text, p.c), tag = p.t === undefined ? undefined : text.tags[p.t]
    if (!tag) return css(p.s).length ? `${styleTag('<span>', p.s)}${inner}</span>` : inner
    const open = styleTag(html.slice(tag.start, tag.end), p.s)
    return VOID.has(tag.name) || (open.endsWith('/>') && !inner) ? open : `${open}${inner}</${tag.name}>`
  }).join('')
  const cuts = [...changes.values()].flatMap((c) => {
    const x = texts[c.n]
    return x ? [{ start: x.start, end: x.close, text: shift(styleTag(html.slice(x.start, x.end), c.s), x.start) + render(x, c.c) }] : []
  })
  for (const m of moves.values()) { const b = boxes[m.b]; if (b && !edited.has(b.start)) cuts.push({ start: b.start, end: b.end, text: shift(html.slice(b.start, b.end), b.start) }) }
  const out = splice(html, cuts.sort((a, b) => a.start - b.start)), open = new RegExp(TOKEN.source, 'iy')
  return {
    html: out,
    // 상자는 고친 글의 안에 있지 않다: 앞에서 끼운 글만큼 밀리고, 여는 태그의 길이만 다시 잰다
    boxes: boxes.map((b) => {
      const start = cuts.reduce((at, c) => (c.start < b.start ? at + c.text.length - (c.end - c.start) : at), b.start)
      open.lastIndex = start
      return { ...b, start, end: start + (open.exec(out)?.[0].length ?? b.end - b.start) }
    }),
  }
}

// ---------- 장과 텍스트 상자 더하기 · 복제 · 삭제 (12/28 시안 A 「＋ 추가」) ----------

/** 장 하나: 여는 태그와 닫는 태그의 자리 [start, end) · 안쪽 끝 close. flow = 쪽의 흐름에 놓인 장(position이 없다), w = 장의 폭(px) */
export interface Slide extends Tag { close: number; stop: number; flow: boolean; w: number }

/** 여는 태그의 짝인 닫는 태그 [close, stop). 없으면 null */
function closing(html: string, tag: Tag): { close: number; stop: number } | null {
  const re = new RegExp(TOKEN)
  re.lastIndex = tag.end
  let depth = 1
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const name = m[2]?.toLowerCase()
    if (!name) continue
    if (!m[1] && RAW.has(name)) {
      const end = new RegExp(`</${name}(?=[\\s/>])`, 'gi')
      end.lastIndex = re.lastIndex
      const at = end.exec(html)
      if (!at) return null
      re.lastIndex = at.index
    } else if (name === tag.name) {
      if (!m[1]) { if (!(m[3] ?? '').endsWith('/')) depth++ } else if (--depth === 0) return { close: m.index, stop: re.lastIndex }
    }
  }
  return null
}

/** 틀이 알린 장들을 원본에서 찾는다. 스크립트가 만든 장이 있거나 차례 · 겹침이 어긋나면 null: 그런 쪽에는 장을 더하지 않는다 */
export function readDeck(v: unknown, html: string, boxes: Tag[]): Slide[] | null {
  if (!Array.isArray(v) || !v.length || v.length > 2000) return null
  const out: Slide[] = []
  for (const x of v) {
    const m = record(x), box = typeof m?.b === 'number' ? boxes[m.b] : undefined, end = box && closing(html, box)
    if (!m || !box || !end || box.start < (out.at(-1)?.stop ?? 0)) return null
    out.push({ ...box, ...end, flow: m.flow === true, w: typeof m.w === 'number' && m.w >= 100 && m.w <= 10_000 ? m.w : 1280 })
  }
  return out
}

const free = (html: string, name: (k: number) => string) => { for (let k = 1; ; k++) if (!html.includes(`"${name(k)}"`)) return name(k) }
/** 새 장의 여는 태그: 옆 장의 것을 그대로 쓰되 주소(id · data-frame-id)는 겹치지 않게 */
const freshTag = (html: string, s: Slide) => html.slice(s.start, s.end).replace(/(\s(?:id|data-frame-id)\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+)/gi, (_, a: string) => `${a}"${free(html, (k) => `slide-${k}`)}"`)
const attrText = (s: string) => escape(s).replace(/"/g, '&quot;')
const textBox = (path: string, hint: string, style: string) => `<div data-text-path="${path}" data-placeholder="${attrText(hint)}" style="position: absolute; box-sizing: border-box; margin: 0; ${style}"></div>`
const px = (s: Slide, part: number) => `${Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(s.w * part)))}px`

export type SlideAdd = 'text' | 'slide' | 'copy' | 'remove'
/** 장 at(1부터)에 하는 일. 고친 원본과, 그 뒤에 볼 장, 바로 고칠 글의 자리를 돌려준다. 할 수 없으면 null */
export function addToDeck(html: string, slides: Slide[], at: number, what: SlideAdd, color: string | undefined): { html: string; at: number; enter?: number } | null {
  const s = slides[at - 1]
  if (!s) return null
  const ink = color ? `; color: ${color}` : ''
  // 흐름에 놓인 장은 그 안에 자리를 정한 상자를 둘 수 있게 한다
  const seat = (tag: string) => (s.flow ? putStyle(tag, [['position', 'relative']]) : tag)
  if (what === 'remove') return slides.length < 2 ? null : { html: html.slice(0, s.start) + html.slice(s.stop).replace(/^[ \t]*\n/, ''), at: Math.min(at, slides.length - 1) }
  if (what === 'copy') return { html: `${html.slice(0, s.stop)}\n${freshTag(html, s)}${html.slice(s.end, s.stop)}${html.slice(s.stop)}`, at: at + 1 }
  if (what === 'slide') {
    const open = `${html.slice(0, s.stop)}\n${seat(freshTag(html, s))}\n`
    return {
      html: `${open}${textBox('title', t('눌러서 제목 입력', 'Click to add a title'), `left: 6%; top: 8%; width: 88%; font-size: ${px(s, 0.034)}; font-weight: 700${ink}`)}\n${textBox('body', t('눌러서 내용 입력', 'Click to add text'), `left: 6%; top: 25%; width: 88%; font-size: ${px(s, 0.02)}${ink}`)}\n</${s.name}>${html.slice(s.stop)}`,
      at: at + 1, enter: open.length,
    }
  }
  const head = html.slice(0, s.start) + seat(html.slice(s.start, s.end)) + html.slice(s.end, s.close)
  return { html: `${head}${textBox(free(html, (k) => `box-${k}`), t('눌러서 글 입력', 'Click to add text'), `left: 30%; top: 45%; width: 40%; font-size: ${px(s, 0.02)}${ink}`)}\n${html.slice(s.close)}`, at, enter: head.length }
}

/** 상자 하나를 지운다. 장 안에 온전히 든 상자만: 장이나 장을 감싼 것이면 null. at = 그 상자가 있던 장 */
export function removeBox(html: string, slides: Slide[], box: Tag | undefined): { html: string; at: number } | null {
  if (!box) return null
  const stop = VOID.has(box.name) || html.slice(box.start, box.end).endsWith('/>') ? box.end : closing(html, box)?.stop
  const at = stop === undefined ? -1 : slides.findIndex((s) => box.start >= s.end && stop <= s.close)
  return at < 0 ? null : { html: html.slice(0, box.start) + html.slice(stop).replace(/^[ \t]*\n/, ''), at: at + 1 }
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
  // 슬라이드가 머리에 적어 둔 색 (앱에서 만든 슬라이드: 글이 아직 없어도 고를 색이 있다)
  const own = /<meta\s[^>]*name=["']hz:colors["'][^>]*content=["']([^"']*)["']/i.exec(html.slice(0, 4096))?.[1] ?? ''
  for (const [, hex = ''] of own.matchAll(/#([0-9a-f]{6})\b/gi)) { const key = `rgb(${[0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`; if (!count.has(key)) count.set(key, 0) }
  const parts = (c: string) => (COLOR.exec(c) ?? []).slice(1).map(Number)
  const near = (a: string, b: string) => { const y = parts(b); return Math.hypot(...parts(a).map((v, i) => v - (y[i] ?? 0))) < 16 }
  const out: string[] = []
  for (const [c] of [...count].sort((a, b) => b[1] - a[1])) if (out.length < max && !out.some((o) => near(o, c))) out.push(c)
  return out
}
