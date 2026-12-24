/**
 * 어느 셸이나 똑같이 읽는 것이 확실한 글의 끝 (명세 128). 셸 문법을 다 읽지 않는다: 아래에 적은 단순한 꼴만 확실하다고 보고, 모르는 꼴이 나오면 그 자리에서 멈춘다.
 * 그 뒤는 따옴표를 믿지 않고 빈칸마다 명령으로도 본다 (chat-readings.ts 의 gaps). 그래서 여기에 꼴을 더할 때는 zsh · bash 3.2 · dash · ksh 가 모두 같게 읽는지 먼저 확인한다
 */
/** 따옴표 · 펼침 · 주석이 없는 글자들 */
const PLAIN = /[^"'$`\\#<\n(]+/y
/** 안에 다른 묶음이 없는 펼침: $x · ${x} · ${x[1]} · ${=x} · ${(f)x} · ${x%.md} · $((a + 1)) */
const EXPAND = /\$(?:\w+|[@*?!$-]|\{(?:#|[=~^]|\([fs@]\))?\w+(?:\[[\w@*-]+\])?\}|\{@:\d+\}|\{\w+(?::?[-=+?]|%%?|##?|:)[\w./*: -]*\}|\(\([\w \t+*/%-]*\)\))/y
/** $'…' : 감춘 따옴표가 없으면 $ 를 글자로 읽는 dash 도 끝이 같다 */
const ANSI = /\$'(?:[^'\\]|\\[^'])*'/y
const BACKTICK = /`[\w ./:=@%+,-]*`/y
/** 커밋 · PR 글을 넘기는 꼴: $(cat <<'EOF' … EOF ) */
const TEXT_DOC = /\$\(cat <<-?(['"]?)(\w+)\1\n/y
const DOC = /<<(-?)[ \t]*(?:'(\w+)'|"(\w+)"|(\w+))(?=[ \t\n;&|<>)])/y
const DEPTH = 12

const at = (re: RegExp, cmd: string, i: number): RegExpExecArray | null => { re.lastIndex = i; return re.exec(cmd) }
/** i 의 묶음이 끝나는 자리. 확실하지 않으면 0 */
function unit(cmd: string, i: number, dq: boolean, depth: number): number {
  const ch = cmd[i]
  if (depth > DEPTH) return 0
  if (ch === '\\') return i + 1 < cmd.length ? i + 2 : 0
  if (ch === "'") return cmd.indexOf("'", i + 1) + 1
  if (ch === '`') return at(BACKTICK, cmd, i) ? BACKTICK.lastIndex : 0
  if (ch === '"') {
    for (let j = i + 1; j < cmd.length;) {
      if (cmd[j] === '"') return j + 1
      if (!/[\\$`]/.test(cmd[j]!)) { j++; continue }
      const end = unit(cmd, j, true, depth + 1)
      if (!end) return 0
      j = end
    }
    return 0
  }
  if (at(EXPAND, cmd, i)) return EXPAND.lastIndex
  if (!dq && at(ANSI, cmd, i)) return ANSI.lastIndex
  const doc = at(TEXT_DOC, cmd, i)
  if (doc) {
    const nl = TEXT_DOC.lastIndex - 1
    const end = cmd.indexOf(`\n${doc[2]}\n`, nl)
    const close = end < 0 ? null : /^\s*\)/.exec(cmd.slice(end + doc[2]!.length + 2, end + doc[2]!.length + 60))
    return close ? end + doc[2]!.length + 2 + close[0].length : 0
  }
  if (cmd.startsWith('$((', i)) return sum(cmd, i + 3, depth + 1)
  if (cmd[i + 1] === '(') return inner(cmd, i + 2, depth + 1)
  // 낱말 끝의 $ 하나는 글자다
  if (dq && cmd[i + 1] === '"') return i + 1
  return !/["'{[(\w]/.test(cmd[i + 1] ?? ' ') ? i + 1 : 0
}
/** 셈 안: 수 · 이름 · 연산자와 단순한 치환만 */
function sum(cmd: string, from: number, depth: number): number {
  for (let j = from; j < cmd.length;) {
    if (cmd.startsWith('))', j)) return j + 2
    if (/[\w \t+*/%-]/.test(cmd[j]!)) { j++; continue }
    const end = cmd[j] === '$' ? unit(cmd, j, true, depth) : 0
    if (!end) return 0
    j = end
  }
  return 0
}
/** 치환 안: 괄호 · 주석 · 히어독 · 분기문이 없어 처음 나오는 ) 가 닫는 것이 확실한 글 */
function inner(cmd: string, from: number, depth: number): number {
  for (let j = from; j < cmd.length;) {
    const ch = cmd[j]!
    if (ch === ')') return /\b(?:case|esac)\b/.test(cmd.slice(from, j)) ? 0 : j + 1
    if (/[(#`\\]/.test(ch) || cmd.startsWith('<<', j)) return 0
    if (!/["'$]/.test(ch)) { j++; continue }
    const end = unit(cmd, j, false, depth)
    // (따옴표 글 안의 괄호 · # 는 네 셸 모두 글자다)
    if (!end) return 0
    j = end
  }
  return 0
}
export function sureEnd(cmd: string): number {
  // 이 줄이 여는 히어독의 구분자와 그 자리
  let doc: { name: string; tabs: boolean; at: number } | null = null
  let line = 0
  // 바로 앞이 묶음이나 \\ 로 감춘 글자인 자리: 그 뒤의 # 는 앞 글자가 빈칸이어도 주석이 아닐 수 있다
  let unitEnd = -1
  for (let i = 0; i < cmd.length;) {
    const ch = cmd[i]!
    if (at(PLAIN, cmd, i)) { i = PLAIN.lastIndex; continue }
    if (ch === '\n') {
      if (doc) {
        const end = new RegExp(`\\n${doc.tabs ? '\\t*' : ''}${doc.name}(?=\\n|$)`, 'g')
        end.lastIndex = i
        if (!end.test(cmd)) return doc.at
        i = end.lastIndex
        doc = null
      } else i++
      line = i
      continue
    }
    if (ch === '(') { i++; continue }
    if (ch === '#') {
      // 낱말 안의 글자거나, 줄 끝까지 주석이다. 특수한 빈칸(\r · \f)이나 괄호(무늬 꼬리표) 뒤, 감춘 빈칸 뒤는 셸마다 다를 수 있다
      if (i && !/[\s;|&()]/.test(cmd[i - 1]!)) { i++; continue }
      const certain = i !== unitEnd && (i === 0 || /[ \t\n;|&]/.test(cmd[i - 1]!))
      const nl = cmd.indexOf('\n', i)
      const end = nl < 0 ? cmd.length : nl
      if (doc) return doc.at
      // (\\ 로 끝나는 주석을 앱의 바탕 읽기는 다음 줄과 잇는다)
      if (cmd[end - 1] === '\\') return i
      if (!certain && /["'`\\$<()]/.test(cmd.slice(i, end))) return i
      i = end
      continue
    }
    if (ch === '<') {
      if (cmd[i + 1] !== '<') { i++; continue }
      if (cmd[i + 2] === '<') { i += 3; continue }
      const m = at(DOC, cmd, i)
      if (!m || doc || cmd.slice(line, i).includes('((')) return doc ? doc.at : i
      doc = { name: m[2] ?? m[3] ?? m[4]!, tabs: !!m[1], at: i }
      i = DOC.lastIndex
      continue
    }
    const end = unit(cmd, i, false, 0)
    if (!end) return doc ? doc.at : i
    // (따옴표 글이 줄을 넘으면 히어독 본문이 시작하는 곳을 모른다)
    if (doc && cmd.slice(i, end).includes('\n')) return doc.at
    i = unitEnd = end
  }
  return doc ? doc.at : cmd.length
}
