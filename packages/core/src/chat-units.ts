// 따옴표 글 · 펼침 · 치환 · 히어독 본문의 끝 찾기 (chat-readings.ts의 읽기들이 쓴다. 그 파일이 길어 나눴다)

/**
 * ${ … } 안을 셸마다 다르게 읽는 곳. quote = 큰따옴표 안에서도 ' 가 따옴표다 (bash 3.2), brace = 홑 { 도 짝을 맞춘다 (zsh · ksh),
 * flat = 큰따옴표 안에서 다시 연 "…" 안의 ' 도 글자다 (zsh · dash), {} = 셋 다 아니다. 이 넷이 모든 셸을 다 그리지는 못한다: 넷이 서로 다르면 tailReadings 가 받는다.
 * 명세 128이 더한 것: hash = 치환 안의 # 도 글자다, tick = ` … ` 안의 따옴표도 짝을 맞춘다, ansi = $'…' 를 안다 (dash는 모른다: $ 는 글자고 '…' 만 따옴표다),
 * doc = 치환 안의 히어독 본문은 글자고, case 무늬 뒤의 ) 는 치환을 닫지 않는다 (bash 3.2 말고는 그렇게 읽는다)
 */
export interface Way { quote?: true; brace?: true; flat?: true; hash?: true; tick?: true; ansi?: true; doc?: true | undefined }
/** 짝을 찾으며 겹쳐 들어가는 깊이의 한도 (넘으면 짝이 없는 것으로 본다) */
const NEST_MAX = 100
/**
 * i 자리의 글자나 묶음 바로 뒤의 자리: 따옴표 글 · \\ · $( … ) · ${ … } · $[ … ] · ` … `. 서로 겹친 것도 따라간다("${x:-"a b"}" 의 안쪽 따옴표는 바깥을 닫지 않는다).
 * 짝이 없으면 글의 끝을 넘은 자리(cmd.length + 1). dq = 큰따옴표 안 (거기서 ' 는 글자다). way = 셸마다 다른 곳 (Way)
 */
export function skipUnit(cmd: string, i: number, way: Way, dq = false, nest = 0): number {
  const ch = cmd[i]!
  const next = cmd[i + 1]
  if (ch === '\\') return i + 2
  if (nest > NEST_MAX) return cmd.length + 1
  if (ch === "'" && !dq) { const end = cmd.indexOf("'", i + 1); return end < 0 ? cmd.length + 1 : end + 1 }
  if (ch === '$' && next === "'" && !dq && way.ansi) { let j = i + 2; while (j < cmd.length && cmd[j] !== "'") j += cmd[j] === '\\' ? 2 : 1; return j + 1 }
  if (ch === '`' && way.tick) return skipTo(cmd, i + 1, '`', way, false, nest)
  if (ch === '`') { let j = i + 1; while (j < cmd.length && cmd[j] !== '`') j += cmd[j] === '\\' ? 2 : 1; return j + 1 }
  if (ch === '"') return skipTo(cmd, i + 1, '"', way, way.flat || !dq, nest)
  // (셈 안의 << 는 히어독이 아니다)
  if (ch === '$' && next === '(') return skipTo(cmd, i + 2, ')', way.doc && cmd[i + 2] === '(' ? { ...way, doc: undefined } : way, false, nest)
  if (ch === '$' && next === '{') return skipTo(cmd, i + 2, '}', way, dq && !way.quote, nest)
  if (ch === '$' && next === '[') return skipTo(cmd, i + 2, ']', way, dq, nest)
  return i + 1
}
export interface Doc { name: string; tabs: boolean; to: number }
/** at 의 << 뒤의 구분자. 따옴표 · \\ 로 나눠 적은 것도 셸처럼 한 낱말로 잇는다. 없으면 null */
export function docName(cmd: string, at: number): Doc | null {
  const head = /^<<(-?)[ \t]*/.exec(cmd.slice(at, at + 80))!
  let to = at + head[0].length
  let name = ''
  while (to < cmd.length && !/[\s;&|<>()]/.test(cmd[to]!)) {
    const ch = cmd[to]!
    if (ch === '\\') { name += cmd[to + 1] ?? ''; to += 2; continue }
    if (ch !== "'" && ch !== '"') { name += ch; to++; continue }
    const end = cmd.indexOf(ch, to + 1)
    if (end < 0) return null
    name += cmd.slice(to + 1, end)
    to = end + 1
  }
  return name && !name.includes('\n') ? { name, tabs: !!head[1], to } : null
}
/** nl 의 줄바꿈부터 차례로 나오는 히어독 본문들과, 마지막 구분자 줄의 끝. 닫지 않은 것이 있으면 null */
export function docBodies(cmd: string, nl: number, docs: Doc[]): { bodies: string[]; to: number } | null {
  const bodies: string[] = []
  let at = nl
  for (const doc of docs) {
    let hit = -1
    let line = at
    for (; line >= 0; line = cmd.indexOf('\n', line + 1)) {
      let k = line + 1
      if (doc.tabs) while (cmd[k] === '\t') k++
      const end = k + doc.name.length
      if (cmd.startsWith(doc.name, k) && (end === cmd.length || cmd[end] === '\n')) { hit = end; break }
    }
    if (hit < 0) return null
    bodies.push(cmd.slice(at + 1, line + 1))
    at = hit
  }
  return { bodies, to: at }
}
/** 치환의 처음(from)부터 읽어 j 가 명령의 처음인지: case · esac 가 낱말이 아니라 예약어인 자리 */
const atHead = (cmd: string, from: number, j: number) => /(?:^|[\n;&|({`]|(?:^|[\s;&|(])(?:do|then|else|elif|if|while|until|in|time|!))[ \t]*$/.test(j - from > 40 ? `_${cmd.slice(j - 40, j)}` : cmd.slice(from, j))
/** 닫는 글자 바로 뒤의 자리. 괄호는 안쪽 괄호와 짝을 맞춘다 */
export function skipTo(cmd: string, from: number, close: string, way: Way, dq: boolean, nest: number): number {
  const open = close === ')' ? '(' : close === ']' ? '[' : close === '}' && way.brace ? '{' : ''
  let depth = 1
  let docs: Doc[] = []
  // 열린 case 마다 그 자리의 괄호 깊이: 거기의 짝 없는 ) 는 무늬의 끝이다
  const cases: number[] = []
  for (let j = from; j < cmd.length;) {
    if (way.doc && close === ')') {
      if (cmd[j] === '\n' && docs.length) { const all = docBodies(cmd, j, docs); docs = []; if (all) { j = all.to; continue } }
      if (cmd.startsWith('<<', j)) { const doc = cmd[j + 2] === '<' ? null : docName(cmd, j); if (doc) docs.push(doc); j = doc?.to ?? j + (cmd[j + 2] === '<' ? 3 : 2); continue }
      if (cmd[j] === ')' && cases.length && cases[cases.length - 1] === depth) { j++; continue }
      if (cmd.startsWith('case', j) && /\s/.test(cmd[j + 4] ?? '') && atHead(cmd, from, j)) { cases.push(depth); j += 4; continue }
      if (cases.length && cmd.startsWith('esac', j) && /^[\s;&|)<>]?$/.test(cmd[j + 4] ?? '') && atHead(cmd, from, j)) { cases.pop(); j += 4; continue }
    }
    if (cmd[j] === close && --depth === 0) return j + 1
    if (open && cmd[j] === open) depth++
    // 치환 안의 주석: 그 안의 ) 는 치환을 닫지 않는다. $(# … 도 주석이고, 무늬의 (#q…) 는 아니다
    if (close === ')' && !way.hash && cmd[j] === '#' && /(?:[\s;|&`]|[$<>=]\()$/.test(cmd.slice(Math.max(0, j - 2), j))) {
      const line = cmd.indexOf('\n', j)
      if (line < 0) return cmd.length + 1
      j = line
      continue
    }
    j = cmd[j] === close ? j + 1 : skipUnit(cmd, j, way, dq, nest + 1)
  }
  return cmd.length + 1
}
