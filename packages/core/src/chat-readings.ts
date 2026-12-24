/**
 * 한 줄을 여러 가지로 읽기 (명세 126 · 127 = .agents/specs/archive/126-shell-reading.md · .agents/specs/archive/127-shell-reading-rest.md): 셸마다 다르게 읽는 기호가 있고, 돌려보내기의 받는 이름을 chat-shell.ts 의 redirects 가 끝까지 읽지 못하는 꼴이 있다.
 * 받는 쪽(chat-bypass.ts · chat-auto.ts)은 원래 글과 여기서 고쳐 쓴 글을 모두 판정해 무거운 쪽을 쓴다: 읽기를 더할 뿐이라 이것으로 가벼워지는 줄은 없다
 */
import { sureEnd } from './chat-sure.js'
import { bare, heredocVariants, prepare, redirects, segments, substitutions, words } from './chat-shell.js'

/**
 * bash로 읽은 글 (명세 126): bash는 >! · >>! · >&! · &>! 뒤에 빈칸이 오면 「!」라는 파일에 쓰고 그 뒤를 명령으로 읽는다. zsh는 그 뒤 낱말을 파일로 읽는다.
 * 안쪽 셸이 어느 쪽인지 글로 다 알 수 없으니 받는 쪽은 원래 글과 이 글을 둘 다 판정해 무거운 쪽을 쓴다. 다르게 읽히는 곳이 없으면 null.
 * 「!」 파일은 /dev/null 로 바꿔 적는다: 그 파일 때문에 zsh에서 흔한 `>! /tmp/a` 까지 밖에 쓰는 것으로 보지 않게
 */
function bashReading(cmd0: string, sign = />&?!(?=[ \t])/g, to = '/dev/null'): string | null {
  if (!cmd0.includes('!')) return null
  const cmd = prepare(cmd0)
  let out = ''
  let at = 0
  for (const m of bare(cmd).matchAll(sign)) { out += `${cmd.slice(at, m.index)}>${to}`; at = m.index + m[0].length }
  return at ? out + cmd.slice(at) : null
}
/** zsh의 숫자 무늬 <-> · <1-9> 바로 뒤에 이음표가 오는 글: 무늬를 글자로 바꾼 것 (없으면 null). bash는 이 꺾쇠를 돌려보내기로 읽으니 원래 글과 둘 다 본다 */
function globReading(cmd0: string): string | null {
  if (!cmd0.includes('<')) return null
  const cmd = prepare(cmd0)
  let hit = false
  let out = ''
  let at = 0
  for (const m of bare(cmd).matchAll(/<\d*-\d*>(?=[|&])/g)) { hit = true; out += cmd.slice(at, m.index) + 'N'.repeat(m[0].length); at = m.index + m[0].length }
  return hit ? out + cmd.slice(at) : null
}
/** zsh의 &! (뒤에서 돌리고 손 떼기, &| 와 같다)를 & 로 바꾼 글 (명세 127): 그대로 나누면 ! 가 붙여 쓴 뒤 명령의 이름이 된다. 없으면 null */
function disownReading(cmd0: string): string | null {
  if (!cmd0.includes('&!')) return null
  const cmd = prepare(cmd0)
  let out = ''
  let at = 0
  for (const m of bare(cmd).matchAll(/(?<![>&])&!/g)) { out += `${cmd.slice(at, m.index)}& `; at = m.index + 2 }
  return at ? out + cmd.slice(at) : null
}
/**
 * dash · ksh로 읽은 글 (명세 127): 두 셸은 &> 를 「& 다음 >」로 나눠 읽어 받는 파일 뒤의 낱말을 명령으로 돌린다. 느낌표는 bash처럼 파일 이름이다.
 * ksh의 >; · <# · <## · ># 는 돌려보내기다(다른 셸은 문법 오류거나 # 이 이름의 글자다). 다르게 읽히는 곳이 없으면 null
 */
function kshReading(cmd0: string): string | null {
  if (!/&>|>;|[<>]#/.test(cmd0)) return null
  const cmd = bashReading(cmd0) ?? prepare(cmd0)
  let out = ''
  let at = 0
  for (const m of bare(cmd).matchAll(/&>|>;|<##?|>#/g)) { out += cmd.slice(at, m.index) + (m[0] === '&>' ? '& >' : `${m[0][0]} `); at = m.index + m[0].length }
  return at ? out + cmd.slice(at) : null
}

/**
 * ${ … } 안을 셸마다 다르게 읽는 곳. quote = 큰따옴표 안에서도 ' 가 따옴표다 (bash 3.2), brace = 홑 { 도 짝을 맞춘다 (zsh · ksh),
 * flat = 큰따옴표 안에서 다시 연 "…" 안의 ' 도 글자다 (zsh · dash), {} = 셋 다 아니다. 이 넷이 모든 셸을 다 그리지는 못한다: 넷이 서로 다르면 tailReadings 가 받는다.
 * 명세 128이 더한 것: hash = 치환 안의 # 도 글자다, tick = ` … ` 안의 따옴표도 짝을 맞춘다, ansi = $'…' 를 안다 (dash는 모른다: $ 는 글자고 '…' 만 따옴표다),
 * doc = 치환 안의 히어독 본문은 글자고, case 무늬 뒤의 ) 는 치환을 닫지 않는다 (bash 3.2 말고는 그렇게 읽는다)
 */
interface Way { quote?: true; brace?: true; flat?: true; hash?: true; tick?: true; ansi?: true; doc?: true | undefined }
/** 짝을 찾으며 겹쳐 들어가는 깊이의 한도 (넘으면 짝이 없는 것으로 본다) */
const NEST_MAX = 100
/**
 * i 자리의 글자나 묶음 바로 뒤의 자리: 따옴표 글 · \\ · $( … ) · ${ … } · $[ … ] · ` … `. 서로 겹친 것도 따라간다("${x:-"a b"}" 의 안쪽 따옴표는 바깥을 닫지 않는다).
 * 짝이 없으면 글의 끝을 넘은 자리(cmd.length + 1). dq = 큰따옴표 안 (거기서 ' 는 글자다). way = 셸마다 다른 곳 (Way)
 */
function skipUnit(cmd: string, i: number, way: Way, dq = false, nest = 0): number {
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
interface Doc { name: string; tabs: boolean; to: number }
/** at 의 << 뒤의 구분자. 따옴표 · \\ 로 나눠 적은 것도 셸처럼 한 낱말로 잇는다. 없으면 null */
function docName(cmd: string, at: number): Doc | null {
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
function docBodies(cmd: string, nl: number, docs: Doc[]): { bodies: string[]; to: number } | null {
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
function skipTo(cmd: string, from: number, close: string, way: Way, dq: boolean, nest: number): number {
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

/** 배열 칸의 길이 한도: 닫지 않은 칸이 되풀이되는 글에서 일이 제곱으로 늘지 않게 */
const INDEX_MAX = 4000
/** i 자리의 이름 붙은 번호({fd} · {a[b[1]]}, 바로 뒤가 꺾쇠) 뒤의 자리. 아니면 0 */
function namedFd(cmd: string, i: number, way: Way): number {
  const NAME = /\{[A-Za-z_][\w.]*/y
  NAME.lastIndex = i
  if (!NAME.test(cmd)) return 0
  let end = NAME.lastIndex
  if (cmd[end] === '[') end += skipTo(cmd.slice(end, end + INDEX_MAX), 1, ']', way, false, 0)
  return cmd[end] === '}' && /[<>]/.test(cmd[end + 1] ?? '') ? end + 1 : 0
}

/** i 자리의 꺾쇠 기호가 받는 이름의 처음(from)과 끝(to). odd = 치환 · 펼침 · 무늬로 적은 이름. 받는 이름이 아닌 프로세스 치환이면 null */
function nameAt(cmd: string, i: number, way: Way): { from: number; to: number; odd: boolean } | null {
  const OP = /(?:>>?(?:&?[|!])?|<<<|<<-?|<>?)&?/y
  OP.lastIndex = i
  OP.test(cmd)
  let op = OP.lastIndex
  // <<( … ) · ><( … ) 의 마지막 꺾쇠는 프로세스 치환의 것이다
  if (cmd[op] === '(' && op - i > 1 && /[<>]/.test(cmd[op - 1]!)) op--
  let from = op
  while (cmd[from] === ' ' || cmd[from] === '\t') from++
  let to = from
  let odd = false
  // 이름 맨 앞의 <( … ) · >( … ) · =( … ) 는 프로세스 치환이고, 꺾쇠에 바로 붙은 ( 는 이 꺾쇠가 그 치환이다 (받는 이름이 아니다)
  if (/[<>=]/.test(cmd[from] ?? '') && cmd[from + 1] === '(') to++
  else if (cmd[from] === '(' && from === op) return null
  while (to < cmd.length) {
    // 이름 중간의 <( … ) · >( … ) 도 이름의 조각이다 (zsh · bash)
    if (/[<>]/.test(cmd[to]!) && cmd[to + 1] === '(' && to > from) to++
    else if (/[\s;&|<>)]/.test(cmd[to]!)) break
    if (cmd[to] === '(') { odd = true; to = skipTo(cmd, to + 1, ')', way, false, 0); continue }
    const end = skipUnit(cmd, to, way)
    if (end - to > 1 && /[$`]/.test(cmd.slice(to, end)) && cmd[to] !== "'" && cmd[to] !== '\\') odd = true
    to = end
  }
  return { from, to, odd }
}

/**
 * 돌려보내기의 받는 이름을 끝까지 읽은 글 (명세 127). redirects 는 빈칸 · 괄호 · 이음표에서 이름을 끊어, `$(…)` · `${x:-a b}` · `<(…)` · 무늬 꼬리표로 적은
 * 이름 뒤의 명령을 남은 이름의 인자로 읽었다. 그런 이름만 /dev/null 로 바꿔 적는다: 어디에 쓰는지는 원래 글이 판정하고, 이 글은 뒤의 명령을 드러낸다.
 * 이름 붙은 번호({fd}> · {a[0]}> , ksh · bash 4.1부터)도 뗀다: 떼지 않으면 {fd} 가 프로그램 이름으로 읽힌다. 바꿀 것이 없으면 null
 */
function targetReading(cmd0: string, way: Way): string | null {
  if (!/[<>]/.test(cmd0)) return null
  const cmd = prepare(cmd0)
  let out = ''
  let at = 0
  let hit = false
  for (let i = 0; i < cmd.length;) {
    const ch = cmd[i]!
    if (ch === '{' && (i === 0 || /[\s;|&(]/.test(cmd[i - 1]!))) {
      const end = namedFd(cmd, i, way)
      if (end) { hit = true; out += cmd.slice(at, i); i = at = end; continue }
    }
    if (ch !== '<' && ch !== '>') { i = skipUnit(cmd, i, way); continue }
    const name = nameAt(cmd, i, way)
    if (name?.odd) { hit = true; out += `${cmd.slice(at, name.from)}/dev/null`; at = name.to }
    i = Math.max(name?.to ?? 0, i + 1)
  }
  return hit ? out + cmd.slice(at) : null
}

const WAYS: Way[] = [{}, { quote: true }, { brace: true }, { flat: true }]
/** 끝을 모르는 이름 뒤로 따로 보는 자리(앞쪽 · 뒤쪽 반씩)의 수와 글의 길이, 끝을 모르는 이름과 자리의 수의 한도 */
const TAILS_MAX = 64
const TAIL_LENGTH = 2000
const UNSURE_MAX = 32
const PLACES_MAX = 2000
/** 판정 한 번(맨 바깥 글 하나)에서 안쪽 글들이 따로 보는 자리의 총수: 겹칠 때마다 일이 곱절로 늘지 않게 한다 */
const INNER_TAILS_MAX = 256
let innerTails = INNER_TAILS_MAX
/** 따옴표를 끝까지 읽을 때(quoteReadings) 안쪽 글들이 따로 보는 자리의 총수 (명세 128) */
const QUOTE_TAILS_MAX = 96
let quoteTails = QUOTE_TAILS_MAX
/**
 * 히어독 본문을 명령으로 돌리지 않는 것을 아는 명령의 처음 (본문은 글로만 간다). 여기 없는 명령이 줄에 하나라도 있으면 본문을 빼지 않는다: 셸 · eval · 묶음 · 함수 · 산술을 하나하나 찾지 않는다.
 * 더할 때는 받은 글이나 인자를 셸로 돌리는 길이 없는지 본다 (git -c alias · pnpm exec · sed e · sort --compress-program 은 그래서 없다)
 */
const BODY_SAFE = /^(?:(?:cat|tee|mkdir|cd|ls|echo|printf|wc|head|tail|grep|touch|rm|cp|mv|chmod|pwd|true)(?: |$)|git (?:add|commit|tag|status|diff|log|show|push)(?: |$)|gh (?:pr|issue|release) |python3?(?: -)?$|(?:python3?|node) [\w./]|pnpm (?:-s )?(?:test|type-check|lint|build)(?: |$)|npx (?:tsc|vitest)(?: |$))/
const bodySafe = (cmd: string): boolean => !/[<>=]\(/.test(cmd) && substitutions(cmd).inner.every(bodySafe) && segments(cmd).every((seg) => {
  const w = words(redirects(seg).rest)
  while (/^[A-Za-z_]\w*=[^$`]*$/.test(w[0] ?? '')) w.shift()
  return !w.length || BODY_SAFE.test(w.slice(0, 4).join(' '))
})
/** 맨 바깥 줄의 모든 명령이 BODY_SAFE 인지. 안쪽 글은 자기만 봐서는 그 출력이 어디로 가는지 모르니 이것을 따른다 */
let bodiesAreText = false
/** at 의 << 가 따옴표 친 구분자의 히어독이면 본문을 뺀 글. 본문은 글자 그대로라 그 안의 꺾쇠는 돌려보내기가 아니다. 아니거나, 받는 줄의 따옴표 · 묶음이 줄을 넘으면(본문이 시작하는 곳을 모른다) null. open = 따옴표 없는 구분자도 (본문의 치환은 돈다) */
function withoutBody(cmd: string, at: number, open = false): string | null {
  const m = (open ? /^<<(-?)[ \t]*(?:'(\w+)'|"?(\w+)"?)(?=[ \t\n;&|<>)])/ : /^<<(-?)[ \t]*(?:'(\w+)'|"(\w+)")(?=[ \t\n;&|<>)])/).exec(cmd.slice(at, at + 80))
  // (구분자 뒤의 \r · \f 는 셸에게 구분자의 글자라 끝 줄이 달라진다)
  const nl = cmd.indexOf('\n', at)
  if (!m || nl < 0) return null
  for (let i = at + m[0].length; i < nl;) {
    i = /["'$`\\]/.test(cmd[i]!) ? Math.max(i + 1, skipUnit(cmd, i, {})) : i + 1
    if (i > nl) return null
  }
  const end = new RegExp(`\\n${m[1] ? '\\t*' : ''}${m[2] ?? m[3]}(?=\\n|$)`, 'g')
  end.lastIndex = nl
  const hit = end.exec(cmd)
  return hit && hit.index > nl ? cmd.slice(0, nl + 1) + cmd.slice(hit.index) : null
}
/** 이보다 히어독이 많은 글에서는 본문을 빼지 않는다: 하나마다 줄 끝까지 본다 */
const BODIES_MAX = 64
/** 네 읽기의 끝이 같으면 그 자리, 다르거나 짝이 맞지 않으면 0 */
const agreed = (cmd: string, ends: number[]) => (ends[0]! <= cmd.length && ends.every((x) => x === ends[0]) ? ends[0]! : 0)
/**
 * 셸이 읽지 않는 것이 확실한 히어독 본문을 뺀 글. 뺀 것이 없으면 받은 글 그대로 (명세 127의 읽기만 쓴다. 원래 글은 받는 쪽이 따로 판정한다). 끝을 모르는 글이 나오면 거기서 멈춘다: 그 뒤의 << 는 따옴표 안일 수 있다.
 * 맨 바깥 줄의 명령이 모두 BODY_SAFE 일 때만 뺀다. 그래도 본문이 파일로 가서 나중에 돌 수 있으니(git 훅), 막는 일은 본문을 둔 글로도 찾는다 (Readings 의 bodies)
 */
function withoutBodies(cmd0: string, depth: number): string {
  if ((depth > 0 && !bodiesAreText) || !/<<-?[ \t]*['"]/.test(cmd0)) return cmd0
  let cmd = prepare(cmd0), cut = false, tried = 0
  const drop = (at: number) => { const x = ++tried > BODIES_MAX ? null : withoutBody(cmd, at); if (x !== null) { cmd = x; cut = true } }
  for (let i = 0; i < cmd.length;) {
    const cat = /["$]/.test(cmd[i]!) ? /^(?:"[^"\\$`]*)?\$\(cat[ \t]+(?=<<)/.exec(cmd.slice(i, i + TAIL_LENGTH)) : null
    if (cat) drop(i + cat[0].length)
    if (cmd.startsWith('<<', i)) { if (cmd[i + 2] !== '<') drop(i); i += cmd[i + 2] === '<' ? 3 : 2; continue }
    const end = /["'$`\\]/.test(cmd[i]!) ? agreed(cmd, WAYS.map((way) => skipUnit(cmd, i, way))) : i + 1
    if (!end) break
    i = Math.max(end, i + 1)
  }
  if (!cut || tried > BODIES_MAX) return cmd0
  // (본문을 뺀 자리에 남은 구분자 줄은 명령이 아니다)
  if (depth === 0 && bodySafe(cmd.replace(/(<<-?[ \t]*(['"])(\w+)\2[^\n]*\n)\n\t*\3(?=\n|$)/g, '$1'))) bodiesAreText = true
  return bodiesAreText ? cmd : cmd0
}
/**
 * 끝을 모르는 이름 뒤의 글들 (명세 127). 큰따옴표 안의 ${ … } 에 따옴표가 겹치면 이름의 끝이 셸마다, 그 안의 연산자(:- · # · %)마다 다르다.
 * 그 규칙을 다 흉내 내지 않는다: 네 읽기(Way)의 끝이 다르거나 짝이 맞지 않는 이름은 빈칸마다 그 뒤를 명령으로 본다. 끝이 같은 보통 이름에는 없다.
 * seen = 이미 본 글: 읽기마다 같은 글을 다시 보지 않는다. unread = 한도를 넘어 다 보지 못했다: 받는 쪽이 무겁게 본다 (놓치지 않게)
 */
function tailReadings(cmd0: string, depth: number, seen: Set<string>): { tails: string[]; unread: boolean } {
  if (!/[<>]/.test(cmd0) || !cmd0.includes('${') || !/["'{]/.test(cmd0)) return { tails: [], unread: false }
  const cmd = prepare(cmd0)
  const places = new Set<number>()
  let unsure = 0
  for (let i = 0; i < cmd.length && unsure < UNSURE_MAX && places.size < PLACES_MAX;) {
    if (cmd[i] !== '<' && cmd[i] !== '>') {
      // 끝을 모르는 따옴표 글은 건너뛰지 않는다: 그 안팎의 꺾쇠를 모두 본다
      const end = /["'$`\\]/.test(cmd[i]!) ? agreed(cmd, WAYS.map((way) => skipUnit(cmd, i, way))) : i + 1
      if (!end) unsure++
      i = end || i + 1
      continue
    }
    const names = WAYS.map((way) => nameAt(cmd, i, way))
    if (!names[0]) { i++; continue }
    const ends = names.map((x) => x!.to)
    const end = agreed(cmd, ends)
    if (end) {
      // 앞에 끝을 모르는 글이 있었으면 다른 읽기는 이 꺾쇠를 따옴표 안으로 볼 수 있다: 이름 뒤를 따로 본다
      if (unsure && names[0].odd) places.add(end)
      i = Math.max(end, i + 1)
      continue
    }
    unsure++
    const last = Math.max(...ends)
    for (let k = names[0].from + 1; k <= last && k < cmd.length && places.size < PLACES_MAX; k++) {
      if (/\s/.test(cmd[k]!) && !/\s/.test(cmd[k + 1] ?? ' ')) places.add(k + 1)
    }
    i++
  }
  const fresh = (x: string) => { if (!x.trim() || seen.has(x)) return false; seen.add(x); return true }
  const all = [...places].sort((a, b) => a - b)
  const tails: string[] = []
  let unread = unsure >= UNSURE_MAX || places.size >= PLACES_MAX
  all.forEach((at, n) => {
    const text = cmd.slice(at, at + TAIL_LENGTH)
    if (seen.has(text)) return
    if ((n >= TAILS_MAX / 2 && n < all.length - TAILS_MAX / 2) || (depth > 0 && innerTails <= 0)) { unread = true; return }
    if (at + TAIL_LENGTH < cmd.length) unread = true
    if (!fresh(text)) return
    tails.push(text)
    if (depth) innerTails--
  })
  return { tails, unread }
}

/**
 * 감싼 글(sh -c '…' · eval '…')의 끝에서 앱이 뗀 ) 를 되돌린 글 (명세 127): 묶음의 닫는 괄호를 떼면서(chat-lead.ts) 글이 치환으로 끝나면 그 ) 까지 뗀다.
 * 그러면 치환의 짝이 맞지 않아 그 안의 명령을 보지 못한다. 몇 개를 붙여도 맞지 않거나 이미 맞으면 빈 목록
 */
export function reclosed(text: string): string[] {
  if (!/[$<>=]\(/.test(text)) return []
  const open = (x: string) => substitutions(x, { proc: true }).left
  if (!open(text)) return []
  for (let n = 1; n <= 8; n++) if (!open(text + ')'.repeat(n))) return [text + ')'.repeat(n)]
  return []
}

/**
 * ${ … } 안에서 낱말 처음에 온 # (앞 글자는 prepare 의 주석과 같다)을 글자로 바꾼 글 (명세 127): prepare 는 그 # 부터를 주석으로 지워 뒤의 명령까지 지운다. 어느 } 가 닫는지는 셸마다 다르니
 * 바로 다음 } 까지와, 같은 줄의 마지막 } 까지를 모두 바꾼다. 치환이나 \\ 로 감춘 글자 바로 뒤의 # ($(…)# )도 이름의 글자다.
 * 바꿀 것이 없으면 null
 */
function hashReading(cmd: string): string | null {
  if (!/[\s;|&()`]#/.test(cmd)) return null
  const letter = (x: string) => x.replace(/([\s;|&()`])#/g, '$1_')
  const out = cmd.replace(/\$\{[^}]*\}/g, letter).split('\n').map((line) => {
    const from = line.indexOf('${'), to = line.lastIndexOf('}')
    return from < 0 || to < from ? line : line.slice(0, from) + letter(line.slice(from, to)) + line.slice(to)
  }).join('\n').replace(/([)`]|\\[^\n])#/g, '$1_')
  return out === cmd ? null : out
}

/** 맨 바깥 줄은 에이전트의 셸(zsh)이 읽는다: bash 3.2 의 quote 와, dash처럼 $'…' 를 모르는 {} 는 zsh 의 읽기가 아니다 */
const ZSH_WAYS: Way[] = [{ ansi: true }, { brace: true, ansi: true }, { flat: true, ansi: true }, { hash: true, ansi: true }, { tick: true, ansi: true }, { doc: true, ansi: true }]
const ALL_WAYS: Way[] = [...ZSH_WAYS, { quote: true, ansi: true }, {}]
/** 펼침 · 치환과 따옴표가 함께 있어 따옴표의 짝이 셸마다 다를 수 있는 글 */
const QUOTED = /["'\\#]/
const mixed = (cmd: string): boolean => /[$`]/.test(cmd) && QUOTED.test(cmd)
/**
 * i 부터 end 까지의 묶음 하나를, 바탕 읽기(chat-shell.ts)가 짝을 잘못 맞출 글자 없이 다시 쓴 글 (명세 128). 치환 안의 글은 inner 에 따로 꺼내고 자리에는 $(true) 만 둔다.
 * dq = 큰따옴표 안, exp = ${ … } 안: 거기의 따옴표 · \\ · 중괄호는 뗀다. 큰따옴표 밖의 ${ … } 는 빈칸 · 이음표도 _ 로 적는다(한 낱말이다)
 */
function plainUnit(cmd: string, i: number, end: number, way: Way, dq: boolean, exp: boolean, outer: boolean, inner: string[]): string {
  const ch = cmd[i]!
  const text = cmd.slice(i, end)
  const open = ch === '$' && /[({[]/.test(cmd[i + 1] ?? '') ? 2 : ch === '"' || ch === '`' ? 1 : 0
  if (ch === '$' && cmd[i + 1] === '(' && !/["'\\#`]/.test(text)) return text
  if (ch === '`' || (ch === '$' && cmd[i + 1] === '(')) {
    const body = text.slice(open, -1)
    inner.push(ch === '`' ? body.replace(outer ? /\\([`\\$"])/g : /\\([`\\$])/g, '$1') : body)
    return '$(true)'
  }
  // (dash: $ 는 글자다. 그대로 두면 받는 쪽이 $'…' 로 푼다)
  if (ch === '$' && !open) return !way.ansi && !dq && cmd[i + 1] === "'" ? '_' : text
  // (펼침의 기본값으로 적은 글은 sh -c 가 받으면 명령이다)
  if (exp && ch === "'" && text.length > 2 && mixed(text.slice(1, -1))) inner.push(text.slice(1, -1))
  if (!open) return !exp ? text : /["'\\{}]/.test(ch) ? (text.length > 2 ? text.slice(1, -1).replace(/["'\\{}$`]/g, '_') : '_') : !outer && /[\s;|&<>()#]/.test(ch) ? '_' : text
  const expands = ch === '$'
  let out = ''
  // 안쪽의 따옴표 규칙은 skipUnit 과 같다
  const quoted = ch === '"' ? way.flat || !dq : cmd[i + 1] === '{' ? dq && !way.quote : dq
  for (let j = i + open; j < end - 1;) {
    const to = Math.max(j + 1, Math.min(skipUnit(cmd, j, way, quoted), end - 1))
    out += plainUnit(cmd, j, to, way, quoted, exp || expands, outer || (ch === '"' && !exp), inner)
    j = to
  }
  return expands ? text.slice(0, 2) + out + text.slice(-1) : exp ? out : `"${out}"`
}
/** 끝이 읽기마다 다른 묶음 뒤에서 따로 볼 자리: 빈칸 · 이음표 · 여는 괄호 뒤 */
const PLACE = /[\s;|&!(`]+/g
/**
 * 줄의 모든 따옴표 글 · 펼침 · 치환을 셸마다의 읽기로 끝까지 읽은 글들 (명세 128). 바탕 읽기는 따옴표가 다음 같은 따옴표에서 닫힌다고만 보아, 펼침 안의 따옴표 하나로 뒤의 줄 전체를 따옴표 안으로 읽는다.
 * texts = 읽기마다 다시 쓴 줄, inner = 그 안의 치환, tails = 끝이 읽기마다 다르거나 짝이 맞지 않는 묶음 뒤의 글들, unread = 한도를 넘어 다 보지 못했다
 */
function quoteReadings(cmds: string[], ways: Way[], depth: number): { texts: string[]; inner: string[]; tails: string[]; unread: boolean } {
  const texts = new Set<string>(), inner = new Set<string>(), tails = new Set<string>()
  let unread = false
  // prepare 도 바탕 읽기로 주석 · $'…' 를 고쳐 쓰니, 고치기 전의 글도 읽는다
  for (const cmd of new Set(cmds.flatMap((x) => (mixed(x) ? [prepare(x), x] : [])))) {
    const starts = new Set<number>()
    const seen = new Map<number, number[]>()
    const endsAt = (i: number) => { let e = seen.get(i); if (!e) { e = ways.map((way) => skipUnit(cmd, i, way)); seen.set(i, e) } return e }
    ways.forEach((way, n) => {
      const parts: string[] = []
      let out = ''
      let word = true
      let docs: Doc[] = []
      for (let i = 0; i < cmd.length && starts.size < UNSURE_MAX;) {
        const ch = cmd[i]!
        // 낱말 처음의 # 부터는 주석이다 (\\ 로 감춘 빈칸이나 묶음 바로 뒤의 # 는 글자다)
        if (ch === '#' && word) { const nl = cmd.indexOf('\n', i); i = nl < 0 ? cmd.length : nl; continue }
        if (way.doc && ch === '<' && cmd[i + 1] === '<') {
          const doc = cmd[i + 2] === '<' ? null : docName(cmd, i)
          if (doc) docs.push(doc)
          const to = doc?.to ?? i + (cmd[i + 2] === '<' ? 3 : 2)
          out += doc ? '</dev/null' : cmd.slice(i, to)
          word = false
          i = to
          continue
        }
        if (ch === '\n' && docs.length) { const all = docBodies(cmd, i, docs); docs = []; if (all) { parts.push(...all.bodies); i = all.to; continue } }
        if (!/["'$`\\]/.test(ch)) { out += ch; word = /[\s;|&()]/.test(ch); i++; continue }
        word = false
        const ends = endsAt(i)
        const end = ends[n]!
        if (!agreed(cmd, ends)) starts.add(i)
        if (end > cmd.length) { out += cmd.slice(i); break }
        out += plainUnit(cmd, i, end, way, false, false, false, parts)
        i = end
      }
      texts.add(out)
      for (const x of parts) inner.add(x)
    })
    if (starts.size >= UNSURE_MAX) unread = true
    const places = new Set<number>()
    for (const at of starts) {
      for (const m of cmd.slice(at, at + TAIL_LENGTH).matchAll(PLACE)) places.add(at + m.index + m[0].length)
      if (at + TAIL_LENGTH < cmd.length) unread = true
    }
    const all = [...places].filter((at) => at < cmd.length).sort((a, b) => a - b)
    all.forEach((at, n) => {
      const text = cmd.slice(at, at + TAIL_LENGTH)
      if (tails.has(text)) return
      if ((n >= TAILS_MAX / 2 && n < all.length - TAILS_MAX / 2) || (depth > 0 && quoteTails <= 0)) { unread = true; return }
      tails.add(text)
      if (depth) quoteTails--
    })
  }
  for (const x of cmds) if (!mixed(x)) texts.add(x)
  return { texts: [...texts], inner: [...inner].filter((x) => x.trim()), tails: [...tails], unread }
}

/** 글로만 쓰이는 본문을 받는 명령의 처음부터 << 앞까지: 커밋 · PR 글 */
const TEXT_HEAD = /^[ \t]*(?:(?:do|then|else|\{)[ \t]+)?(?:git(?: -C [\w./~-]+)? commit|gh (?:pr|issue|release) \w+)(?: [^\n;&|]*)?[ \t](?:(?:-[a-z]*m|-b|-t|-n|--(?:message|body|title|notes))(?:[ \t]+|=)?"?\$\(cat|(?:-F|--(?:file|body-file|notes-file))(?:[ \t]+|=)-)[ \t]*$/
/** 셸 스크립트가 아닌 파일 하나에 쓰는 명령 (구분자를 뺀 것). tee 는 화면에도 내보내 그 글이 셸로 갈 수 있으니, 화면을 버릴 때만이다 */
const FILE_LINE = /^[ \t]*(?:cat[ \t]*>>?|tee(?:[ \t]+-a)?[ \t](?=.*>[ \t]*\/dev\/null))[ \t]*(["']?)(?:[\w./~@+-]|\$\w+|\$\{\w+\})+\.(?:[cm]?[tj]sx?|py|md|json|ya?ml|tex|bib|lean|css|html|txt|csv|jl|rs|toml)\1[ \t]*(?:>[ \t]*\/dev\/null[ \t]*)?$/
/** 본문을 받는 프로그램의 이름을 다른 명령으로 바꾼 줄 */
const RENAMED = /\b(?:python3?|node|cat|tee|git|gh)[ \t]*\(\)|\bfunction[ \t]+(?:python3?|node|cat|tee|git|gh)\b|\balias\b[^\n]*\b(?:python3?|node|cat|tee|git|gh)=/
/** 본문을 셸이 아닌 코드로 받는 줄 (구분자를 뺀 것) */
const CODE_LINE = /^[ \t]*(?:python3?(?:[ \t]+-[IEsSBuq]+)*|node)(?:[ \t]+-)?[ \t]*$/
/** 따옴표 없는 구분자의 본문에서 도는 것: 치환뿐이다. 그 밖의 따옴표는 글자다. 치환의 끝이 읽기마다 다르면 거기부터 끝까지를 준다 */
function bodySubstitutions(body: string): string[] {
  const out: string[] = []
  for (let i = 0; i < body.length;) {
    if (body[i] !== '`' && !body.startsWith('$(', i)) { i += body[i] === '\\' ? 2 : 1; continue }
    const end = agreed(body, ALL_WAYS.map((way) => skipUnit(body, i, way)))
    if (!end) return [...out, body.slice(i)]
    out.push(body[i] === '`' ? body.slice(i + 1, end - 1).replace(/\\([`\\$])/g, '$1') : body.slice(i + 2, end - 1))
    i = end
  }
  return out
}
/**
 * 새 읽기(quoteReadings)에 넣을 글과, 따로 떼어 읽을 히어독 본문 (명세 128). 따옴표 친 구분자의 본문은 글자 그대로라 그 안의 따옴표가 뒤의 줄과 짝을 이루지 않는다.
 * 커밋 · PR 글, 셸 스크립트가 아닌 파일, 파이썬 · node 로 가는 본문은 셸로 돌지 않으니 읽지 않는다. 원래 읽기는 전처럼 본문을 모두 본다. 끝을 모르는 묶음이 나오면 거기서 멈춘다
 */
function apartBodies(cmd0: string): { cmd: string; bodies: string[] } {
  if (!/<<-?[ \t]*['"\w]/.test(cmd0)) return { cmd: cmd0, bodies: [] }
  let cmd = cmd0
  const bodies: string[] = []
  let tried = 0
  // 지금 명령의 처음
  let start = 0
  const drop = (at: number) => {
    const x = ++tried > BODIES_MAX ? null : withoutBody(cmd, at, true)
    if (x === null) return
    const open = /^<<-?[ \t]*\w/.test(cmd.slice(at, at + 80))
    const nl = cmd.indexOf('\n', at)
    const body = cmd.slice(nl + 1, nl + 1 + cmd.length - x.length)
    const head = cmd.slice(start, at)
    // 본문을 받는 명령 하나: 뒤의 이음표까지. 뒤가 | 면 본문이 다른 프로그램으로 간다
    const after = /^[^;&|]*(\|(?!\|)|)/.exec(cmd.slice(at, nl))!
    const line = after[1] || RENAMED.test(cmd.slice(0, at)) ? '|' : (head + after[0]).replace(/<<-?[ \t]*(['"]?)\w+\1/, '')
    // (cat 은 자기만 봐서는 출력이 어디로 가는지 모르니, 맨 바깥 줄을 따른다: withoutBodies)
    const quiet = bodiesAreText && /^[ \t]*cat[ \t]*$/.test(line)
    if (!quiet && !(TEXT_HEAD.test(head) && !RENAMED.test(cmd.slice(0, at))) && !FILE_LINE.test(line) && !CODE_LINE.test(line)) {
      // (따옴표 없는 구분자의 본문이 셸로 갈 수 있으면 줄에 그대로 둔다)
      if (open) return
      bodies.push(body)
    } else if (open) bodies.push(...bodySubstitutions(body))
    // (남은 구분자 줄은 명령이 아니다)
    cmd = x.slice(0, nl + 1) + x.slice(nl + 1).replace(/^\n?\t*\w+/, '')
  }
  let word = true
  for (let i = 0; i < cmd.length;) {
    // (주석 안의 << 는 히어독이 아니다)
    if (cmd[i] === '#' && word) { const nl = cmd.indexOf('\n', i); if (nl < 0) break; i = nl; continue }
    const cat = /["$]/.test(cmd[i]!) ? /^(?:"[^"\\$`]*)?\$\(cat[ \t]+(?=<<)/.exec(cmd.slice(i, i + TAIL_LENGTH)) : null
    if (cat) drop(i + cat[0].length)
    if (cmd.startsWith('<<', i)) { if (cmd[i + 2] !== '<') drop(i); i += cmd[i + 2] === '<' ? 3 : 2; continue }
    word = /[\s;|&()]/.test(cmd[i]!)
    // (>| · >& · &> 의 | 와 & 는 명령을 나누지 않는다)
    const op = /^(?:&>>?|[<>]+[&|!]*)/.exec(cmd.slice(i, i + 8))
    if (op) { i += op[0].length; continue }
    if (/[\n;|&(]/.test(cmd[i]!)) start = i + 1
    const end = /["'$`\\]/.test(cmd[i]!) ? agreed(cmd, ALL_WAYS.map((way) => skipUnit(cmd, i, way))) : i + 1
    if (!end) break
    i = Math.max(end, i + 1)
  }
  return { cmd, bodies }
}

/** 빈칸마다 따로 볼 자리의 한도와, 한 자리에서 보는 길이 */
const GAPS_MAX = 1200
const GAP_LENGTH = 600
/** PLACE 에 더해 case 무늬 · 짧은 반복문의 ) 와 묶음의 { 바로 뒤도 본다 */
const GAP = /[\s;|&!(`){]+/g
/** 이음표나 예약어로 끝나는 글: 뒤가 명령의 처음일 수 있다. 돌려보내기의 & · | · ! 와 펼침의 { 는 아니다 */
const HEAD_AFTER = /(?:(?:^|[^<>])[;|&]|[\n(`)]|(?:^|[^$]){|(?:^|[\s;|&(){`])(?:do|then|else|elif|if|while|until|time|!))[\s!]*$/
const GAP_PROGRAM_LENGTH = 8000
/** 프로그램을 부르는 글의 처음. 보통 글의 낱말도 명령으로 읽으면 「실행」이라, 하는 일 판정은 이 꼴일 때만 「실행」을 센다 */
export const GAP_PROGRAM = /^\W*(?:\S*\/)?["'\\]*(?:git|gh|tee|cp|mv|dd|sed|rm|install|rsync|ln|perl|python3?|node|[bdkz]?a?sh|eval|exec|env|command|builtin|sudo|xargs|find|npm|npx|pnpm|yarn|make|ruby|osascript|open|kill|pkill|launchctl|chmod|chown)\b|^\.{0,2}\/\S/
function gapsOf(cmds: string[]): { gaps: string[]; heads: Set<string>; gapsLeft: boolean } {
  const gaps = new Set<string>(), heads = new Set<string>()
  let gapsLeft = false
  for (const cmd of new Set(cmds.flatMap((x) => [x, prepare(x)]))) {
    const from = sureEnd(cmd)
    if (from >= cmd.length) continue
    for (const m of cmd.slice(from).matchAll(GAP)) {
      const before = from + m.index
      const at = before + m[0].length
      if (at >= cmd.length) continue
      if (gaps.size >= GAPS_MAX) { gapsLeft = true; break }
      // (프로그램으로 시작하는 글은 인자가 길어도 끝까지 본다)
      const text = cmd.slice(at, at + GAP_LENGTH)
      const long = at + GAP_LENGTH < cmd.length && GAP_PROGRAM.test(text.replace(/["'\\]/g, ''))
      if (long && at + GAP_PROGRAM_LENGTH < cmd.length) gapsLeft = true
      const gap = long ? cmd.slice(at, at + GAP_PROGRAM_LENGTH) : text
      gaps.add(gap)
      if (HEAD_AFTER.test(cmd.slice(Math.max(0, before - 8), at))) heads.add(gap)
    }
  }
  return { gaps: [...gaps], heads, gapsLeft }
}

/** 이보다 깊이 겹친 글은 두 가지로 읽지 않는다: 겹칠 때마다 읽는 수가 곱절로 는다. 그 안에서 >&! 는 bash로, >! 는 zsh로만 읽는다 (명세 126 전과 같다) */
const BOTH_DEPTH = 8
/** 짝을 잘못 맞출 수 있는 따옴표가 있는지: 펼침 · 치환 · 괄호 · 다른 따옴표가 없는 보통 따옴표 글은 뺀다 */
const deepOdd = (cmd: string): boolean => /["'`]/.test(cmd.replace(/"[^"'`\\$#(){}]*"|'[^"'`\\$#(){}]*'/g, ''))
/**
 * 판정할 글들. cmd = 원래 글, docs = 히어독으로 읽은 것. 나머지는 cmd · docs 를 다르게 읽은 것이다. 받는 쪽은 모두 판정해 무거운 쪽을 쓴다.
 * old = 명세 126까지의 읽기(bash의 느낌표 · zsh의 숫자 무늬). 명세 127의 읽기: zsh = 에이전트의 셸이 읽는 글(숫자 무늬 · &! ), bash = 느낌표를 파일로, ksh = dash · ksh.
 * unread = 끝을 모르는 이름이 너무 길거나 많아 다 읽지 못한 글: 받는 쪽은 「외부」 · 파일 쓰기 · 막는 일로 본다.
 * bodies = 히어독 본문을 빼고 읽었으면, 빼지 않고 읽은 글들: 막는 일만 여기서도 찾는다. 하는 일 · 파일 쓰기는 본문의 코드에 든 꺾쇠를 돌려보내기로 잘못 보게 되어 쓰지 않는다.
 * 뒤의 셋에는 받는 이름을 끝까지 읽은 글(targetReading)을 저마다 함께 넣는다.
 * quotes = 줄의 따옴표를 셸마다 끝까지 읽은 것 (명세 128). texts 는 이 깊이의 줄로, inner(치환)와 bodies(떼어 낸 히어독 본문)는 한 겹 안의 글로 판정한다. zsh = 에이전트의 셸이 읽는 것만.
 * gaps = 셸마다 같게 읽는 것이 확실한 데(chat-sure.ts)를 지난 뒤의 글들: 따옴표를 믿지 않고 빈칸마다 명령으로도 본다. heads = 그 가운데 이음표나 예약어 뒤라 명령의 처음일 수 있는 것. gapsLeft = 너무 많아 다 보지 못했다.
 * same = 원래 글과 다른 것이 없다. 다르면 받는 쪽은 원래 글과 그 안쪽을 quotes 없이 판정한다: 떼어 낸 본문을 다시 새 읽기로 읽지 않게
 */
export interface Quotes { texts: string[]; inner: string[]; bodies: string[]; gaps: string[]; heads: Set<string>; gapsLeft: boolean; unread: boolean; same: boolean }
export interface Readings { cmd: string; docs: string[]; old: string[]; zsh: string[]; bash: string[]; ksh: string[]; unread: boolean; bodies: () => string[]; quotes: (zsh?: boolean) => Quotes }
export function readings(cmd: string, depth: number): Readings {
  if (depth >= BOTH_DEPTH) return { cmd: bashReading(cmd, />&!(?=[ \t])/g, '"!"') ?? cmd, docs: [], old: [], zsh: [], bash: [], ksh: [], unread: false, bodies: () => [],
    // (다시 읽지 않을 만큼 깊은 글에 펼침 안의 따옴표가 있으면 다 읽지 못한 것이다: 짝을 잘못 맞출 따옴표가 있으면 그렇게 본다)
    quotes: () => ({ texts: [], inner: [], bodies: [], ...gapsOf([cmd]), unread: deepOdd(cmd), same: true }) }
  const docs = depth < 3 ? heredocVariants(cmd).slice(0, depth === 0 ? 4 : 1) : []
  const base = [cmd, ...docs]
  if (depth === 0) { bodiesAreText = false; innerTails = INNER_TAILS_MAX; quoteTails = QUOTE_TAILS_MAX }
  // (# 읽기가 먼저다: 본문을 뺄 때 prepare 가 주석을 정리한다)
  const raw = [...base, ...base.flatMap((x) => hashReading(x) ?? [])]
  const texts = [...new Set(raw.map((x) => withoutBodies(x, depth)))]
  const { unread, ...alts } = readTexts(texts, depth)
  return {
    cmd, docs, old: base.flatMap((x) => [bashReading(x) ?? [], globReading(x) ?? []].flat()), ...alts, unread,
    bodies: () => {
      if (raw.every((x) => texts.includes(x))) return []
      // (본문이 쓴 자리의 수는 세지 않는다: 뒤의 진짜 명령이 다 읽지 못한 글이 된다)
      const left = innerTails
      const all = readTexts(raw, depth)
      innerTails = left
      return [...all.zsh, ...all.bash, ...all.ksh]
    },
    quotes: (zsh = false) => {
      const apart = base.map(apartBodies)
      const gaps = gapsOf([cmd])
      const q = quoteReadings(apart.map((x) => x.cmd), zsh ? ZSH_WAYS : ALL_WAYS, depth)
      const same = !q.tails.length && !q.unread && q.texts.every((x) => base.includes(x))
      // (달라진 것이 없으면 같은 글을 두 번 판정하지 않는다)
      if (same) return { texts: [], inner: q.inner, bodies: [...new Set(apart.flatMap((x) => x.bodies))], ...gaps, unread: false, same }
      const again = readTexts(q.texts, depth, false)
      return {
        texts: [...new Set([...q.texts, ...again.zsh, ...(zsh ? [] : [...again.bash, ...again.ksh]), ...q.tails])],
        inner: q.inner, bodies: [...new Set(apart.flatMap((x) => x.bodies))], ...gaps, unread: q.unread || again.unread, same,
      }
    },
  }
}
/** 글들을 명세 127의 읽기로 다시 쓴 것. ends = false: 끝을 모르는 이름 뒤는 보지 않는다 (quoteReadings 가 같은 자리를 이미 본다) */
function readTexts(texts: string[], depth: number, ends = true): Pick<Readings, 'zsh' | 'bash' | 'ksh' | 'unread'> {
  const read = (by: (x: string) => string | null) => texts.flatMap((x) => by(x) ?? [])
  const seen = new Set<string>()
  const ways = (x: string): Way[] => !x.includes('${') ? [WAYS[0]!] : WAYS.filter((way) => (way.brace ? /[^$]\{/.test(x) : !(way.quote || way.flat) || (x.includes('"') && x.includes("'"))))
  let unread = false
  const tails = (x: string) => { if (!ends) return []; const t = tailReadings(x, depth, seen); unread ||= t.unread; return t.tails }
  const whole = (list: string[]) => [...new Set(list.flatMap((x) => [...ways(x).flatMap((way) => targetReading(x, way) ?? []), ...tails(x)]))]
  const bash = read(bashReading), ksh = read(kshReading)
  const zsh = read((x) => { const glob = globReading(x); return disownReading(glob ?? x) ?? glob })
  return { zsh: [...zsh, ...whole([...texts, ...zsh])], bash: [...bash, ...whole(bash)], ksh: [...ksh, ...whole(ksh)], unread }
}

/**
 * 적어 둔 변수($x · ${x} · zsh의 $=x · $~x)를 값으로 바꾼 글들 (쓰지 않으면 없음).
 * 짝이 너무 많으면 변수 하나씩만 바꾼 글들을 주고 partial = true: 다 넣어 본 것이 아니다
 */
export function variants(text: string, vars: Map<string, string[]>, limit = 256): { texts: string[]; partial: boolean } {
  if (!vars.size || !text.includes('$')) return { texts: [], partial: false }
  const re = (name: string) => new RegExp(`\\$(?:[=~^]{0,2}${name}\\b|\\{[=~^]{0,2}${name}\\})`, 'g')
  const used = [...vars].filter(([name]) => re(name).test(text))
  let out = [text]
  for (const [name, vals] of used) {
    // 곱하기 전에 센다: 넘으면 변수 하나씩만 바꾼 글 몇 개로
    if (out.length * vals.length > limit) return { texts: used.flatMap(([n, vs]) => vs.slice(0, 64).map((v) => text.replace(re(n), v))).slice(0, Math.min(limit, 128)), partial: true }
    out = out.flatMap((t) => vals.map((v) => t.replace(re(name), v)))
  }
  return { texts: used.length ? out : [], partial: false }
}
