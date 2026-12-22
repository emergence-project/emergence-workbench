/**
 * 노트의 블록 (명세 123): Theorem · Lemma · Proposition · Corollary · Definition 하나를 담는 인용문.
 *
 *   > [!theorem|yellow] 제목
 *   > 글
 *   > Uses: [[#^k7m2q]], [[다른 노트#^aa111]]
 *   > #tag-one #tag-two
 *   <!-- rw-claim: x3f9a -->
 *
 * 참조 줄 · 태그 줄은 블록 끝에만 오고 읽는 화면과 PDF에서 숨긴다. 이름표는 한 번 정하면 바뀌지 않는다.
 * 검증 상태는 노트에 적지 않는다. 읽기 화면 · 편집기 · PDF · 서버가 모두 이 파일로 블록을 읽는다.
 */
export const BLOCK_KINDS = ['theorem', 'lemma', 'proposition', 'corollary', 'definition'] as const
export type BlockKind = (typeof BLOCK_KINDS)[number]
export const BLOCK_COLORS = ['yellow', 'green', 'blue', 'pink'] as const
export type BlockColor = (typeof BLOCK_COLORS)[number]
/** 종류의 이름은 어느 화면 언어에서나 영어다 (명세 123 「용어」) */
export const blockKindName = (k: BlockKind) => k[0]!.toUpperCase() + k.slice(1)

export interface NoteBlock {
  kind: BlockKind
  title: string
  color?: BlockColor
  label?: string
  tags: string[]
  /** 이 블록이 쓰는 블록: [[ ]] 안의 글 (`#^이름표`, `노트#^이름표`) */
  refs: string[]
  /** 인용 표시와 참조 · 태그 줄을 뺀 글 */
  body: string
  /** 원문에서 인용문의 자리 (이름표 줄은 넣지 않음) */
  from: number
  to: number
}

const HEAD = /^\[!([A-Za-z]+)(?:\|([a-z]+))?\][+-]?[ \t]*(.*)$/
const QUOTE = /^ {0,3}>[ \t]?/
const LABEL_LINE = /^[ \t]*<!--\s*rw-claim:\s*([a-z0-9]{5})\s*-->[ \t]*$/
const TAG = String.raw`#[\p{L}\p{N}][\p{L}\p{N}_-]*`
const TAG_LINE = new RegExp(`^${TAG}(?:[ \\t]+${TAG})*$`, 'u')
const REF_LINE = /^Uses:\s*(\[\[[^[\]|]+\]\](?:\s*,\s*\[\[[^[\]|]+\]\])*)$/
const TAG_NAME = new RegExp(`^${TAG.slice(1)}$`, 'u')
export const isTagName = (s: string) => TAG_NAME.test(s)

const kindOf = (s: string) => BLOCK_KINDS.find((k) => k === s.toLowerCase())
/** 인용문 첫 줄(> 를 뗀 글)이 블록의 머리인가 */
export function blockHead(line: string): { kind: BlockKind; color?: BlockColor; title: string } | null {
  const m = HEAD.exec(line.trim())
  const kind = m && kindOf(m[1]!)
  if (!m || !kind) return null
  const color = BLOCK_COLORS.find((c) => c === m[2])
  return { kind, ...(color && { color }), title: m[3]!.trim() }
}

interface Line { text: string; from: number; to: number }
function linesOf(src: string): Line[] {
  const out: Line[] = []
  let at = 0
  for (const raw of src.split('\n')) {
    out.push({ text: raw.replace(/\r$/, ''), from: at, to: at + raw.replace(/\r$/, '').length })
    at += raw.length + 1
  }
  return out
}

interface Found { block: NoteBlock; first: number; last: number; body: string[]; labelLine?: number }

function find(src: string): Found[] {
  const lines = linesOf(src)
  const out: Found[] = []
  let fence: string | null = null
  let comment = false
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i]!.text
    if (comment) { if (t.includes('-->')) comment = false; continue }
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(t)?.[1]
    if (fence) { if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = null; continue }
    if (mark) { fence = mark; continue }
    if (!QUOTE.test(t)) { if (t.lastIndexOf('<!--') > t.lastIndexOf('-->')) comment = true; continue }
    const first = i
    while (i + 1 < lines.length && QUOTE.test(lines[i + 1]!.text)) i++
    const inner = lines.slice(first, i + 1).map((l) => l.text.replace(QUOTE, ''))
    const head = blockHead(inner[0]!)
    if (!head) continue
    const body = inner.slice(1)
    let tags: string[] = [], refs: string[] = []
    if (TAG_LINE.test(body.at(-1)?.trim() ?? '')) tags = body.pop()!.trim().split(/\s+/).map((x) => x.slice(1))
    const ref = REF_LINE.exec(body.at(-1)?.trim() ?? '')
    if (ref) { body.pop(); refs = [...ref[1]!.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1]!.trim()) }
    // 이름표는 바로 아래 줄. 사이에 빈 줄 하나까지는 받아 준다
    const labelLine = [i + 1, ...(lines[i + 1]?.text.trim() === '' ? [i + 2] : [])].find((n) => LABEL_LINE.test(lines[n]?.text ?? ''))
    const label = labelLine === undefined ? undefined : LABEL_LINE.exec(lines[labelLine]!.text)![1]
    out.push({ block: { ...head, label, tags: [...new Set(tags)], refs: [...new Set(refs)], body: body.join('\n').trim(), from: lines[first]!.from, to: lines[i]!.to }, first, last: i, body, labelLine })
  }
  return out
}

export const parseNoteBlocks = (src: string): NoteBlock[] => find(src).map((f) => f.block)

export interface BlockPatch { kind?: BlockKind; color?: BlockColor | null; tags?: string[]; refs?: string[]; label?: string }

/** 블록의 종류 · 하이라이트 · 태그 · 참조 · 이름표만 바꾼다. 나머지 글자는 그대로 둔다. block은 지금 글에서 읽은 것이어야 한다 */
export function setNoteBlock(src: string, block: NoteBlock, patch: BlockPatch): string {
  const f = find(src).find((x) => x.block.from === block.from && x.block.to === block.to)
  if (!f) return src
  const eol = src.includes('\r\n') ? '\r\n' : '\n'
  const { kind = f.block.kind, tags = f.block.tags, refs = f.block.refs } = patch
  const color = patch.color === undefined ? f.block.color : patch.color
  const [head, ...rest] = src.slice(f.block.from, f.block.to).split(/\r?\n/)
  // 머리는 [! ] 안만 바꿔 제목 글자를 지킨다
  const lines = [head!.replace(/\[![^\]]*\]/, `[!${kind}${color ? `|${color}` : ''}]`), ...rest.slice(0, f.body.length)]
  if (refs.length) lines.push(`> Uses: ${refs.map((r) => `[[${r}]]`).join(', ')}`)
  if (tags.length) lines.push(`> ${tags.map((x) => `#${x}`).join(' ')}`)
  if (patch.label && !f.block.label) lines.push(`<!-- rw-claim: ${patch.label} -->`)
  return src.slice(0, f.block.from) + lines.join(eol) + src.slice(f.block.to)
}

const CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'
/** 새 이름표: 소문자와 숫자 다섯 글자, used와 겹치지 않게 */
export function newBlockLabel(used: ReadonlySet<string>, random: () => number = Math.random): string {
  for (;;) {
    const label = Array.from({ length: 5 }, () => CHARS[Math.floor(random() * CHARS.length)]).join('')
    if (!used.has(label)) return label
  }
}

/** 화면이 본 블록(seen)이 지금 글에서도 n째에 그대로 있으면 그 블록. 그 사이 바뀌었으면 null */
function blockAt(src: string, n: number, seen: NoteBlock): NoteBlock | null {
  const b = parseNoteBlocks(src)[n]
  return b && b.kind === seen.kind && b.title === seen.title && b.body === seen.body ? b : null
}

/** 화면에서 고른 블록을 고친다. 그 사이 글이 바뀌어 다른 블록이 되었으면 고치지 않고 null */
export function editNoteBlock(src: string, n: number, seen: NoteBlock, patch: BlockPatch): string | null {
  const b = blockAt(src, n, seen)
  return b && setNoteBlock(src, b, patch)
}

/** n째 블록의 참조에 같은 글의 m째 블록을 넣거나 뺀다. 가리킬 이름표가 없으면 그때 붙인다 */
export function toggleBlockRef(src: string, n: number, seen: NoteBlock, m: number, random?: () => number): string | null {
  const blocks = parseNoteBlocks(src)
  const target = blocks[m]
  if (n === m || !target || !blockAt(src, n, seen)) return null
  const label = target.label ?? newBlockLabel(new Set(blocks.flatMap((b) => b.label ?? [])), random)
  const named = setNoteBlock(src, target, { label })
  const b = parseNoteBlocks(named)[n]!
  const ref = `#^${label}`
  return setNoteBlock(named, b, { refs: b.refs.includes(ref) ? b.refs.filter((r) => r !== ref) : [...b.refs, ref] })
}

/** 그리기 전에 참조 · 태그 줄과 이름표를 뺀다. 블록 뒤에는 빈 줄을 두어, 바로 아래 붙은 글이나 인용문이 블록에 섞이지 않게 한다 */
export function stripBlockMeta(src: string): string {
  const lines = src.split('\n')
  for (const f of find(src).reverse()) {
    if (f.labelLine !== undefined) lines[f.labelLine] = ''
    const next = lines[f.last + 1]
    lines.splice(f.first + 1 + f.body.length, f.last - f.first - f.body.length, ...(next?.trim() ? [''] : []))
  }
  return lines.join('\n')
}
