/**
 * 셸 내장 명령이 인자의 글을 식으로 다시 계산하는 꼴 (12/26). 상태만 보는 명령의 판정(chat-readonly.ts)이 쓴다.
 * zsh 의 printf 는 수를 받는 자리(%d · %f · 너비 *)와 -v 의 이름을, test · [ 는 -v · -t 의 값을 산술식으로 계산하고, 그 식의 첨자 [ … ] 안에 든
 * 치환을 돌린다. 따옴표로 싸도 그렇다. 글자 자리(%s · %b · %q · %c)와 test 의 비교(-eq …)는 zsh · bash 에서 계산하지 않는다.
 * 경로로 적은 프로그램(/usr/bin/printf · /bin/test)은 셸이 아니라 계산하지 않으니 받는 쪽이 부르지 않는다
 */
import { bare, words } from './chat-shell.js'

/** args = 따옴표를 벗긴 인자, quoted = 같은 인자에서 따옴표 안의 글자를 _ 로 가린 것, loops = 반복 변수의 낱말들, inners = 치환 안의 글(차례대로, 짝을 모르면 전부) */
export interface BuiltinCall { args: string[]; quoted: string[]; loops: Map<string, string[]>; inners: string[] }

/** 조각의 낱말마다 따옴표 안의 글자를 가린 것 (words(seg) 와 같은 차례) */
export const quotedWords = (seg: string): string[] => words(bare(seg))

/** 앞 명령의 글이나 명령 줄 자체를 담는 변수: 값에 무엇이든 넣을 수 있다 */
const CARRIES = String.raw`(?:_|ZSH_\w+)`
const CARRIER = new RegExp(String.raw`(?<!\w)${CARRIES}(?!\w)`)
const BRACE = /\{[^{}]*(,|\.\.)[^{}]*\}/
/** 이름만 적은 변수 ($x · ${x}). 뒤에 첨자나 고침이 붙은 것은 아니다 */
const PLAIN_VAR = /\$(?:([A-Za-z_]\w*)|\{([A-Za-z_]\w*)\})(?!\[|:[A-Za-z&])/g
const COUNT = /^\s*(?:wc(?:\s+-[lcmw]+)+(?:\s*<\s*\S+)?|grep\s+-[A-Za-z]*c[A-Za-z]*\s[^*?{]*|git\s+rev-list\s+--count\s.*|date\s+["']?\+%[sYmdHMS]["']?|nproc|stat\s+-f\s*["']?%[zm]["']?\s+\S+|sysctl\s+-n\s+hw\.\w+)\s*$/
/** 수만 내놓는 치환인가. 다른 치환의 출력은 무엇이든 될 수 있어 식으로 계산하면 안 된다 */
function countsOnly(inner: string): boolean {
  const text = inner.replace(/\s*2>\s*\/dev\/null/g, '').replace(/(\s*\|\s*tr\s+-d\s+(' '|" "|'\[:space:\]'))+\s*$/, '')
  return !/[`\\;&\n[]|\$\(/.test(text) && COUNT.test(text.split('|').pop()!)
}

/** 식으로 계산해도 다른 명령을 돌리거나 변수를 바꾸지 못하는 글 */
function safeExpression(x: string, c: BuiltinCall): boolean {
  if (x.includes('SUBST')) return c.inners.length > 0 && c.inners.every(countsOnly) && !x.includes('[')
  // 'A 꼴은 글자의 번호다
  if (/^['"]/.test(x)) return true
  if (/[$`]/.test(x) && x.includes('[')) return false
  if (CARRIER.test(x) || /(^|[^=!<>])=(?!=)|\+\+|--/.test(x)) return false
  // 남은 $ 는 고친 변수(${x#a} · $=x)다. $? · $# · $1 같은 것은 수이거나 빈 값이다
  return !/\$[A-Za-z_{=~^+]/.test(x.replace(PLAIN_VAR, ''))
}

/** 낱말 처음의 펼침이 - 로 시작하는 옵션을 만들 수 있는가 */
function mayBeOption(x: string, c: BuiltinCall): boolean {
  if (/^-(?:\$|SUBST|[{?*[])/.test(x) || x.startsWith('SUBST')) return true
  if (!x.startsWith('$')) return false
  if (CARRIER.test(x.replace(/[${}]/g, ' '))) return true
  const m = /^\$\{?([A-Za-z_]\w*)/.exec(x)
  if (!m) return !/^\$[?#$!\d]/.test(x)
  const list = c.loops.get(m[1]!) ?? []
  const plain = x.replace(new RegExp(PLAIN_VAR.source), '')
  if (plain === x) return list.length === 0 || list.some((v) => v.includes('-'))
  // 빈 변수 뒤의 글이 옵션이 된다 ($x-v)
  return list.some((v) => /^[-{]/.test(v)) || /^-v/.test(plain) || (plain !== '' && plain.startsWith('$') && mayBeOption(plain, c))
}

/** 서식의 자리마다 수를 받는가. 서식을 다 알 수 없으면 null */
function numericSlots(format: string, c: BuiltinCall): boolean[] | null {
  if (format.includes('SUBST') || CARRIER.test(format.replace(/[${}]/g, ' ')) && format.includes('$')) return null
  // %1$d 는 자리를 번호로 고른다 (변수로 읽기 전에 본다)
  if (/%\d+\$/.test(format)) return null
  let known = true
  const text = format.replace(PLAIN_VAR, (_m, a: string | undefined, b: string | undefined, at: number) => {
    const list = c.loops.get(a ?? b!) ?? []
    const open = /%[^A-Za-z%]*$/.test(format.slice(0, at))
    if (!list.every((v) => (open ? /^\d*$/.test(v) : !/[%{]/.test(v)))) known = false
    return ''
  })
  if (!known || /\$[A-Za-z_{=~^+]/.test(text)) return null
  const slots: boolean[] = []
  for (const m of text.matchAll(/%(?:%|([-+ #0'\d.*$]*)(?:[hlLjzt]*)([A-Za-z])?)/g)) {
    if (m[0] === '%%') continue
    if (m[1]!.includes('$')) return null
    for (const _star of m[1]!.matchAll(/\*/g)) slots.push(true)
    if (m[2]) slots.push(!/[sbqc]/.test(m[2]))
  }
  return slots
}

/** 따옴표 없이 변수만으로 된 낱말 */
const MAY_VANISH = /^(?:\$\w+|\$\{[^}]*\})+$/
function printfEvaluates(c: BuiltinCall): boolean {
  const from = c.args[0] === '--' ? 1 : 0
  const format = c.args[from]
  if (format === undefined) return false
  const mark = c.quoted[from] ?? ''
  const rest = c.args.slice(from + 1)
  if (from === 0) {
    // -v 이름: 첨자를 계산할 뿐 아니라 PATH · 반복 변수를 바꿔 뒤 명령의 판정을 틀리게 한다. 그래서 이름을 가리지 않고 막는다
    if (/^-v/.test(format) || BRACE.test(mark) || mark.includes('SUBST')) return true
    if (rest.length > 0 && mayBeOption(format, c)) return true
    // 값이 비면 낱말이 통째로 사라져 다음 낱말이 서식 · 옵션이 된다
    if (MAY_VANISH.test(mark) && printfEvaluates({ ...c, args: c.args.slice(1), quoted: c.quoted.slice(1) })) return true
  }
  const slots = numericSlots(format, c)
  if (slots && !slots.includes(true)) return false
  // 따옴표 없는 치환 · 중괄호는 낱말 여럿이 되고 빈 변수는 사라져 자리가 밀린다: 어느 자리든 수일 수 있다
  const shifted = c.quoted.slice(from + 1).some((q) => q.includes('SUBST') || BRACE.test(q) || MAY_VANISH.test(q))
  return rest.some((x, i) => (!slots || shifted || slots[i % slots.length]!) && !safeExpression(x, c))
}

const BINARY = /^(=|==|!=|=~|<|>|-(eq|ne|lt|le|gt|ge|nt|ot|ef|a|o))$/
function testEvaluates(c: BuiltinCall): boolean {
  if (c.quoted.some((q) => BRACE.test(q))) return true
  // 따옴표 없는 치환은 낱말 여럿이 되어 -v · -t 를 만들 수 있다
  if (c.quoted.some((q) => q.includes('SUBST')) && c.inners.some((t) => /(^|[\s'"])-[vt]|\\/.test(t))) return true
  return c.args.some((x, i) => {
    const next = c.args[i + 1]
    if (next === undefined || BINARY.test(next) || next === ')' || (next === ']' && i + 2 === c.args.length)) return false
    if (x === '-v' || x === '-t') return !safeExpression(next, c)
    // 값 두 개가 나란하면 앞의 것은 연산자다: 펼쳐서 -v 가 될 수 있으면 막는다
    const before = c.args[i - 1] ?? ''
    return (!BINARY.test(before) || /^-[ao]$/.test(before)) &&/^-?(\$|SUBST|[?*[])/.test(x)
  })
}

/** 내장 명령 prog 가 인자를 식으로 계산하다 안의 명령을 돌리거나 변수를 바꿀 수 있는가 */
export function builtinEvaluates(prog: string, c: BuiltinCall): boolean {
  if (prog === 'printf') return printfEvaluates(c)
  return (prog === 'test' || prog === '[') && testEvaluates(c)
}

/** 반복 변수의 낱말이 뒤에서 식으로 계산되면 명령을 돌리는가: $이름[변수] 처럼 이름만 적어도 값이 계산된다 */
export const loopWordEvaluates = (x: string): boolean => x.includes('`') || (x.includes('[') && CARRIER.test(x))

const SUBSCRIPT =new RegExp(String.raw`\$\w+\[[^\]]*(?:[$\x60]|SUBST|(?<!\w)${CARRIES}(?!\w))`)
/** zsh 는 $이름[첨자] 의 첨자도 식으로 계산한다: 첨자에 치환 · 변수가 들었는가 (flat = 치환을 자리표로 바꾸고 작은따옴표 안을 가린 글) */
export const subscriptEvaluates = (flat: string): boolean => SUBSCRIPT.test(flat)
