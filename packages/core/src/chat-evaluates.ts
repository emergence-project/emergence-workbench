/**
 * 셸 내장 명령이 인자의 글을 식으로 다시 계산하는 꼴 (12/26). 상태만 보는 명령의 판정(chat-readonly.ts)이 쓴다.
 * zsh 의 printf 는 수를 받는 자리(%d · %f · 너비 *)와 -v 의 이름을, test · [ 는 -v · -t 의 값을 산술식으로 계산하고, 그 식의 첨자 [ … ] 안에 든
 * 치환을 돌린다. 따옴표로 싸도 그렇다. 글자 자리(%s · %b · %q · %c)는 계산하지 않는다. test 의 수 비교(-eq …)는 zsh · bash 에서 계산하지 않지만
 * ksh 는 계산하므로 수 자리와 같게 다룬다.
 * 값을 미루어 알려 하지 않는다 (12/26 검토: 치환의 출력 · 반복 변수의 값을 미루는 규칙마다 새는 꼴이 나왔다).
 * 수를 계산하는 자리가 있는 명령은 인자가 모두 글자 그대로이고 그 자리가 수 글자일 때만 안전하다.
 * 경로로 적은 프로그램(/usr/bin/printf · /bin/test)은 셸이 아니라 계산하지 않으니 여기서 보지 않는다
 */
import { bare, unmask, words } from './chat-shell.js'

/** 인자 하나. text = 따옴표를 벗긴 글, live = 거기서 작은따옴표 안의 $ ` 를 가린 글, mark = 따옴표 안의 글자를 모두 _ 로 가린 글 */
interface Word { text: string; live: string; mark: string }

/** 변수나 치환이 있는가 (SUBST = 치환의 자리표) */
const EXPANDS = /[$`]|SUBST/
/** 셸이 낱말을 여럿으로 늘릴 수 있는 글자가 따옴표 밖에 있는가 (파일 무늬 · 중괄호) */
const spreads = (w: Word) => /[*?[\]{}]/.test(w.mark)
/** 적힌 글자 그대로인 낱말 */
const literal = (w: Word) => !EXPANDS.test(w.live) && !spreads(w)
const number = (w: Word) => literal(w) && /^[-+]?(?:0[xX][\da-fA-F]+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)$/.test(w.text)
/**
 * 따옴표 안에서 늘 낱말 하나인 변수: 이름만 적은 $이름 · ${이름} · $1 과 $? · $#. 뒤에 [ 나 :글자 가 오면 zsh 가 첨자 · 고침으로 읽는다.
 * "$=x" · "$@" 는 따옴표 안에서도 여럿이 된다. 그런 꼴은 적지 않고 모두 모르는 꼴로 둔다
 */
const PLAIN_VAR = /\$(?:\w+(?!\w)|\{\w+\}|[?#](?!\w))(?!\[|:[A-Za-z&])/g
/** 늘 낱말 하나인가: 변수 · 치환은 모두 따옴표 안에 있고($? · $# 는 수라 밖에 있어도 된다), 변수는 아는 꼴이다 */
const oneWord = (w: Word) => /^\$[?#]$/.test(w.mark) || (!EXPANDS.test(w.mark) && !spreads(w) && !w.live.replace(PLAIN_VAR, '').includes('$'))

/** 아는 서식: 보통 글자, 역슬래시는 \n · \t · \\ 만(\u0025 는 % 가 된다), 자리는 %% 와 너비를 수로 적은 %s · 수 자리만 */
const FORMAT = /^(?:[^%\\]|\\[nt\\]|%%|%[-+ 0]*\d*(?:\.\d+)?[sdiuxXofFeEgG])*$/
/** 아는 서식의 자리마다 수를 받는가. 모르는 서식이면 null */
const slotsOf = (format: string): boolean[] | null => (FORMAT.test(format)
  ? [...format.matchAll(/%[^a-zA-Z%]*([a-zA-Z%])/g)].filter((m) => m[1] !== '%').map((m) => m[1] !== 's') : null)

function printfSafe(all: Word[]): boolean {
  const from = all[0] && literal(all[0]) && all[0].text === '--' ? 1 : 0
  const format = all[from]
  if (!format) return true
  const rest = all.slice(from + 1)
  // 값을 모르는 서식은 한 낱말이고 받는 인자가 없을 때만: 옵션이 되거나 수 자리를 만들 수 있다
  if (!literal(format)) return rest.length === 0 && oneWord(format)
  // -v 이름: 첨자를 계산할 뿐 아니라 PATH · 반복 변수를 바꿔 뒤 명령의 판정을 틀리게 한다. 그래서 이름을 가리지 않는다
  // zsh 는 -: 도 옵션으로 읽는다 (-:v 는 -v 이고, -: 뒤의 낱말이 서식이 된다)
  if (from === 0 && /^-[v:]/.test(format.text)) return false
  if (!rest.length) return true
  const slots = slotsOf(format.text)
  if (!slots) return false
  return !slots.includes(true) || rest.every((w, i) => (slots[i % slots.length] ? number(w) : literal(w)))
}

const COMPARE = /^-(?:eq|ne|lt|le|gt|ge)$/
const BINARY = /^(?:=|==|!=|=~|<|>|-(?:eq|ne|lt|le|gt|ge|nt|ot|ef))$/
/**
 * test 의 문법을 차례로 읽는다: 연산자는 모두 글자 그대로이고 낱말은 늘 하나여야 한다. 그러면 값을 모르는 낱말의 다음은 늘 글자 그대로의
 * 연산자이거나 끝이라, 그 값이 -v 여도 다음 낱말을 식으로 계산하지 못한다
 */
function testSafe(w: Word[]): boolean {
  if (!w.length) return true
  const op = (i: number) => (w[i] && literal(w[i]!) ? w[i]!.text : '')
  if (!w.every(oneWord) || (w.some((_, i) => COMPARE.test(op(i))) && !w.every(literal))) return false
  // 세 낱말짜리 비교는 앞이 -v 여도 비교다 ([ -v = a ])
  if (w.length === 3 && w.every(literal) && BINARY.test(op(1)) && !COMPARE.test(op(1))) return true
  const operand = (i: number) => i < w.length && !/^-[vt]$/.test(op(i))
  let i = 0
  let depth = 0
  for (;;) {
    while (op(i) === '!' || op(i) === '(') { if (op(i) === '(') depth++; i++ }
    if (/^-[A-Za-z]$/.test(op(i)) && i + 1 < w.length && !(BINARY.test(op(i + 1)) && i + 2 < w.length)) {
      if (op(i) === '-v' ? !/^[A-Za-z]\w*$/.test(op(i + 1)) : op(i) === '-t' ? !/^\d+$/.test(op(i + 1)) : !operand(i + 1)) return false
      i += 2
    } else {
      if (!operand(i)) return false
      i++
      if (BINARY.test(op(i))) {
        if (!operand(i + 1) || (COMPARE.test(op(i)) && !(number(w[i - 1]!) && number(w[i + 1]!)))) return false
        i += 2
      }
    }
    while (depth > 0 && op(i) === ')') { depth--; i++ }
    if (i >= w.length) return depth === 0
    if (!/^-[ao]$/.test(op(i))) return false
    i++
  }
}

/**
 * 조각 seg 가 printf · test · [ 이면 인자를 식으로 계산하지 않는다고 아는가. 다른 명령이면 늘 그렇다. harmless = 파일로 쓰지 않는 돌려보내기.
 * 돌려보내기는 어디에나 끼어 낱말의 차례를 바꾼다. 그래서 낱말에서 완전히 빼고 명령을 찾고, 입력 돌려보내기가 있는 printf · test · [ 는 받지 않는다.
 * 이것만으로는 다 막지 못한다: 파일 이름이 아닌 입력 돌려보내기와 명령 이름 앞에 다른 낱말이 있는 줄은 부르는 쪽(stateOnlyCommand)이 막는다
 */
export function builtinSafe(seg: string, harmless: RegExp): boolean {
  let text = seg
  let plain = bare(seg)
  // 따옴표 밖의 것만 같은 길이의 빈칸으로 바꾼다 (bare 는 글의 길이를 지킨다)
  const blank = (re: RegExp) => {
    for (const m of plain.matchAll(re)) text = text.slice(0, m.index) + ' '.repeat(m[0].length) + text.slice(m.index + m[0].length)
    plain = plain.replace(re, (m) => ' '.repeat(m.length))
  }
  blank(harmless)
  const input = plain.includes('<')
  // (?<!\d): 긴 숫자의 자리마다 다시 찾지 않는다 (되짚으면 글 길이의 제곱만큼 걸린다)
  blank(/(?<!\d)\d*<\s*[^\s<>]+/g)
  const marks = words(plain)
  const all = words(text).map((x, i): Word => ({ text: unmask(x), live: x, mark: marks[i] ?? x }))
  if (all[0]?.text === 'do') all.shift()
  const prog = all[0]?.text
  const args = all.slice(1)
  if (prog !== 'printf' && prog !== 'test' && prog !== '[') return true
  // words 는 셸이 나누지 않는 빈칸(\r · 전각 빈칸)에서도 나눈다: 따옴표 밖에 그런 글자가 있으면 어느 인자가 어느 자리인지 어긋난다 (12/27)
  if (input || /[^\S \t\n]/.test(plain)) return false
  if (!args.length) return true
  if (prog === 'printf') return printfSafe(args)
  if (prog === 'test') return testSafe(args)
  return args.at(-1)!.text === ']' && testSafe(args.slice(0, -1))
}

/** zsh 가 특별히 쓰는 소문자 이름: 대문자 이름과 묶인 것(path = PATH)과 zsh 모듈의 것 */
const SHELL_NAMES = new Set(`aliases argv builtins cdpath commands dirstack errnos fignore fpath funcfiletrace funcsourcetrace funcstack functions functrace galiases histchars history
  historywords jobdirs jobstates jobtexts keymaps langinfo mailpath manpath mapfile modules nameddirs options parameters patchars path pipestatus prompt psvar reswords saliases signals
  status sysparams termcap terminfo userdirs usergroups watch widgets`.split(/\s+/))
/**
 * 반복 변수로 써도 뒤 명령을 바꾸지 않는 이름: 소문자로 시작하는 이름과 한 글자 대문자. 대문자 이름은 셸(PATH · IFS)이나
 * 다른 프로그램(GIT_EXTERNAL_DIFF)이 읽는 것일 수 있다
 */
export const loopNameSafe = (name: string): boolean =>
  /^(?:[a-z]\w*|[A-Z])$/.test(name) && !SHELL_NAMES.has(name) && !/^(?:dis_|zsh_|zle_|p?npm_config_)|_proxy$|^module_path$|^functions_source$/.test(name)

/** 계산해도 되는 첨자: 수 · 쉼표 · @ * 만. 이름은 한 글자라도 그 값을 식으로 계산한다 */
const PLAIN_SUBSCRIPT = /^\[[\d ,+*@^.-]+\]/
/** zsh 는 $이름[첨자] 의 첨자도 식으로 계산한다: 정해진 첨자가 아닌 것이 있는가 (flat = 치환을 자리표로 바꾸고 작은따옴표 안을 가린 글) */
export function subscriptEvaluates(flat: string): boolean {
  for (const m of flat.matchAll(/\$[=~^+#]*(?:\w+|[@*?!$#-])(?::[A-Za-z]+)*(?=\[)/g)) {
    let rest = flat.slice(m.index + m[0].length)
    while (rest.startsWith('[')) {
      const ok = PLAIN_SUBSCRIPT.exec(rest)
      if (!ok) return true
      rest = rest.slice(ok[0].length)
    }
  }
  return false
}
