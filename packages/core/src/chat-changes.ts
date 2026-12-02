/**
 * 한 줄의 판정과, 그 줄에 폴더 안을 고치거나 지우는 조각이 있는지 (12/2).
 * commandKind 는 줄 전체에 가장 무거운 일 하나만 돌려주는데, 그 셈에서 편집은 실행 · 웹 보기보다, 삭제는 외부보다 가볍다:
 * `echo x >> old.txt; node a.js` 는 「실행」, `rm a; curl …` 은 「외부」가 된다. 편집 · 삭제를 막는 대화(읽기 전용)가 그 판정만 보면
 * 섞인 줄의 편집이 실행 토글로 지나간다. 그래서 조각(명령 하나 · 쓰는 돌려보내기 하나)마다의 일을 따로 모아 본다.
 * - 조각의 일은 그 조각이 홀로 왔을 때의 판정과 같다: 폴더 밖 경로를 건드리는 명령(cp a ~/b)과 폴더 밖으로 쓰는 돌려보내기는 「외부」이지 편집이 아니다.
 * - 한 명령 안에서 실행이 편집을 가리는 쓰임(find -fprint f -exec … · git -c k=v commit · sort --compress-program … -o f)은 가려진 일로 본다 (kindOf 의 plain, awk 의 print > "파일" 은 awkWrites).
 * - 가려진 편집을 찾을 때는 셸의 돌려보내기가 아닌 > 를 빼고 읽는다 (quiet): 셸이 아닌 프로그램이 받는 따옴표 친 히어독의 본문, (( )) · $(( )) · [[ ]] 안의 견줌.
 *   버리는 곳(/dev/null · /dev/stdout · /dev/stderr)으로 쓰는 것과 파일 없는 tee 도 가려진 편집으로 치지 않는다.
 *   빼고 읽는 것은 「가려진 편집 찾기」뿐이다: 줄의 판정은 원래 글 그대로 읽으므로, 잘못 빼도 이 검사가 없던 때보다 가벼워지지 않는다.
 */
import { commandKind, kindOf, type ChatKind, type Where } from './chat-auto.js'
import { dataHeredocsRemoved } from './chat-known.js'
import { bare } from './chat-shell.js'

const changesFiles = (k: ChatKind) => k === 'edit' || k === 'delete'
/** 쓴 것이 파일로 남지 않는 곳 */
const SINK = /^\/dev\/(null|stdout|stderr|fd\/[12])$/

/**
 * awk 의 print > "파일" (kindOf 는 「실행」): 문자열을 먼저 지우고(문자열 속 > 는 글자다), 받는 곳이 버리는 곳이 아닌 문자열일 때만.
 * 괄호나 다른 > 가 끼면 견줌일 수 있어 보지 않는다 (확실하지 않으면 전처럼 실행이다)
 */
const awkWrites = (code: string) => /printf?\b[^;}|\n>()]*>>?\s*"F"/.test(code.replace(/"(?:\\.|[^"\\])*"/g, (q) => (/^"\/dev\/(null|stdout|stderr|tty)"$/.test(q) ? '"S"' : '"F"')))

/** 조각 하나가 폴더 안을 고치거나 지우는가. part = 쓰는 돌려보내기의 받는 곳, 또는 명령 하나의 [프로그램, …인자] (chat-auto.ts Where.seen) */
function partChanges(k: ChatKind, part: string | string[]): boolean {
  if (typeof part === 'string') return k === 'edit' && !SINK.test(part)
  const [prog = '', ...args] = part
  // 실행으로 올린 명령은 가려진 일로 본다. 폴더 밖 경로를 건드려 「외부」가 된 명령은 그대로 외부다
  const does = k === 'run' ? (prog === 'awk' && args.some(awkWrites) ? 'edit' : kindOf(prog, args, true)) : k
  // 파일 없는 tee · 버리는 곳으로만 쓰는 tee. -- 뒤는 - 로 시작해도 파일이다
  if (prog === 'tee') { const end = args.indexOf('--'); if (args.filter((a, n) => (end >= 0 && n > end) || (n !== end && !a.startsWith('-'))).every((a) => SINK.test(a))) return false }
  return changesFiles(does)
}

/**
 * 셈 (( … )) · $(( … )) 과 [[ … ]] 안의 < > 를 지운 글: 견줌이지 돌려보내기가 아니다. 틀림없는 꼴만 뺀다 (12/2 검토 2차: 확실하지 않으면 빼지 않는다. 빼지 않으면 더 막을 뿐이다).
 * - 모두 따옴표를 가린 글(bare)에서 찾는다: 따옴표 안의 글자 `$((` 는 셈이 아니다 (`node a.js '$(('>old.txt'))'`)
 * - 구간 안은 글자 · 숫자 · _ · $ · 빈칸 · < > = ! + - * / % . , 뿐이어야 한다: 따옴표 · 치환 · <( ) · 묶음 · ; & | · 줄바꿈이 하나라도 있으면 빼지 않는다
 * - (( 와 [[ 는 명령 자리에서만: 인자 자리의 [[ 는 낱말이고 그 뒤의 > 는 진짜 돌려보내기다 (`node a.js [[ > old.txt ]]`)
 * - 셈은 낱말이 빈칸으로 이어지지 않는다 (`((echo x > f))` 는 겹친 묶음일 수 있다)
 */
const INSIDE = '[\\w$ \\t<>=!+\\-*/%.,]*'
const AT_COMMAND = '(?<=(?:^|[\\n;&|({])[ \\t]*|(?:^|[\\s;&|({])(?:if|while|until|elif|then|do|else|!)[ \\t]+)'
const MATH = new RegExp(`\\$\\(\\((${INSIDE})\\)\\)|${AT_COMMAND}\\(\\((${INSIDE})\\)\\)`, 'g')
const TEST = new RegExp(`${AT_COMMAND}\\[\\[[ \\t](${INSIDE})[ \\t]\\]\\](?=$|[\\s;&|)])`, 'g')
function comparisonsRemoved(cmd: string): string {
  if (!/\(\(|\[\[/.test(cmd)) return cmd
  const b = bare(cmd)
  let out = cmd
  const blank = (m: RegExpMatchArray) => { out = out.slice(0, m.index) + m[0].replace(/[<>]/g, ' ') + out.slice(m.index! + m[0].length) }
  for (const m of b.matchAll(MATH)) if (!/[\w$]\s+[\w$]/.test(m[1] ?? m[2] ?? '')) blank(m)
  for (const m of b.matchAll(TEST)) blank(m)
  return out
}

/** 가려진 편집을 찾을 때 읽는 글: 셸의 돌려보내기가 아닌 > 를 뺀다 */
export const quiet = (cmd: string) => comparisonsRemoved(dataHeredocsRemoved(cmd, true))

/** changes 는 편집 · 삭제를 막는 쪽만 부른다 (줄의 판정이 실행 · 웹 보기 · 외부일 때 한 번 더 읽는다) */
export function commandParts(cmd: string, o: Where): { kind: ChatKind; changes(): boolean } {
  const kind = commandKind(cmd, o)
  return {
    kind,
    changes: () => {
      if (kind === 'read' || changesFiles(kind)) return kind !== 'read'
      let found = false
      commandKind(quiet(cmd), { ...o, seen: (k, part) => { if (partChanges(k, part)) found = true } })
      return found
    },
  }
}
