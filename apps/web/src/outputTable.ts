// 작업물 표(csv · tsv) 읽기: 카드 미리보기의 앞부분과 작업물 탭의 표 전체가 함께 쓴다

/** 탭에서 그리는 줄 · 칸의 끝. 넘는 것은 빼고 그 수를 알린다 */
export const TABLE_ROWS = 2000
export const TABLE_COLS = 60

export interface OutputTable { rows: string[][]; /** 머리 행을 포함한 모든 줄 수 */ total: number; /** 가장 넓은 줄의 칸 수 */ cols: number }

interface Cell { text: string; /** 원문에서 이 칸의 자리 (따옴표 포함, 구분자와 줄바꿈 빼고) */ from: number; to: number }

/** csv: 따옴표 안의 쉼표 · 줄바꿈 · ""를 읽는다. tsv: 탭과 줄바꿈만 나눈다. 빈 줄은 세지 않는다. 줄마다 부르고, false를 돌려주면 멈춘다 */
function scan(text: string, ext: string, each: (row: Cell[]) => boolean | void): void {
  const tsv = ext === 'tsv', sep = tsv ? '\t' : ','
  let row: Cell[] = [], cell = '', quoted = false, from = text.charCodeAt(0) === 0xfeff ? 1 : 0
  const endCell = (to: number) => { row.push({ text: cell.trim(), from, to }); cell = '' }
  const endRow = () => { const r = row; row = []; return r.length > 1 || r[0]?.text ? each(r) : undefined }
  for (let i = from; i < text.length; i++) {
    const ch = text[i]!
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (text[i + 1] === '"') { cell += '"'; i++ }
      else quoted = false
    } else if (ch === '"' && !tsv && !cell.trim()) { quoted = true; cell = '' }
    else if (ch === sep) { endCell(i); from = i + 1 }
    else if (ch === '\n') { endCell(text[i - 1] === '\r' && i > from ? i - 1 : i); from = i + 1; if (endRow() === false) return }
    else if (ch !== '\r') cell += ch
  }
  if (cell || row.length) { endCell(text.length); endRow() }
}

export function parseTable(text: string, ext: string, maxRows = TABLE_ROWS, maxCols = TABLE_COLS): OutputTable {
  const out: OutputTable = { rows: [], total: 0, cols: 0 }
  scan(text, ext, (row) => {
    out.total++
    out.cols = Math.max(out.cols, row.length)
    if (out.rows.length < maxRows) out.rows.push(row.slice(0, maxCols).map((c) => c.text))
  })
  return out
}

/** 칸 하나만 고친 원문 (r · c는 parseTable의 자리). 다른 칸은 따옴표 · 빈칸까지 그대로이고, 값이 같으면 원문 그대로다 */
export function setCell(text: string, ext: string, r: number, c: number, value: string): string {
  const tsv = ext === 'tsv', sep = tsv ? '\t' : ','
  let n = -1, out = text
  scan(text, ext, (row) => {
    if (++n < r) return true
    const cell = row[c]
    const v = tsv ? value.replace(/[\t\r\n]+/g, ' ') : value
    if ((cell?.text ?? '') === v.trim()) return false
    const raw = cell ? text.slice(cell.from, cell.to) : ''
    const [, lead = '', trail = ''] = raw.trim() ? /^(\s*)[^]*?(\s*)$/.exec(raw) ?? [] : []
    const quote = !tsv && (raw.trim().startsWith('"') || /[",\r\n]/.test(v))
    const put = lead + (quote ? `"${v.replace(/"/g, '""')}"` : v) + trail
    const end = row[row.length - 1]!.to
    out = cell ? text.slice(0, cell.from) + put + text.slice(cell.to) : text.slice(0, end) + sep.repeat(c - row.length + 1) + put + text.slice(end)
    return false
  })
  return out
}

const NUMBER = /^[-+\u2212]?(\d[\d,]*\.?\d*|\.\d+)(e[-+]?\d+)?%?$/i
/** 오른쪽에 맞출 칸: 머리 행 아래의 빈칸 아닌 값이 모두 수 */
export function numberCols(rows: readonly string[][], cols: number): boolean[] {
  return Array.from({ length: cols }, (_, c) => {
    const values = rows.slice(1).map((r) => r[c] ?? '').filter(Boolean)
    return values.length > 0 && values.every((v) => NUMBER.test(v))
  })
}

/** 표를 보는 법: 정렬한 열과 찾는 글. 파일은 그대로다 */
export interface RowView { sort?: { c: number; desc: boolean }; q?: string }
const numberOf = (v: string) => Number(v.replace(/[,%]/g, '').replace('\u2212', '-'))
/** 보일 줄의 차례 (parseTable의 줄 번호). 머리 행(0)은 늘 맨 앞이고, 빈칸은 정렬 방향과 상관없이 맨 뒤다 */
export function arrangeRows(rows: readonly string[][], { sort, q }: RowView): number[] {
  const want = q?.trim().toLowerCase(), at: number[] = []
  for (let r = 1; r < rows.length; r++) if (!want || rows[r]!.some((x) => x.toLowerCase().includes(want))) at.push(r)
  if (sort) {
    const { c, desc } = sort, of = (r: number) => rows[r]![c] ?? ''
    const num = rows.every((x, r) => r === 0 || !x[c] || NUMBER.test(x[c])), words = new Intl.Collator(undefined, { numeric: true })
    at.sort((a, b) => {
      const x = of(a), y = of(b)
      if (!x || !y) return x ? -1 : y ? 1 : 0
      return (num ? numberOf(x) - numberOf(y) : words.compare(x, y)) * (desc ? -1 : 1)
    })
  }
  return rows.length ? [0, ...at] : []
}
