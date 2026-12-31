/**
 * xargs 가 돌리는 명령 읽기 (chat-auto.ts 에서 나눴다, 명세 57: 파일 크기 한도).
 */
import { leading } from './chat-lead.js'
import { unmask } from './chat-shell.js'
import { VAR_PROGS, XARGS_WORD } from './chat-vars.js'

/**
 * xargs 뒤의 명령: 값을 받는 옵션(-n 1 · -I {} · -J % · -P 4 …)의 값은 건너뛴다.
 * long: 값이 꼭 있는 긴 옵션(--max-args 1 · --max-procs 4 …)과 묶어 쓴 짧은 옵션의 끝 글자(-0n 1 · -0I {})도 값을 받는 것으로 읽는다.
 * GNU 는 그렇게 읽고 BSD 는 긴 옵션이 없다: 두 읽기를 다 보고 무거운 쪽을 쓴다 (다섯째 검토)
 */
const XARGS_LONG_VALUE = /^--(max-args|max-procs|arg-file|delimiter|max-chars|process-slot-var)$/
function xargsCommand(args: string[], long = false): string[] {
  let i = 0
  while (i < args.length && args[i]!.startsWith('-')) i += /^-[nIPLsdEaJRS]$/.test(args[i]!) || (long && (XARGS_LONG_VALUE.test(args[i]!) || /^-[0rtpx]+[nIPLsdEaJRS]$/.test(args[i]!))) ? 2 : 1
  return args.slice(i)
}
/** xargs 뒤의 명령을 두 읽기로 (같으면 하나) */
export function xargsCommands(args: string[]): string[][] {
  const a = xargsCommand(args), b = xargsCommand(args, true)
  return a.length === b.length ? [a] : [a, b]
}

/** 읽는 프로그램이지만 옵션 하나로 파일을 쓰는 것: sort -o · tree -o · yq -i. 붙는 낱말이 옵션이 될 수 있는 자리(낱말 맨 앞 · - 뒤)일 때만 모른다 */
const WRITE_OPTS = /^(sort|tree|yq)$/
/** 둘째 이름이 쓸 파일인 것: uniq · xxd · pdftotext. xargs 가 낱말을 여럿 붙일 때만 모른다 (-I 의 자리는 한 낱말이라 이름의 수가 적힌 대로다: xargs -I{} pdftotext {} -) */
const WRITE_NAMES = /^(uniq|xxd|pdftotext)$/
/** 읽는 프로그램이지만 옵션 하나로 다른 명령을 돌리는 것: rg --pre · ag --pager (echo --pre=rm a.md | xargs rg x). less · file 은 아직 읽기로 둔다 (소개 「명령 검사」).
 * 앞에 -- 가 있어도 풀지 않는다: 주석 속의 -- 나, 우리가 모르는 -rI{} 꼴이 -- 앞에 넣는 낱말을 놓친다 (12/31 독립 검토) */
const RUN_OPTS = /^(rg|ag)$/
/** xargs 가 붙이는 낱말로 파일을 쓰거나 명령을 돌릴 수 있는 읽는 프로그램인가 (chat-known.ts 도 쓴다) */
export const xargsWrites = (prog: string): boolean => WRITE_OPTS.test(prog) || WRITE_NAMES.test(prog) || RUN_OPTS.test(prog)

/**
 * awk 에서 붙는 낱말이 코드가 되는가 (12/29): 프로그램 글의 자리나 그 앞의 옵션 자리에 올 때다 (echo x | xargs awk).
 * 글자로 적은 프로그램 뒤에 붙는 낱말은 파일 이름이라 아니다 (ls | xargs awk '{print $1}'). -F · -v 의 값도 아니다.
 * several: BSD 의 -J 는 그 자리에 낱말을 여럿 넣는다. 값 자리에 넣은 둘째 낱말이 코드가 된다 (xargs -J % awk -F % '{print}')
 */
function awkCode(args: string[], several: boolean): boolean {
  let i = 0
  for (; i < args.length && /^-[Fv]/.test(args[i]!); i++) if (args[i]!.length === 2) i++
  if (args[i] === '--') i++
  // -f · 모르는 옵션 뒤에서는 어디가 코드인지 세지 않는다
  return (args[i]?.startsWith('-') ? args : args.slice(several ? 0 : i, i + 1)).some((x) => x.includes(XARGS_WORD))
}

/**
 * xargs 가 돌리는 명령에 표준 입력의 낱말이 들어갈 자리를 자리표(XARGS_WORD)로 채운 것 (명세 57).
 * -I · -J · -i · --replace 로 자리를 글자로 정했으면 그 자리만, 아니면 끝에 붙인다. 앞말을 뗀 프로그램이 VAR_PROGS(git · find · fd · sed)이거나
 * 자리표가 프로그램 자리에 오면(xargs env · xargs command), 또는 붙는 낱말로 파일을 쓸 수 있으면(xargsWrites: echo -o n.md a.md | xargs sort) · awk 의 코드가 되면(awkCode) 채운 것을, 그 밖에는 안쪽 명령을 그대로 준다 (옵션 하나로 하는 일이 바뀌는 프로그램만 본다)
 *
 * live: 가림(maskLiteral)을 풀기 전의 args. 주면 자리와 프로그램은 args 로 정하고, 바뀌지 않은 낱말만 가린 채로 돌려준다:
 * 작은따옴표 안의 $ 는 변수가 아니다 (ls | xargs awk '{print $1}', 12/30). 치환이 든 낱말은 전처럼 푼 글로 준다: 셸이 펼치는 낱말이라 바꿀 까닭이 없다
 */
export function xargsInner(args: string[], long = false, live = args): string[] {
  const inner = xargsCommand(args, long)
  if (!inner.length) return inner
  const kept = live.slice(args.length - inner.length)
  // 자리 글자를 자리표와 똑같이 적으면(-I '$__xargs_input') 바뀐 낱말이 그대로로 보인다: 자리표가 든 낱말은 늘 푼 글로 (독립 검토)
  const keep = (x: string, i: number) => (x === inner[i] && !x.includes('SUBST') && !x.includes(XARGS_WORD) ? kept[i]! : x)
  const head = args.slice(0, args.length - inner.length)
  let repl: string | undefined
  let bsd = false
  // GNU 는 -I 뒤에 온 -n 2 · -L · -l 이 -I 를 풀어 낱말을 끝에 붙인다 (xargs -I{} -n2 sort, -n 1 은 풀지 않는다): 두 읽기를 다 채운다
  let undone = false
  for (let i = 0; i < head.length; i++) {
    const a = head[i]!
    if (/^(-[0rtpx]*[IJi]|--replace)/.test(a)) undone = false
    else if (/^(-[0rtpx]*[Ll]|--max-l)/.test(a)) undone = true
    // 긴 옵션은 줄여 써도 받는다 (--max-a=2 · --max-l=1)
    else { const n = /^(?:-[0rtpx]*n|--max-a[a-z]*)=?(.*)$/.exec(a); if (n && (n[1] || head[i + 1]) !== '1') undone = true }
    // 값을 받는 옵션의 값은 건너뛴다: xargs -E -Izzz 의 -Izzz 는 -E 의 값이다 (넷째 검토)
    if (a === '-I' || a === '-J' || (long && /^-[0rtpx]+[IJ]$/.test(a))) { repl = head[i + 1]; bsd = a.endsWith('J'); i++ }
    else if (/^-[nPLsdEaRS]$/.test(a) || (long && (XARGS_LONG_VALUE.test(a) || /^-[0rtpx]+[nPLsdEaRS]$/.test(a)))) i++
    else if (/^-[IJ]./.test(a)) { repl = a.slice(2); bsd = a[1] === 'J' }
    else if (a === '-i' || a === '--replace') repl = '{}'
    else if (/^(-i|--replace=)./.test(a)) repl = a.replace(/^(-i|--replace=)/, '')
  }
  // -I 가 없으면 xargs 는 낱말을 여럿 붙인다: 둘을 붙여 둘째가 값 자리를 벗어나게 한다 (find . -name 뒤의 둘째 낱말은 조건 자리, 셋째 검토)
  // BSD 의 -J 는 자리 글자와 똑같은 낱말이 명령에 없으면 끝에 붙인다 (다섯째 검토)
  const spot = (x: string) => !!repl && (bsd ? x === repl : x.includes(repl))
  const placed = inner.some(spot)
  const put = inner.map((x) => (repl && spot(x) ? x.split(repl).join(XARGS_WORD) : x))
  const filled = repl && (placed || !bsd) && !undone ? put : [...put, XARGS_WORD, XARGS_WORD]
  // 프로그램은 돌려줄 낱말(가린 채)에서 고른다: 받는 쪽(wordsWhy)과 다르게 고르면 find ')' -delete 의 붙는 낱말을 놓친다 (독립 검토)
  const rest = leading(filled.map(keep)).rest.map(unmask)
  const prog = (rest[0] ?? '').split('/').pop()!
  // 안쪽이 다시 xargs 면 붙는 낱말이 그 xargs 가 돌릴 명령이 될 수 있다 (xargs xargs · xargs -I{} xargs {}, 명세 57 검토): 프로그램 자리를 모른다
  if (prog === 'xargs') return [XARGS_WORD]
  // BSD 의 -J 는 그 자리에 낱말을 모두 넣는다: 한 낱말이 아니다
  const asOption = () => rest.some((x) => x.includes(XARGS_WORD) && (x.startsWith('-') || x.startsWith(XARGS_WORD)))
  const writes = WRITE_OPTS.test(prog) || RUN_OPTS.test(prog) ? asOption() : WRITE_NAMES.test(prog) && (!repl || bsd || undone)
  // 자리 글자가 프로그램 이름의 일부여도 프로그램을 모른다 (GNU 는 이름 속도 바꾸고 BSD 는 이름을 두고 인자만 바꾼다)
  return rest[0]?.includes(XARGS_WORD) || VAR_PROGS.test(prog) || writes || (/^g?awk$/.test(prog) && awkCode(rest.slice(1), bsd)) ? filled.map(keep) : inner.map(keep)
}
