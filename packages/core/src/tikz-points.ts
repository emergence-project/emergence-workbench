// tikz 원본에서 끌 수 있는 자리 (명세 122): `\coordinate (이름) at (x,y);`로 이름과 숫자를 적은 것만.
// 서버(outputDrawing.ts)는 그린 그림에서 이 자리를 찾고, 화면(TikzCanvas.tsx)은 끌면 이 글의 숫자만 바꾼다

export interface TikzPoint {
  name: string
  x: number
  y: number
  /** 원본 글에서 `\coordinate`가 시작하는 곳 */
  at: number
  /** 원본 글에서 숫자 둘의 자리 [시작, 끝) */
  spanX: [number, number]
  spanY: [number, number]
}

const NUM = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)'
const POINT = new RegExp(`(\\\\coordinate\\s*(?:\\[[^\\]]*\\]\\s*)?\\(\\s*)([^(){}\\[\\],.:;\\\\]+?)(\\s*\\)\\s*at\\s*\\(\\s*)(${NUM})(\\s*,\\s*)(${NUM})\\s*\\)\\s*;`, 'g')

/** 주석을 같은 길이의 빈칸으로 (자리 번호가 바뀌지 않게) */
export const maskTexComments = (src: string): string => src.replace(/(?<!\\)%[^\r\n]*/g, (m) => ' '.repeat(m.length))

/** 같은 이름이 두 번 나오면 어느 것을 옮길지 알 수 없어 둘 다 뺀다 */
export function tikzPoints(src: string): TikzPoint[] {
  const found: TikzPoint[] = []
  for (const m of maskTexComments(src).matchAll(POINT)) {
    const [, head = '', name = '', mid = '', x = '', comma = '', y = ''] = m
    const sx = m.index + head.length + name.length + mid.length, sy = sx + x.length + comma.length
    found.push({ name, x: Number(x), y: Number(y), at: m.index, spanX: [sx, sx + x.length], spanY: [sy, sy + y.length] })
  }
  return found.filter((p) => found.filter((q) => q.name === p.name).length === 1)
}

const decimals = (s: string) => /\.(\d*)/.exec(s)?.[1]?.length ?? 0
/** 원본에 적힌 자릿수를 지키되 소수 둘째 자리까지는 적는다 */
const written = (v: number, was: string) => String(Number(v.toFixed(Math.min(4, Math.max(2, decimals(was))))) || 0)

/** 이름 붙인 자리를 (x, y)로 옮긴 원본. 숫자 둘 말고는 글자 하나도 바꾸지 않는다 */
export function moveTikzPoint(src: string, name: string, x: number, y: number): string {
  const p = tikzPoints(src).find((q) => q.name === name)
  if (!p || !Number.isFinite(x) || !Number.isFinite(y)) return src
  const put = ([a, b]: [number, number], v: number, was: number) => { const s = src.slice(a, b), next = written(v, s); return Number(next) === was ? s : next }
  return src.slice(0, p.spanX[0]) + put(p.spanX, x, p.x) + src.slice(p.spanX[1], p.spanY[0]) + put(p.spanY, y, p.y) + src.slice(p.spanY[1])
}
