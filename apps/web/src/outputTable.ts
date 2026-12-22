// 작업물 표(csv · tsv) 읽기: 카드 미리보기의 앞부분과 작업물 탭의 표 전체가 함께 쓴다

/** 탭에서 그리는 줄 · 칸의 끝. 넘는 것은 빼고 그 수를 알린다 */
export const TABLE_ROWS = 2000
export const TABLE_COLS = 60

export interface OutputTable { rows: string[][]; /** 머리 행을 포함한 모든 줄 수 */ total: number; /** 가장 넓은 줄의 칸 수 */ cols: number }

/** csv: 따옴표 안의 쉼표 · 줄바꿈 · ""를 읽는다. tsv: 탭과 줄바꿈만 나눈다. 빈 줄은 세지 않는다 */
export function parseTable(text: string, ext: string, maxRows = TABLE_ROWS, maxCols = TABLE_COLS): OutputTable {
  const tsv = ext === 'tsv', sep = tsv ? '\t' : ','
  const out: OutputTable = { rows: [], total: 0, cols: 0 }
  let row: string[] = [], cell = '', quoted = false
  const endRow = () => {
    row.push(cell.trim()); cell = ''
    if (row.length > 1 || row[0]) {
      out.total++
      out.cols = Math.max(out.cols, row.length)
      if (out.rows.length < maxRows) out.rows.push(row.slice(0, maxCols))
    }
    row = []
  }
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const ch = text[i]!
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (text[i + 1] === '"') { cell += '"'; i++ }
      else quoted = false
    } else if (ch === '"' && !tsv && !cell.trim()) { quoted = true; cell = '' }
    else if (ch === sep) { row.push(cell.trim()); cell = '' }
    else if (ch === '\n') endRow()
    else if (ch !== '\r') cell += ch
  }
  if (cell || row.length) endRow()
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
