import { withoutCode } from './claim-link.js'

export interface Heading { level: number; title: string; start: number }
/** 글의 제목들 (## 제목). 머리말과 코드 안의 # 줄은 제목이 아니다 */
export function headings(text: string): Heading[] {
  const out: Heading[] = []
  let at = 0
  for (const line of withoutCode(text).split('\n')) {
    // 가린 줄로 제목인지 보고(코드 안의 #은 빈칸이다), 이름은 원래 글에서 읽는다
    const m = /^#{1,6}[ \t]/.test(line) ? /^(#{1,6})[ \t]+(\S.*?)(?:[ \t]+#+)?[ \t]*\r?$/.exec(text.slice(at, at + line.length)) : null
    if (m) out.push({ level: m[1]!.length, title: m[2]!.replace(/\s*\\label\{[^}]*\}/g, ''), start: at })
    at += line.length + 1
  }
  return out
}

/** 고를 절들: 같은 제목은 상위 절 경로로 가른다 (「결과 › 오차」) */
export function noteSections(text: string): { at: number; path: string }[] {
  const stack: Heading[] = []
  return headings(text).map((h, at) => {
    while (stack.length && stack.at(-1)!.level >= h.level) stack.pop()
    stack.push(h)
    return { at, path: stack.map((x) => x.title).join(' › ') }
  })
}

/** 제목마다 그 제목부터 다음 같은 단계(또는 상위) 제목 앞까지의 글. 경로가 같은 제목이 또 있으면 뒤에 번호를 붙인다. 증명 검토(명세 110)가 3절의 어느 글을 봤는지 이 이름으로 적는다 */
export function namedParts(text: string): { name: string; title: string; text: string; start: number }[] {
  const heads = headings(text), seen = new Map<string, number>()
  return noteSections(text).map(({ at, path }) => {
    const h = heads[at]!, n = (seen.get(path) ?? 0) + 1
    seen.set(path, n)
    return { name: n > 1 ? `${path} (${n})` : path, title: h.title, start: h.start, text: text.slice(h.start, heads.slice(at + 1).find((x) => x.level <= h.level)?.start ?? text.length).trim() }
  })
}
