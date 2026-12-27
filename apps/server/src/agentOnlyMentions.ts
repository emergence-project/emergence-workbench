/**
 * 앱이 맡는 명령(agentPolicy.ts APP_OWNED)의 낱말이 줄에 있어도, 그 일을 실행하지 않는 것이 분명한 줄인가 (12/26, 순수 함수).
 * 막을 꼴을 적지 않고 풀 꼴만 적은 닫힌 목록이다. 읽지 못한 줄은 분명하지 않은 것이라 풀지 않는다:
 * 로컬 원격으로 올리기(git push . …)처럼 로그인 없이 되는 일이 있어, 격리가 로그인 정보를 가리는 것은 푸는 근거가 되지 못한다.
 */
import { shellSegments, shellWords, stateOnlyCommand } from '@rw/core'

/**
 * 글을 적어 하는 커밋 하나뿐인 줄 (앞에 git add 하나까지). 커밋 글은 셸이 아무것도 펼치지 않는 따옴표 안에만 둔다:
 * 큰따옴표 안의 $ · ` · \ · ! 와, 따옴표 뒤에 바로 붙은 글은 받지 않는다. 따옴표 밖의 줄바꿈도 받지 않는다
 */
const PLAIN_COMMIT = /^[ \t]*(?:git[ \t]+add(?:[ \t]+(?:-A|-u|--all|[\w./][\w./-]*))+[ \t]*&&[ \t]*)?git[ \t]+commit(?:[ \t]+(?:-q|-a|--quiet|--all|-(?:q|a)?m[ \t]+(?:'[^']*'|"[^"$`\\!]*")))+[ \t]*$/

/**
 * 풀어 주는 줄에 올 수 있는 프로그램: 따로 도는 프로그램과, 인자를 글자로만 쓰는 내장 명령(echo · cd · pwd)뿐이다.
 * printf · test · [ 는 넣지 않는다. zsh 에서 printf -v · printf '%d' · test -v 는 인자를 수식으로 다시 읽으며, 따옴표나 \ 로 가린
 * 'path[$(명령)]' 의 명령을 돌린다. 글자를 쪼개는 꼴이 많아 글로는 막지 못하므로 이름으로 가린다
 */
const PROGRAMS = new Set(['grep', 'egrep', 'fgrep', 'rg', 'cat', 'head', 'tail', 'wc', 'ls', 'find', 'sort', 'uniq', 'cut', 'tr', 'nl', 'diff', 'jq', 'echo', 'cd', 'pwd'])
/**
 * $ · 백틱 · 줄 잇기 · 주석: 안에 다른 명령이 있거나, 낱말이 두 줄로 쪼개지거나, 주석 안의 따옴표가 다음 줄을 가려 줄의 프로그램을 다 볼 수 없다.
 * $ 는 뒤에 무엇이 오든, 따옴표 안이어도 받지 않는다: 떨어져 적힌 글이 zsh 의 첨자($이름[…]) 안에서 이어져 명령이 되는 꼴이 있다 (12/27 검토)
 * 여는 중괄호도 그렇다: 펼치면 아래에서 보지 못한 낱말이 생긴다. stateOnlyCommand 도 막지만 거기에 기대지 않는다
 */
const HIDES = /[`${]|\\\r?\n|(?:^|[\s;&|])#|[^\S \t\n]/
/** 프로그램 바로 뒤의 하위 명령까지 정한 것 (12/27 검토). git grep 은 다른 프로그램을 돌리는 옵션이 있어 넣지 않는다: grep · rg 로 찾는다 */
const GIT_LOOKS = /^(?:log|status|diff|show|blame|ls-files|rev-parse|branch)$/
const GH_LOOKS = /^(?:pr (?:view|list|checks|diff|status)|run (?:view|list)|(?:release|repo|workflow) (?:view|list))$/
function looks(s: string): boolean {
  const [prog = '', a = '', b = '', ...rest] = shellWords(s)
  if (prog === 'git') return GIT_LOOKS.test(a) || (a === 'worktree' && b === 'list')
  if (prog === 'gh') return GH_LOOKS.test(`${a} ${b}`)
  // find 가 돌리는 안쪽 명령은 위의 프로그램 목록을 거치지 않는다
  if (prog === 'find') return ![a, b, ...rest].some((x) => /^-(?:exec|ok)/.test(x))
  return PROGRAMS.has(prog)
}
/** 긴 줄은 읽지 않는다: 아래 목록의 무늬 가운데 글 길이의 제곱으로 느려지는 것이 있다 */
const LONG = 4000
const known = (cmd: string): boolean => cmd.length <= LONG && !HIDES.test(cmd) && shellSegments(cmd).every(looks)

/** 상태만 보는 명령의 닫힌 목록(중앙이 쓰는 stateOnlyCommand)에도 있고 조각이 모두 위의 것이거나, 글을 적은 커밋 */
export const onlyMentions = (cmd: string): boolean => PLAIN_COMMIT.test(cmd) || (known(cmd) && stateOnlyCommand(cmd) === 'ok')
