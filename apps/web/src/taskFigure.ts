/**
 * 상단 위젯의 연구 그림 (명세 180): 새로 저장하는 칸 없이, 보고서에 이미 있는 표에서 고른다.
 * 수가 든 표만 그림으로 올린다. 수 열이 하나이고 단위가 같으면 막대로, 나머지는 표 그대로. 없는 값을 채우거나 셈하지 않는다
 */
export interface TaskTable {
  /** 표 바로 위의 제목 */
  title?: string
  /** 표의 마크다운 원문 */
  source: string
  head: string[]; rows: string[][]
}
export interface TaskBars { name: string; unit: string; rows: { label: string; text: string; value: number; /** 이름에 적힌 시도 (「#3」 · 「A3」) */ attempt?: string }[] }

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))
const RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/
const NUMBER = /^([-−+]?)(\d[\d,]*(?:\.\d+)?|\.\d+)(?:e([-−+]?\d+))?\s*([^\d\s]{0,8})$/i
const plain = (s: string) => s.replace(/\*\*|__|`/g, '').trim()
function number(cell: string): { value: number; unit: string } | null {
  const m = NUMBER.exec(plain(cell))
  if (!m) return null
  const value = Number(`${m[1] && m[1] !== '+' ? '-' : ''}${m[2]!.replace(/,/g, '')}${m[3] ? `e${m[3].replace('−', '-')}` : ''}`)
  return Number.isFinite(value) ? { value, unit: m[4] ?? '' } : null
}

/** 글 속의 표 가운데 수가 든 것. 코드 블록 안은 보지 않는다 */
export function tablesIn(text: string): TaskTable[] {
  const lines = text.split('\n'), out: TaskTable[] = []
  let fence = '', title: string | undefined
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!, mark = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (mark) { if (!fence) fence = mark; else if (mark[0] === fence[0] && mark.length >= fence.length) fence = ''; continue }
    if (fence) continue
    const head = /^#{1,6}\s+(.+?)\s*#*$/.exec(line)
    if (head) { title = plain(head[1]!); continue }
    if (!line.includes('|') || !RULE.test(lines[i + 1] ?? '') || !lines[i + 1]!.includes('-')) continue
    const top = cells(line)
    if (cells(lines[i + 1]!).length !== top.length || top.length < 2) continue
    let end = i + 2
    while (end < lines.length && lines[end]!.includes('|') && lines[end]!.trim()) end++
    const rows = lines.slice(i + 2, end).map(cells).map((r) => top.map((_, n) => r[n] ?? ''))
    if (rows.some((r) => r.slice(1).some((c) => number(c)))) out.push({ ...(title && { title }), source: lines.slice(i, end).join('\n'), head: top, rows })
    i = end - 1
  }
  return out
}

/** 막대로 그릴 수 있는 표: 두 줄부터 열두 줄, 수 열은 하나, 음수 없음, 단위가 모두 같음. 수식과 링크가 든 이름은 표로 둔다 */
export function barsOf(t: TaskTable): TaskBars | null {
  if (t.rows.length < 2 || t.rows.length > 12 || t.head.length !== 2) return null
  const got = t.rows.map((r) => number(r[1]!)), first = got[0]
  if (!first || got.some((n) => !n || n.value < 0 || n.unit !== first.unit) || got.every((n) => n!.value === 0)) return null
  if (t.rows.some((r) => !r[0] || /[$[\]]/.test(r[0]))) return null
  return { name: plain(t.head[1]!), unit: first.unit, rows: t.rows.map((r, i) => { const label = plain(r[0]!), id = /^(?:#|A)([1-9]\d*[b-z]?)(?![\p{L}\p{N}])/u.exec(label)?.[1]; return { label, text: plain(r[1]!), value: got[i]!.value, ...(id && { attempt: `A${id}` }) } }) }
}

/** 글의 첫 문단: 제목 · 표 · 목록 표시 · 그림은 건너뛴다. 카드와 위젯의 한 줄 요약에 쓴다 */
export function firstParagraph(text: string): string {
  let fence = false
  const got: string[] = []
  for (const line of text.replace(/<!--[^]*?-->/g, '').split('\n')) {
    if (/^\s{0,3}(```|~~~)/.test(line)) { fence = !fence; if (got.length) break; continue }
    if (fence) continue
    if (!line.trim()) { if (got.length) break; continue }
    if (/^#{1,6}\s/.test(line) || /^\s*(\||!\[|[-*_]{3,}\s*$)/.test(line)) { if (got.length) break; continue }
    if (/^\s*([-*+]|\d+[.)])\s/.test(line) && got.length) break
    got.push(line.trim().replace(/^([-*+]|\d+[.)]|>)\s+/, ''))
  }
  return got.join(' ')
}
/** 마크다운 표시를 뺀 첫 문단 (목록의 한 줄) */
export const plainLine = (text: string) => plain(firstParagraph(text).replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')).replace(/^(?:목표|Goal)\s*[:：]\s*/i, '')
