// svg 작업물의 글을 끈 만큼 · 고친 글만큼만 바꾼다 (명세 122). 가둔 틀(서버 svgFrame.ts)은 몇째 요소인지와 얼마나 옮겼는지만 알리고, 원본은 여기서 고친다

export interface SvgTag { /** `<`의 자리 */ start: number; /** `>` 다음 */ end: number; name: string; empty: boolean }

/** 시작 태그를 적힌 차례로. 주석 · CDATA · 선언 속의 `<`는 세지 않는다 */
export function svgTags(src: string): SvgTag[] {
  const out: SvgTag[] = []
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^[>]|\[[\s\S]*?\])*>|<([A-Za-z_][^\s/>]*)(?:[^>"']|"[^"]*"|'[^']*')*>/gi
  for (const m of src.matchAll(token)) if (m[1]) out.push({ start: m.index, end: m.index + m[0].length, name: m[1], empty: m[0].endsWith('/>') })
  return out
}

const short = (v: number) => String(Number(v.toFixed(2)) || 0)
const LEAD = /^\s*translate\(\s*([-+\d.eE]+)(?:[\s,]+([-+\d.eE]+))?\s*\)\s*/

/** i번째 요소들을 (dx, dy)만큼 옮긴다: 그 태그의 transform만 바뀐다. 전에 옮긴 것이 있으면 더해 한 번만 적는다 */
export function moveSvg(src: string, items: readonly number[], dx: number, dy: number): string {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (!dx && !dy)) return src
  const tags = svgTags(src)
  let out = src
  // 뒤에서부터 고쳐야 앞의 자리 번호가 그대로다
  for (const i of [...new Set(items)].sort((a, b) => b - a)) {
    const g = tags[i]
    if (!g) return src
    const tag = src.slice(g.start, g.end), had = /(\stransform\s*=\s*)(["'])([\s\S]*?)\2/.exec(tag)
    const was = had?.[3] ?? '', lead = LEAD.exec(was)
    const move = `translate(${short(dx + Number(lead?.[1] ?? 0))} ${short(dy + Number(lead?.[2] ?? 0))})`, rest = was.slice(lead?.[0].length ?? 0)
    const value = rest ? `${move} ${rest}` : move
    const next = had ? tag.slice(0, had.index) + had[1] + had[2] + value + had[2] + tag.slice(had.index + had[0].length) : `${tag.slice(0, g.name.length + 1)} transform="${value}"${tag.slice(g.name.length + 1)}`
    out = out.slice(0, g.start) + next + out.slice(g.end)
  }
  return out
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** i번째 요소의 글을 바꾼다. 안에 다른 요소가 있으면(글만 든 요소가 아니면) 그대로 둔다 */
export function setSvgText(src: string, i: number, value: string): string {
  const g = svgTags(src)[i]
  if (!g || g.empty) return src
  const close = src.indexOf('<', g.end)
  if (close < 0 || !src.startsWith(`</${g.name}`, close)) return src
  return src.slice(0, g.end) + escape(value) + src.slice(close)
}
