/**
 * 셸 내장 명령이 인자의 글을 식으로 다시 계산하는 꼴 (12/26). 상태만 보는 명령의 판정(chat-readonly.ts)이 쓴다.
 * zsh 의 printf 는 수를 받는 자리(%d · %f · 너비 *)와 -v 의 이름을, test · [ 는 -v · -t 의 값을 산술식으로 계산하고, 그 식의 첨자 [ … ] 안에 든
 * 치환을 돌린다. 따옴표로 싸도 그렇다. 글자 자리(%s · %b · %q · %c)와 test 의 비교(-eq …)는 zsh · bash 에서 계산하지 않는다.
 * 막을 꼴이 아니라 안전하다고 아는 꼴을 적는다 (12/26 검토: 막을 꼴을 적는 방식은 새 꼴이 계속 나왔다). 모르는 꼴은 상태만 보는 명령이 아니다.
 * 경로로 적은 프로그램(/usr/bin/printf · /bin/test)은 셸이 아니라 계산하지 않으니 여기서 보지 않는다
 */
import { bare, unmask, words } from './chat-shell.js'

/** 인자 하나. text = 따옴표를 벗긴 글, live = 거기서 작은따옴표 안의 $ ` 를 가린 글, mark = 따옴표 안의 글자를 모두 _ 로 가린 글, inners = 낱말에 든 치환 안의 글 */
interface Word { text: string; live: string; mark: string; inners: string[] }
/** loops = 반복 변수가 받는 낱말들 */
interface Values { loops: Map<string, string[]> }
/** 글에 든 치환 자리표의 수 */
export const substCount = (text: string): number => text.split('SUBST').length - 1

const live = (w: Word) => /[$`]|SUBST/.test(w.live)
/** 셸이 낱말을 여럿으로 늘릴 수 있는 글자가 따옴표 밖에 있는가 (파일 무늬 · 중괄호) */
const spreads = (w: Word) => /[*?[\]{}]/.test(w.mark.replace(/\$(?:\{\w+\}|\?)/g, ''))
/** 적힌 글자 그대로인 낱말 */
const literal = (w: Word) => !live(w) && !spreads(w)

/** 수 하나만 내놓는다고 아는 명령. wc 의 파일은 돌려보내기로 받은 것만이라 이름이 옵션이 되지 않는다 */
const ONE_NUMBER = /^(?:wc -[lcmw](?: ?< ?(?:'[^']*'|"[^"]*"|[\w./~${}-]+))?|date ["']?\+%[sYmdHMS]["']?|id -u|nproc)$/
/** 옵션이 아니라고 아는 낱말: 따옴표 하나로 쌌거나 싸지 않은 글자 그대로의 글, 또는 "$반복변수" */
const KNOWN = String.raw`(?:'(?:[^'-][^']*)?'|"(?:[^"$-][^"$]*)?"|[\w./][\w./:=,+@%-]*|"\$(?:\w+|\{\w+\})")`
/** 찾을 말과 파일 하나까지: 파일이 둘이면 이름도 낸다 */
const GREP_COUNT = new RegExp(String.raw`^grep -[iEFvwx]*c[iEFvwx]* ${KNOWN}(?: ${KNOWN})?$`)
/** 출력이 수 하나뿐인가. 반복 변수는 받는 낱말의 첫 글자가 정해져 있을 때만: * 는 -r 이라는 파일로도 펼쳐진다 */
const countsOnly = (stage: string, v: Values): boolean => ONE_NUMBER.test(stage) || (GREP_COUNT.test(stage)
  && [...stage.replace(/'[^']*'/g, '').matchAll(/\$\{?(\w+)/g)].every((m) => !!v.loops.get(m[1]!)?.every((x) => /^[\w./]/.test(x))))
/** 한 낱말만 내놓는다고 아는 명령 (브랜치 이름에는 빈칸이 들 수 없다) */
const ONE_WORD = /^(?:git branch --show-current|git rev-parse (?:--(?:short|abbrev-ref) )?HEAD|uname(?: -[smr])?|whoami)$/
/** 파이프의 마지막 명령. 이음 · 묶음 · 주석 · 역슬래시가 있으면 읽지 않는다 */
function lastStage(inner: string): string | null {
  const text = inner.replace(/2>\s*\/dev\/null/g, ' ')
  const plain = bare(text)
  if (/[`\\]|\$\(/.test(text) || /[;&\n#()]|\|\|/.test(plain)) return null
  const stages: string[] = []
  let at = 0
  for (const m of plain.matchAll(/\|/g)) { stages.push(text.slice(at, m.index)); at = m.index + 1 }
  stages.push(text.slice(at))
  // 빈칸을 지우는 tr 은 수를 바꾸지 않는다
  while (stages.length > 1 && /^\s*tr -d (?:' '|" "|'\[:space:\]')\s*$/.test(stages.at(-1)!)) stages.pop()
  return stages.at(-1)!.trim().replace(/[ \t]+/g, ' ')
}
/** 낱말에 든 치환이 모두 수 하나(orWord 면 한 낱말도)만 내놓는가 */
const outputs = (w: Word, v: Values, orWord = false) => w.inners.length > 0 && w.inners.every((t) => { const s = lastStage(t); return s !== null && (countsOnly(s, v) || (orWord && ONE_WORD.test(s))) })

/** 변수 하나만 적은 낱말이면 그 반복 변수가 받는 낱말들. 셸이 스스로 바꾸는 이름(_ · PWD …)은 아니다 */
function loopValues(w: Word, v: Values): string[] | undefined {
  const m = /^\$(?:([a-z]\w*)|\{([a-z]\w*)\})$/.exec(w.live)
  return m ? v.loops.get((m[1] ?? m[2])!) : undefined
}

/** 늘 낱말 하나인가 (따옴표로 쌌거나, 글자 그대로이거나, 단순한 반복 변수) */
function oneWord(w: Word, v: Values): boolean {
  // "$@" · "$*" · $이름[첨자] 는 따옴표 안에서도 여럿이거나 없을 수 있다
  if (/\$\{?[@*]|\$[^\s\w{]*\w+\[/.test(w.live) || spreads(w)) return false
  if (!/[$`]|SUBST/.test(w.mark)) return true
  if (w.mark === 'SUBST') return outputs(w, v)
  return /^\$[?#$]$/.test(w.mark) || !!loopValues(w, v)?.every((x) => /^[\w./:@%+-]+$/.test(x))
}

const NUMBER = /^[-+]?(?:0[xX][\da-fA-F]+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)$/
/** 수라고 아는 낱말: 수 글자, 글자의 번호('A), $? · $# · $$, 수만 도는 반복 변수, 수만 내놓는 치환 */
function numeric(w: Word, v: Values): boolean {
  if (!live(w)) return NUMBER.test(w.text) || /^['"][^\0]$/u.test(w.text)
  if (w.live === 'SUBST') return outputs(w, v)
  return /^\$[?#$]$/.test(w.live) || !!loopValues(w, v)?.every((x) => NUMBER.test(x) || /^\{\d+\.\.\d+\}$/.test(x))
}

/** 서식의 자리마다 수를 받는가. 정해진 꼴이 아닌 % 가 있으면 null (%1$d · %\144 …) */
function slotsOf(format: string): boolean[] | null {
  const slots: boolean[] = []
  for (const part of format.replace(/%%/g, '').split('%').slice(1)) {
    const m = /^[-+ #0']*(\*|\d+)?(?:\.(\*|\d*))?(?:hh|h|ll|l|L|j|z|t)?([A-Za-z])/.exec(part)
    if (!m) return null
    if (m[1] === '*') slots.push(true)
    if (m[2] === '*') slots.push(true)
    slots.push(!/[sbqc]/.test(m[3]!))
  }
  return slots
}

function printfSafe(all: Word[], v: Values): boolean {
  const from = all[0] && literal(all[0]) && all[0].text === '--' ? 1 : 0
  const format = all[from]
  if (!format) return true
  const rest = all.slice(from + 1)
  // 값을 모르는 서식은 따옴표로 싼 한 낱말이고 받는 인자가 없을 때만: 옵션이 되거나 수 자리를 만들 수 있다
  if (!literal(format)) return rest.length === 0 && oneWord(format, v)
  // -v 이름: 첨자를 계산할 뿐 아니라 PATH · 반복 변수를 바꿔 뒤 명령의 판정을 틀리게 한다. 그래서 이름을 가리지 않는다
  if (from === 0 && format.text.startsWith('-v')) return false
  if (!rest.length) return true
  const slots = slotsOf(format.text)
  if (!slots) return rest.every((w) => oneWord(w, v) && numeric(w, v))
  if (!slots.includes(true)) return true
  // 낱말 수를 알아야 어느 인자가 수 자리에 오는지 안다
  return rest.every((w, i) => oneWord(w, v) && (!slots[i % slots.length]! || numeric(w, v)))
}

const BINARY = /^(?:=|==|!=|=~|<|>|-(?:eq|ne|lt|le|gt|ge|nt|ot|ef))$/
/**
 * test 의 문법을 차례로 읽는다: 연산자는 모두 글자 그대로여야 한다. 그러면 값을 모르는 낱말의 다음은 늘 글자 그대로의 연산자이거나 끝이라,
 * 그 낱말이 -v 로 펼쳐지거나 비어서 사라져도 다음 낱말을 식으로 계산하지 못한다
 */
function testSafe(w: Word[], v: Values): boolean {
  const op = (i: number) => (w[i] && literal(w[i]!) ? w[i]!.text : undefined)
  const evaluates = (x: string | undefined) => x === '-v' || x === '-t'
  const operand = (i: number): boolean => {
    const x = w[i]
    if (!x || evaluates(op(i))) return false
    if (x.mark === 'SUBST') return outputs(x, v, true)
    // 따옴표 없는 변수는 비면 사라질 뿐 늘어나지 않는다 ($@ · 첨자 · 무늬는 oneWord 가 뺀다)
    return oneWord(x, v) || (/^[^$`]*(?:\$(?:[A-Za-z]\w*|\d|\{\w+\}|[?#$])[^$`]*)+$/.test(x.mark) && !x.mark.includes('SUBST') && !spreads(x) && !/\$\w+\[/.test(x.live))
  }
  // 세 낱말짜리 비교는 앞이 -v 여도 비교다 ([ -v = a ])
  if (w.length === 3 && w.every(literal) && BINARY.test(op(1)!)) return true
  let i = 0
  let depth = 0
  if (!w.length) return true
  for (;;) {
    while (op(i) === '!' || op(i) === '(') { if (op(i) === '(') depth++; i++ }
    const o = op(i)
    if (o !== undefined && /^-[A-Za-z]$/.test(o) && i + 1 < w.length && !(BINARY.test(op(i + 1) ?? '') && i + 2 < w.length)) {
      const next = w[i + 1]!
      if (o === '-v' ? !(literal(next) && /^[A-Za-z]\w*$/.test(next.text)) : o === '-t' ? !(literal(next) && /^\d+$/.test(next.text)) : !operand(i + 1)) return false
      i += 2
    } else {
      if (!operand(i)) return false
      i++
      if (BINARY.test(op(i) ?? '')) { if (!operand(i + 1)) return false; i += 2 }
    }
    while (depth > 0 && op(i) === ')') { depth--; i++ }
    if (i >= w.length) return depth === 0
    if (!/^-[ao]$/.test(op(i) ?? '')) return false
    i++
  }
}

/**
 * 조각 text 의 내장 명령 prog 가 인자를 식으로 계산하지 않는다고 아는가 (count = 인자 수: 조각 끝에서부터 센다). printf · test · [ 가 아니면 늘 그렇다.
 * inners = 그 조각에 든 치환 안의 글 (차례대로). 줄에 자리표와 같은 글자가 있어 짝을 모르면 null 이고, 안전한지 모른다
 */
export function builtinSafe(prog: string, text: string, count: number, inners: string[] | null, v: Values): boolean {
  if (prog !== 'printf' && prog !== 'test' && prog !== '[') return true
  if (!inners) return false
  if (!count) return true
  const marks = words(bare(text)).slice(-count)
  const lives = words(text).slice(-count)
  if (lives.reduce((n, x) => n + substCount(x), 0) !== inners.length) return false
  let at = 0
  const args = lives.map((x, i): Word => ({ text: unmask(x), live: x, mark: marks[i] ?? x, inners: inners.slice(at, (at += substCount(x))) }))
  if (prog === 'printf') return printfSafe(args, v)
  if (prog === 'test') return testSafe(args, v)
  return args.at(-1)!.text === ']' && testSafe(args.slice(0, -1), v)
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

/** 앞 명령의 글이나 명령 줄 자체를 담는 변수: 값에 무엇이든 들 수 있다 */
const CARRIER = /(?<!\w)(?:_|ZSH_\w+)(?!\w)/
/** 반복 변수의 낱말이 뒤에서 식으로 계산되면 명령을 돌리는가: $이름[변수] 처럼 이름만 적어도 값이 계산된다 */
export const loopWordEvaluates = (x: string): boolean => x.includes('`') || (x.includes('[') && CARRIER.test(x))

/** 계산해도 되는 첨자: 수 · 쉼표 · @ * 와 한 글자 범위("$x[a-z]" 같은 무늬 글) */
const PLAIN_SUBSCRIPT = /^\[(?:[A-Za-z]-[A-Za-z]|[\d ,+*@^.-])+\]/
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
