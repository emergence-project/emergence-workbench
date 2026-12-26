/** 글 속 주소(https://…)를 링크로 나눈다 (10/28 08:29 피드백: 답의 시안 주소를 눌러 가게) */
export type TextPart = { kind: 'text' | 'url'; text: string }

const URL_RE = /https?:\/\/[^\s<>"'`「」『』]+/g
// 주소 끝에 붙은 문장 부호는 주소가 아니다 (괄호는 짝이 없을 때만 뺀다)
const STOP = /[.,;:!?。、]/
const STOPS = /[.,;:!?。、]+$/
const count = (s: string, ch: string): number => s.split(ch).length - 1
/** A closing bracket at the end belongs to the address only while the address itself opened it: count both, do not just look for one opener */
const extraClose = (url: string): boolean =>
  (url.endsWith(')') && count(url, ')') > count(url, '(')) || (url.endsWith(']') && count(url, ']') > count(url, '['))
const HANGUL_TAIL = /(?<=[A-Za-z0-9_\-)\]])[가-힣]+$/

export function textLinks(text: string): TextPart[] {
  const out: TextPart[] = []
  let at = 0
  for (const m of text.matchAll(URL_RE)) {
    // 영문 · 숫자 · 닫는 괄호 뒤에 바로 붙은 한글(조사 「…를」 「…)입니다.」)은 주소가 아니다. 한글 경로(/wiki/한글)는 그대로 둔다
    let url = m[0].replace(STOPS, '').replace(HANGUL_TAIL, '')
    // Drop trailing punctuation and every closing bracket the address did not open: `(https://doi.org/10.1016/0012-365X(93)90340-Y)` ends at `Y`
    while (STOP.test(url.at(-1) ?? '') || extraClose(url)) url = url.slice(0, -1)
    if (!/^https?:\/\/[^/]+\.[^/]/.test(url) && !/^https?:\/\/localhost|^https?:\/\/127\./.test(url)) continue
    if (m.index! > at) out.push({ kind: 'text', text: text.slice(at, m.index) })
    out.push({ kind: 'url', text: url })
    at = m.index! + url.length
  }
  if (at < text.length) out.push({ kind: 'text', text: text.slice(at) })
  return out
}
