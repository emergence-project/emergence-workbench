/**
 * bib 값의 TeX를 글자로. 중괄호는 명령이 어디서 끝나는지 알려 주므로({\o}mple) 명령을 바꾼 뒤에 지운다:
 * 먼저 지우면 \omple이 되어 이름이 통째로 사라진다 (12/27 피드백).
 */

/** 글자 위아래의 부호: TeX 명령 → 유니코드 결합 문자 */
const MARKS: Record<string, string> = {
  '`': '\u0300', "'": '\u0301', '^': '\u0302', '~': '\u0303', '=': '\u0304', u: '\u0306', '.': '\u0307', '"': '\u0308',
  r: '\u030a', H: '\u030b', v: '\u030c', d: '\u0323', c: '\u0327', k: '\u0328', b: '\u0331',
}
const LETTERS: Record<string, string> = {
  ss: 'ß', o: 'ø', O: 'Ø', l: 'ł', L: 'Ł', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', aa: 'å', AA: 'Å',
  i: 'ı', j: 'ȷ', dh: 'ð', DH: 'Ð', th: 'þ', TH: 'Þ', dj: 'đ', DJ: 'Đ',
}

const plain = (s: string): string => s
  .replace(/\\([`'"^~=.]|[uvrHdckb](?![a-zA-Z]))\s*(?:\{\s*)?(?:\\([ij])(?![a-zA-Z])|(\p{L}))/gu,
    (_all, mark: string, dotless: string | undefined, ch: string | undefined) => `${dotless ?? ch}${MARKS[mark]}`.normalize('NFC'))
  .replace(/\\(ss|ae|AE|oe|OE|aa|AA|dh|DH|th|TH|dj|DJ|[oOlLij])(?![a-zA-Z])\s*/g, (_all, c: string) => LETTERS[c]!)
  .replace(/\\([&%#_])/g, '$1')
  .replace(/\\[a-zA-Z]+\s*/g, '')
  .replace(/\\?[{}]/g, '')
  .replace(/(?<!\\)~|\\ /g, ' ')

/**
 * 꾸밈 명령(\'e · {\o} · \emph{…})은 글자로 바꾸고, 수식 $…$은 화면이 그리도록 괄호까지 그대로 둔다.
 * 두 번 불러도 값이 같다: parseBib가 이미 바꾼 값과 문헌노트 · Crossref의 값을 같은 곳에서 읽는다.
 */
export function detex(s: string): string {
  return s
    .replace(/\\ensuremath\s*\{([^{}$]*)\}/g, (_all, math: string) => `$${math}$`)
    .split(/((?<!\\)\$[^$]+(?<!\\)\$)/)
    .map((part, i) => (i % 2 ? part : plain(part)))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
}
