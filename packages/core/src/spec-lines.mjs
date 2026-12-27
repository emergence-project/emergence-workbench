// 명세의 글을 줄로 읽고 열두 칸으로 나눈다 (spec-doc.mjs에서 나눔, 명세 146). 승인 · 견줌을 읽는 바탕이라 고위험 파일이다. 화면(appdocs/text.ts)도 같은 함수로 나누어, 보이는 칸과 승인하는 칸이 어긋나지 않는다.
// 설치 없이 도는 `pnpm agent:dev-status`도 써서 아무것도 import하지 않는다

/**
 * 명세의 열두 칸과 차례 (12/26 사용자 결정). 앞의 여섯이 사용자가 읽고 승인하는 「승인할 내용」이다.
 * 새 양식은 `## 1. 목표`로 시작하는 글이고(isReport) 칸은 `##` 제목으로만 나뉜다. 옛 명세는 「내가 읽을 것」의 네 칸과 굵은 글씨의 이름으로 적혀 있고, 그대로 읽는다
 */
export const REPORT_PARTS = ['목표', '배경', '변경', '정할 것', '위험', '확인할 것', '작업 계획', '완료 조건', '하지 않을 것', '건드릴 영역', '참고', '승인']
export const BRIEF_COUNT = 6
const PART_HEAD = new RegExp(`^(?:\\*\\*|#{2,6}[ \\t]+(?:\\d+\\.[ \\t]*)?)(?:내가 읽을 것|${REPORT_PARTS.join('|')})(?=[.*(#\\s]|$)`)
/** 정한 번호와 이름의 제목 (「## 3. 변경」, 뒤에 괄호 말이 있어도 된다)이면 그 번호, 아니면 0 */
export const partNumber = (l) => { const m = /^## (\d+)\.[ \t]+(.+?)(?:[ \t]*\([^)]*\))?[ \t]*$/.exec(l); return m && REPORT_PARTS[m[1] - 1] === m[2] ? Number(m[1]) : 0 }
/**
 * 새 양식인가: 「## 1. 목표」가 있고 그 앞에 옛 양식의 「내가 읽을 것」이 없다. 앞에 적은 「**참고** …」 같은 줄이나 뒤에 더한 다른 양식의 머리는 양식을 바꾸지 않는다.
 * 「## 1. 목표」가 없으면 맨 먼저 나오는 칸의 머리가 정한 번호와 이름의 제목일 때다. 주석은 화면에 보이지 않아 보지 않는다. lines = seenLines(본문)
 */
export function isReport(lines) {
  const heads = lines.join('\n').replace(/<!--[\s\S]*?-->/g, '').split('\n').filter((l) => PART_HEAD.test(l)), one = heads.findIndex((l) => partNumber(l) === 1)
  return one < 0 ? partNumber(heads[0] ?? '') > 0 : !heads.slice(0, one).some((l) => /^[*#\d.\s]+내가 읽을 것/.test(l))
}
/** 새 양식에서 그 칸의 [제목 줄, 끝)들. 이름을 두 번 적었으면 모두 준다: 화면이 둘 다 그 칸에 보인다. name은 여럿이어도 된다. lines = seenLines(본문) */
export function reportRanges(lines, name) {
  const heads = lines.flatMap((l, i) => { const m = /^##[ \t]+(?:\d+\.[ \t]*)?(.+?)\.?[ \t]*#*$/.exec(l); return m ? [{ i, name: m[1].replace(/[ \t]*\([^)]*\)$/, '').trim() }] : [] })
  return heads.flatMap((h, k) => ([name].flat().includes(h.name) ? [[h.i, heads[k + 1]?.i ?? lines.length]] : []))
}

const FENCE = /^\s*(`{3,}|~{3,})/
const closes = (l, f, fence) => f && f[1][0] === fence[0] && f[1].length >= fence.length && !l.slice(l.indexOf(f[1]) + f[1].length).trim()
/** 코드 울타리 안의 줄은 빈 줄로: 예시로 적은 「승인」 · 조건이 진짜로 읽히지 않게 */
export function unfenced(body) {
  let fence = null
  return body.split(/\r?\n/).map((l) => {
    const f = FENCE.exec(l)
    if (fence) { if (closes(l, f, fence)) fence = null; return '' }
    if (f) { fence = f[1]; return '' }
    return l
  })
}
/**
 * 줄마다의 종류. code · fence = 코드 상자의 글과 그 울타리 줄, comment = 줄머리에서 시작해 줄 끝에서 닫힌 HTML 주석, part = 닫은 줄에 글이 더 있는 여러 줄 주석의 앞 줄들, text = 나머지.
 * 닫지 않은 주석과 줄 가운데서 시작한 주석은 제목을 숨기지 않는다 (마크다운도 그 뒤의 제목을 제목으로 읽는다). 주석 안의 울타리와 울타리 안의 주석은 그냥 글이다
 */
export function lineKinds(body) {
  const raw = body.split(/\r?\n/), kinds = []
  let fence = null
  while (kinds.length < raw.length) {
    const i = kinds.length, l = raw[i], f = FENCE.exec(l)
    if (fence) { const end = closes(l, f, fence); if (end) fence = null; kinds.push(end ? 'fence' : 'code'); continue }
    if (f) { fence = f[1]; kinds.push('fence'); continue }
    const from = /^[ \t]*<!--/.exec(l)?.[0].length ?? -1
    const end = from < 0 ? -1 : raw.findIndex((x, k) => k >= i && x.includes('-->', k === i ? from : 0))
    if (end < 0) { kinds.push('text'); continue }
    const whole = !raw[end].slice(raw[end].indexOf('-->', end === i ? from : 0) + 3).trim()
    for (let k = i; k < end; k++) kinds.push(whole ? 'comment' : 'part')
    kinds.push(whole ? 'comment' : 'text')
  }
  return kinds
}
/** 칸 · 조건 · 승인을 찾는 줄들. 새 양식에서는 코드 상자와 주석의 줄을 비운다: 화면에 제목으로 보이지 않는 것을 칸의 제목으로 읽지 않게. 옛 양식은 전처럼 울타리만 비운다 */
export function seenLines(body) {
  const plain = unfenced(body)
  if (!isReport(plain)) return plain
  const kinds = lineKinds(body)
  // 앞 줄들을 비운 주석의 닫는 줄에는 여는 표시를 붙여, 주석을 빼는 쪽(noComments)이 남은 말을 글로 읽지 않게 한다
  return body.split(/\r?\n/).map((l, i) => (kinds[i] !== 'text' ? '' : kinds[i - 1] === 'part' ? `<!-- ${l}` : l))
}
/** 주석(닫지 않았으면 끝까지)을 뺀 글. 백틱 안의 `<!--`는 주석이 아니라 글이다 */
export const noComments = (s) => s.replace(/`[^`\n]*`|<!--[\s\S]*?(?:-->|$)/g, (x) => (x.startsWith('`') ? x : ''))
