/**
 * 메모에 쓰는 가벼운 마크다운. 메모는 짧은 생각이라 목록·굵게·코드·수식만 다룬다.
 *   - 항목 / * 항목      글머리 목록 (앞 공백 2칸마다 한 단계 들여쓰기)
 *   1. 항목             번호 목록
 *   **굵게**, `코드`, $수식$ · \(수식\)
 *   $$수식$$ · \[수식\]   가운데 한 줄 수식 (여러 줄에 걸쳐도 된다. 에이전트 대화의 답, 10/28 19:02 피드백)
 *   ```언어 … ```       코드 블록 (에이전트 대화의 답에 오는 셸 명령 등, 11/19. 닫지 않았으면 끝까지: 답이 오는 중)
 *   | 머리 | 머리 |       표 (GFM: 머리 줄 다음에 |---|:--:| 줄. 에이전트 대화의 답, 11/18 피드백)
 *   # 제목 · ## 제목 …   제목 (# 여섯 개까지. 에이전트 대화의 답, 11/19 피드백)
 *   ``코드 ` 든 코드``  백틱이 든 코드는 더 긴 백틱(둘 이상)으로 감싼다 (codeSpan)
 *   > 인용              인용 (이어진 > 줄을 한 덩어리로, 안은 다시 이 규칙으로 읽는다. 에이전트 대화의 답, 12/2 피드백)
 *   [이름](주소)        링크: 주소가 #/…(앱 안 화면) · http(s)://… · 상대 경로(저장소 파일)일 때만 (12/2 피드백)
 * 그 밖의 줄은 문단이며, 문단 안 줄바꿈은 그대로 둔다.
 */

export type Inline =
  | { kind: 'text'; text: string }
  /** text는 원문 그대로다: 안의 링크 · 코드 · 수식은 그리는 쪽이 parseInline으로 다시 읽는다 (링크 이름과 같다, 12/27 피드백 01:02) */
  | { kind: 'bold'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'math'; tex: string; display?: boolean }
  /** [이름](주소): href는 #/… · http(s)://… · 상대 경로 (그 밖의 주소는 글 그대로 둔다) */
  | { kind: 'link'; text: string; href: string }

export type MemoBlock =
  | { kind: 'para'; lines: Inline[][] }
  | { kind: 'list'; ordered: boolean; items: ListItem[] }
  | { kind: 'math'; tex: string }
  | { kind: 'pre'; lang: string; text: string }
  | { kind: 'table'; align: TableAlign[]; head: Inline[][]; rows: Inline[][][] }
  | { kind: 'heading'; level: number; inline: Inline[] }
  | { kind: 'quote'; blocks: MemoBlock[] }

/** 목록 항목. 하위 항목은 바깥 목록과 종류가 달라도 같은 목록에 든다. num은 번호 항목이 보일 번호 (첫 항목의 번호부터 하나씩) */
export type ListItem = { depth: number; inline: Inline[]; ordered: boolean; num?: number }

export type TableAlign = 'left' | 'center' | 'right' | null

const BULLET = /^(\s*)[-*]\s+(.*)$/
const NUMBER = /^(\s*)\d+[.)]\s+(.*)$/
// 닫는 #은 떼어 낸다 (## 제목 ##)
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/
const QUOTE = /^ {0,3}> ?(.*)$/
/** 링크로 받는 주소: 앱 안 화면(#/…), 웹 주소, 상대 경로(콜론 없는 파일 경로) */
const LINK_HREF = /^(#\/\S*|https?:\/\/\S+|[^:\s]+)$/

/**
 * The address of a [name](address) link, as regex source. It may hold one level of matched brackets:
 * old DOIs (10.1016/S0021-9800(69)80083-X) and wiki titles (A_(b)) have them.
 * The one copy: parseInline (what the screen draws as a link) and descriptionCount (what the count leaves out) both build on it.
 */
export const LINK_ADDR = String.raw`(?:[^()\s]|\([^()\s]*\))+`
/** A whole [name](address) link, as regex source. No capture groups */
export const MD_LINK = String.raw`\[[^\]\n]+\]\(${LINK_ADDR}\)`
/**
 * What opens and closes $math$, as regex source: no space just inside either $, and no digit right after the closing one.
 * So the text between two prices or shell variables ($5 and $6, $x, $1) is not math.
 * The one copy: parseInline, bold and memoTableCells all build on it.
 */
const MATH_OPEN = String.raw`\$(?!\s)`
const MATH_CLOSE = String.raw`(?<!\s)\$(?!\d)`
const MATH = String.raw`${MATH_OPEN}[^$\n]+${MATH_CLOSE}`
/** Code or math inside bold: a * in it does not end the bold (`*.ts`, $T^*$). Math stops at **, so the $ of **$5** and **$6** do not pair up */
const BOLD_SPAN = /`[^`\n]+`/.source + String.raw`|${MATH_OPEN}(?:(?!\*\*)[^$\n])+${MATH_CLOSE}` + /|\\\((?:(?!\\\)|\*\*)[^\n])+\\\)/.source
// The two choices never match at the same place (the lookahead), so an unclosed ** cannot make the regex blow up
const BOLD = String.raw`\*\*(?:${BOLD_SPAN}|(?!${BOLD_SPAN})[^*\n])+\*\*`
const INLINE = new RegExp(
  /(\$\$[^$\n]+\$\$)|(\\\[.+?\\\])|(\\\(.+?\\\))/.source + `|(${MATH})|` + /(``[^\n]+?``|`[^`\n]+`)/.source + `|(${BOLD})|(${MD_LINK})`,
  'g',
)

export function parseInline(text: string): Inline[] {
  const out: Inline[] = []
  let last = 0
  const re = new RegExp(INLINE)
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ kind: 'text', text: text.slice(last, m.index) })
    const tok = m[0]
    // 백틱 셋 이상으로 연 코드는 같은 수의 백틱에서 닫는다 (안에 `` 가 들 수 있다, codeSpan). 닫지 않았으면 아래의 둘 규칙 그대로
    const long = m[5] ? /^(`{3,})(?!`)([^\n]+?)(?<!`)\1(?!`)/.exec(text.slice(m.index)) : null
    if (long) { out.push({ kind: 'code', text: long[2]!.trim() }); last = re.lastIndex = m.index + long[0].length; continue }
    if (m[1] || m[2]) out.push({ kind: 'math', tex: tok.slice(2, -2), display: true })
    else if (m[3]) out.push({ kind: 'math', tex: tok.slice(2, -2) })
    else if (m[4]) out.push({ kind: 'math', tex: tok.slice(1, -1) })
    else if (m[5]) out.push({ kind: 'code', text: tok.startsWith('``') ? tok.slice(2, -2).trim() : tok.slice(1, -1) })
    else if (m[6]) out.push({ kind: 'bold', text: tok.slice(2, -2) })
    else {
      const cut = tok.indexOf('](')
      const href = tok.slice(cut + 2, -1)
      if (LINK_HREF.test(href)) out.push({ kind: 'link', text: tok.slice(1, cut), href })
      // 링크로 받지 않는 주소(컴퓨터의 절대 경로 · 줄 번호가 붙은 경로 · javascript: …)는 주소를 떼고 글만 보인다 (12/14 피드백 14:50)
      else out.push({ kind: 'text', text: tok.slice(1, cut) })
    }
    last = m.index + tok.length
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) })
  return out
}

/**
 * 글(명령 등)을 원문 그대로 보이는 한 줄 코드로 감싼다: 안의 $ · 대화 번호 · 주소가 수식이나 링크로 읽히지 않는다 (12/27 피드백 01:44).
 * 안의 가장 긴 백틱 줄보다 하나 긴 백틱으로 감싸고, 줄바꿈은 빈칸으로 잇는다
 */
export function codeSpan(text: string): string {
  const line = text.replace(/\s*\n\s*/g, ' ').trim()
  if (!line) return ''
  const runs = line.match(/`+/g)
  if (!runs) return `\`${line}\``
  const fence = '`'.repeat(Math.max(...runs.map((r) => r.length)) + 1)
  return `${fence} ${line} ${fence}`
}

/** 표 한 줄을 칸으로 나눈다. 앞뒤 |는 떼고, \| · `코드` · $수식$ 안의 |는 칸을 나누지 않는다 ($5 | $6 같은 돈은 수식이 아니다) */
export function memoTableCells(line: string): string[] {
  const s = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '')
  const cells: string[] = []
  let cell = ''
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!
    if (c === '\\' && s[i + 1] === '|') { cell += '|'; i++; continue }
    if (c === '|') { cells.push(cell.trim()); cell = ''; continue }
    // 코드와 수식은 닫는 짝까지 한 덩어리로 (수식의 규칙은 칸 안을 그리는 parseInline과 같은 MATH)
    let end = -1
    if (c === '`') end = s.indexOf('`', i + 1)
    else if (c === '$') {
      const math = new RegExp(MATH, 'y')
      math.lastIndex = i
      if (math.test(s)) end = math.lastIndex - 1
    }
    if (end > i) { cell += s.slice(i, end + 1); i = end; continue }
    cell += c
  }
  cells.push(cell.trim())
  return cells
}

const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/

/** lines[i]가 표 머리이고 다음 줄이 구분 줄이면 표와 그 다음 줄 번호 */
function readTable(lines: string[], i: number): { table: Extract<MemoBlock, { kind: 'table' }>; next: number } | null {
  const headLine = lines[i]!
  const rule = lines[i + 1]
  if (!headLine.includes('|') || rule === undefined || !rule.includes('|') || !TABLE_RULE.test(rule)) return null
  const head = memoTableCells(headLine)
  const align = memoTableCells(rule).map((c): TableAlign => c.startsWith(':') ? (c.endsWith(':') ? 'center' : 'left') : c.endsWith(':') ? 'right' : null)
  if (align.length !== head.length) return null
  const rows: Inline[][][] = []
  let j = i + 2
  for (; j < lines.length && lines[j]!.trim() !== '' && lines[j]!.includes('|'); j++) {
    const cells = memoTableCells(lines[j]!)
    rows.push(head.map((_, k) => parseInline(cells[k] ?? '')))
  }
  return { table: { kind: 'table', align, head: head.map(parseInline), rows }, next: j }
}

export function parseMemo(text: string): MemoBlock[] {
  const blocks: MemoBlock[] = []
  // 가운데 수식 블록: $$ · \[ 로 연 줄부터 $$ · \] 로 닫는 줄까지 (한 줄 안에서 닫히면 문단 안 수식으로 둔다)
  let math: { close: string; lines: string[] } | null = null
  // 코드 블록: 연 울타리(``` · ~~~)와 같은 글자로 같은 길이 이상인 줄이 닫는다. 연 줄의 들여쓰기만큼 줄 앞을 덜어 낸다
  let pre: { fence: string; indent: number; lang: string; lines: string[] } | null = null
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  // 목록마다 깊이별 마지막 번호 (번호 항목이 아니면 undefined)
  const counters = new Map<MemoBlock, Array<number | undefined>>()
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!
    if (pre) {
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(raw)
      if (close && close[1]![0] === pre.fence[0] && close[1]!.length >= pre.fence.length) {
        blocks.push({ kind: 'pre', lang: pre.lang, text: pre.lines.join('\n') })
        pre = null
      } else pre.lines.push(raw.replace(new RegExp(`^ {0,${pre.indent}}`), ''))
      continue
    }
    const fence = math ? null : /^( *)(`{3,}|~{3,})\s*([\w+#.-]*)[^`]*$/.exec(raw)
    if (fence) { pre = { fence: fence[2]!, indent: fence[1]!.length, lang: fence[3]!.toLowerCase(), lines: [] }; continue }
    if (math) {
      const end = raw.indexOf(math.close)
      if (end < 0) { math.lines.push(raw); continue }
      math.lines.push(raw.slice(0, end))
      blocks.push({ kind: 'math', tex: math.lines.join('\n').trim() })
      math = null
      continue
    }
    const open = /^\s*(\$\$|\\\[)(.*)$/.exec(raw)
    if (open && !(open[1] === '$$' ? open[2]!.includes('$$') : open[2]!.includes('\\]'))) {
      math = { close: open[1] === '$$' ? '$$' : '\\]', lines: [open[2]!] }
      continue
    }
    const quote = QUOTE.exec(raw)
    if (quote) {
      // 이어진 > 줄을 모아 안을 다시 읽는다 (인용 안의 목록 · 표 · 코드도)
      const inner = [quote[1]!]
      for (let q = QUOTE.exec(lines[i + 1] ?? ''); i + 1 < lines.length && q; q = QUOTE.exec(lines[i + 1] ?? '')) { inner.push(q[1]!); i++ }
      blocks.push({ kind: 'quote', blocks: parseMemo(inner.join('\n')) })
      continue
    }
    const table = readTable(lines, i)
    if (table) { blocks.push(table.table); i = table.next - 1; continue }
    const whole = /^\s*(?:\$\$([^$]+)\$\$|\\\[((?:(?!\\\]).)+)\\\])\s*$/.exec(raw)
    if (whole) { blocks.push({ kind: 'math', tex: (whole[1] ?? whole[2]!).trim() }); continue }
    const h = HEADING.exec(raw)
    if (h) { blocks.push({ kind: 'heading', level: h[1]!.length, inline: parseInline(h[2]!) }); continue }
    const b = BULLET.exec(raw)
    const n = b ? null : NUMBER.exec(raw)
    const item = b ?? n
    const last = blocks[blocks.length - 1]
    if (item) {
      const ordered = !!n
      const depth = Math.floor(item[1]!.replace(/\t/g, '  ').length / 2)
      // 빈 줄을 건너 바로 앞 목록을 잇는다: 하위 항목은 늘, 맨 바깥 항목은 같은 종류일 때 (번호 목록이 하위 항목·빈 줄에 끊겨 1부터 다시 서지 않게, 11/19 피드백)
      let k = blocks.length - 1
      for (let b = blocks[k]; b?.kind === 'para' && b.lines.length === 0; b = blocks[k]) k--
      const prev = blocks[k]
      const list = prev?.kind === 'list' && (depth > 0 || prev.ordered === ordered) ? prev : null
      if (list) blocks.splice(k + 1)
      const counts = list ? counters.get(list)! : []
      counts.length = Math.min(counts.length, depth + 1)
      const num = ordered ? (counts[depth] !== undefined ? counts[depth]! + 1 : Number(/\d+/.exec(raw)![0])) : undefined
      counts[depth] = num
      const entry: ListItem = { depth, inline: parseInline(item[2]!), ordered, ...(num !== undefined && { num }) }
      if (list) list.items.push(entry)
      else { const b: MemoBlock = { kind: 'list', ordered, items: [entry] }; counters.set(b, counts); blocks.push(b) }
    } else if (last?.kind === 'list' && /^\s+\S/.test(raw)) {
      // 항목 바로 밑의 들여쓴 줄은 그 항목에 잇는다
      last.items[last.items.length - 1]!.inline.push({ kind: 'text', text: ' ' }, ...parseInline(raw.trim()))
    } else if (raw.trim() === '') {
      blocks.push({ kind: 'para', lines: [] }) // 빈 줄은 문단을 끊는다 (아래에서 정리)
    } else if (last?.kind === 'para' && last.lines.length > 0) {
      last.lines.push(parseInline(raw))
    } else {
      blocks.push({ kind: 'para', lines: [parseInline(raw)] })
    }
  }
  if (pre) blocks.push({ kind: 'pre', lang: pre.lang, text: pre.lines.join('\n') })
  // 닫지 않은 수식 블록은 원문 그대로 문단으로
  if (math) blocks.push({ kind: 'para', lines: [[{ kind: 'text', text: (math.close === '$$' ? '$$' : '\\[') + math.lines.join('\n') }]] })
  return blocks.filter((b) => b.kind !== 'para' || b.lines.length > 0)
}
