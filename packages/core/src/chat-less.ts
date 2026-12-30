/**
 * less · more 의 인자가 셸 명령을 돌릴 수 있는가 (맥의 more 도 less 다). chat-auto.ts(하는 일)와 chat-known.ts(끝까지 읽었는지)가 함께 쓴다.
 * - + 뒤는 시작할 때 돌릴 less 명령이다: +!명령 · +|표시 명령 · +v 는 다른 프로그램을 돌리고 +s 는 파일에 쓴다. more 의 -p 도 그렇다. 출력이 터미널일 때 돈다 (Codex 의 셸 도구는 터미널을 붙일 수 있다).
 * - --lesskey-content · --lesskey-src · -k 는 LESSOPEN 을 정할 수 있고, less 는 그 값을 셸로 돌린다. 터미널이 아니어도 돈다 (less 668 에서 확인).
 * 허용 목록이다: less 는 한 낱말에 옵션을 이어 쓰고($ · 빈칸 · 수 뒤에서 다음 옵션을 읽는다) 긴 옵션을 줄여 써도 받아, 위험한 꼴을 세면 빠진다 (12/30 검토).
 * 아는 인자가 아니면 돌릴 수 있다고 본다. 값을 모르는 낱말(less $x · xargs less · 무늬)은 여기서 보지 않는다
 */
/** 값을 받지 않는 짧은 옵션 */
const FLAG = '[aABcCdeEfFgGiIJKLmMnNqQrRsSuUVwWX~?]'
/** 값으로 받는 글: $ 는 값을 끝내고 다음 옵션을 시작하므로 맨 끝에만, 줄바꿈 같은 제어 글자는 새 명령을 시작하므로 없어야 한다 */
const TEXT = String.raw`[^$\x00-\x1f\x7f]*\$?`
/** 옵션에 붙여 쓴 값: 비었으면 less 가 다음 낱말을 값으로 받으므로 아는 꼴이 아니다. $ · 빈칸뿐인 것도 빈 값으로 본다 */
const VALUE = String.raw`(?! *\$?$)${TEXT}`
/** 읽기만 하는 + 명령: 움직이기(+10 · +G · +F) · 찾기(+/글 · +?글) · 거르기(+&글). ++ 는 파일마다 돌린다 */
const START = String.raw`\+{1,2}(?:[\dgGpPF%jkdubf]*|[/?&]${TEXT})`
const NUM = String.raw`[\d.,]+`
const SHORT = new RegExp(`^-(?:\\d+|\\+?${FLAG}*(?:${START})?|${FLAG}*[bhjxyz]${NUM}|${FLAG}*[pP](?:${VALUE})?)$`)
const LONG = new RegExp(`^--(?:(?:pattern|prompt)=${VALUE}|(?:buffers|max-back-scroll|max-forw-scroll|jump-target|tabs|window|shift|header|line-num-width|wheel-lines)=${NUM}|use-backslash|wordwrap|hilite-unread|clear-screen|no-lessopen|quit-at-eof|quit-if-one-screen|quit-on-intr|ignore-case|no-init|no-keypad|line-numbers|raw-control-chars|chop-long-lines|squeeze-blank-lines|long-prompt|silent|quiet|force|mouse|status-column|hilite-search|follow-name|use-color|tilde|incsearch|version|help)$`, 'i')
const PLUS = new RegExp(`^${START}$`)
const ONLY_TEXT = new RegExp(`^${TEXT}$`)
const ONLY_NUM = new RegExp(`^${NUM}$`)
const BRACES = /^(.*?)\{.*(?:,|\.\.).*\}/s
/**
 * 셸이 펼쳐 옵션으로 만들 수 있는 낱말인가: 이름만 적지 않은 ${…} (${x:-글} · ${${:-글}}) 와 {a,b} · {1..3}.
 * 중괄호 앞이 옵션 모양이 아닌 글자 그대로일 때만(src/{a,b}.ts) 늘 파일 이름이다. 변수 · 치환($(){+v,f})은 빈 글이 될 수 있다 (SUBST = 치환이 있던 자리)
 */
function expands(a: string): boolean {
  // 치환 바로 뒤의 + · - 는 치환이 비면 옵션이 된다: $()+v. 큰따옴표 친 치환의 자리표에 붙인 글자(QMARK)는 unmask 뒤에 $ 로 온다
  if (/\$\{(?!\w+\})|^(?:\$\(\)|``|SUBST\$?)+[-+]/.test(a)) return true
  const before = BRACES.exec(a)?.[1]
  return before !== undefined && (!/^[\p{L}\p{N}_./~@%:,=][\p{L}\p{N}_./~@%:,=-]*$/u.test(before) || before.includes('SUBST'))
}

export function lessRuns(prog: string, args: string[]): boolean {
  let value = false
  for (const [i, a] of args.entries()) {
    if (expands(a)) return true
    // 옵션의 값이 아닌 -- 뒤는 모두 파일 이름이다
    if (a === '--') return value
    value = false
    if (a.startsWith('+')) { if (!PLUS.test(a)) return true; continue }
    if (!a.startsWith('-')) continue
    if (!(a.startsWith('--') ? LONG : SHORT).test(a)) {
      // 수를 다음 낱말로 받는 것 (-j 5)
      if (!new RegExp(`^-${FLAG}*[bhjxyz]$`).test(a) || !ONLY_NUM.test(args[i + 1] ?? '')) return true
      continue
    }
    if (a.startsWith('--')) { if (prog === 'more' && /^--pattern/i.test(a)) return true; continue }
    // more 의 -p 는 찾을 글이 아니라 명령이다
    if (prog === 'more' && new RegExp(`^-${FLAG}*p`).test(a)) return true
    // 글을 다음 낱말로 받는 것 (-p 글)
    if (new RegExp(`^-${FLAG}*[pP]$`).test(a)) {
      value = true
      if (!ONLY_TEXT.test(args[i + 1] ?? '')) return true
    }
  }
  return false
}
