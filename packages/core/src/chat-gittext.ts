/**
 * git · gh 의 글 인자에 넣은 히어독의 본문 (12/1 중앙 판정 점검의 독립 검토: 커밋 · PR 글에 흔한 `git pull …` · `git checkout …` 줄 때문에
 * 「앱 폴더의 작업 트리를 바꾸는 git」으로 막혔다). 다음 두 꼴의 본문은 명령이 아니라 글이다: 빼고 읽는다.
 * - git commit … -m "$(cat <<'EOF' ⏎ 본문 ⏎ EOF ⏎ )" · gh pr create|edit|comment … --body "$(cat <<'EOF' … )": cat 이 본문을 그대로 내어 인자 하나가 된다
 * - git commit -F - <<'EOF' · gh pr create --body-file - <<'EOF': 본문이 그 명령의 표준 입력(글)으로 간다
 * 본문이 돌 길이 없을 때만이다 (하나라도 어긋나면 그대로 둔다: 본문도 명령으로 읽힌다).
 * - 구분자에 따옴표가 있다('EOF' · "EOF"): 본문이 펼쳐지지 않는다
 * - 받는 줄에서 히어독 뒤에 아무것도 없고, 닫는 )" 뒤의 그 줄에 | 가 없다: 본문이나 출력이 다른 프로그램(| sh)으로 가지 않는다
 * - 받는 명령은 git commit · git tag, gh pr|issue|release create|edit|comment|review 이고 인자는 글자 그대로다 (변수 · 치환 · git 의 전역 옵션이 없다:
 *   별명으로 commit 을 셸로 바꾸지 못한다)
 * - 그 앞의 명령은 모두 정해 둔 프로그램(chat-shell 의 BEFORE_OK)으로 시작하는 평범한 글이다: 함수 · 별명으로 cat 을 바꿔 두지 못한다
 * 이 읽기는 앱 폴더의 작업 트리를 바꾸는 git 을 찾을 때만 쓴다 (chat-bypass.ts 의 treeGits). 「허락해도 막는」 판정과 다른 판정은 전처럼 본문도 읽는다
 */
import { BEFORE_OK, PLAIN, SET_OK } from './chat-shell.js'

/** 글자 그대로인 낱말: 평범한 글자, 변수 · 치환이 없는 큰따옴표 글, 작은따옴표 글 */
const WORD = String.raw`(?:[A-Za-z0-9_.\/:,@%+=#-]+|"[^"$\x60\\\n]*"|'[^'\n]*')`
const HEAD = String.raw`(?:git[ \t]+(?:commit|tag)|gh[ \t]+(?:pr|issue|release)[ \t]+(?:create|edit|comment|review))(?:[ \t]+${WORD})*`
/** … "$(cat <<'EOF' (옵션에 붙여 쓴 --body="$(cat 도) */
const AS_ARG = new RegExp(String.raw`^${HEAD}[ \t]+(?:--?[A-Za-z][A-Za-z-]*=)?"\$\(cat[ \t]*$`)
/** … -F - <<'EOF' · --file=- · --body-file - */
const AS_STDIN = new RegExp(String.raw`^${HEAD}[ \t]*$`)
const FROM_STDIN = /[ \t](?:-F|--file|--body-file)(?:=|[ \t]+)-(?=[ \t]|$)/
const OPEN = /^<<(-?)(?:'([A-Za-z_]\w*)'|"([A-Za-z_]\w*)")/

/** 그런 히어독의 본문을 뺀 글 (받는 줄의 << 구분자는 </dev/null 로 바꾼다: 다시 히어독으로 읽히지 않게). 없으면 그대로 */
export function gitTextRemoved(cmd0: string): string {
  let cmd = cmd0
  for (let n = 0; n < 8; n++) {
    const at = cmd.indexOf('<<')
    const m = at < 0 ? null : OPEN.exec(cmd.slice(at, at + 80))
    const nl = cmd.indexOf('\n', at)
    if (!m || nl < 0 || cmd.slice(at + m[0].length, nl).trim()) return cmd
    // 받는 명령: 그 줄에서 마지막 이음표 뒤. 그 앞은 모두 평범한 명령이어야 한다
    const start = cmd.lastIndexOf('\n', at) + 1
    const line = cmd.slice(start, at)
    const cut = Math.max(line.lastIndexOf(';'), line.lastIndexOf('&'), line.lastIndexOf('|')) + 1
    const before = cmd.slice(0, start + cut)
    const piece = line.slice(cut).trimStart()
    if (!PLAIN.test(before) || /[<>][|&]|[|&][<>]|(^|[^&])&(?!&)/.test(before)) return cmd
    if (!before.split(/&&|\|\||[;&|\n]/).map((x) => x.trim()).every((c) => !c || BEFORE_OK.test(c.split(/[ \t]/)[0]!) || SET_OK.test(c))) return cmd
    const arg = AS_ARG.test(piece)
    if (!arg && !(AS_STDIN.test(piece) && FROM_STDIN.test(piece))) return cmd
    const lines = cmd.slice(nl + 1).split('\n')
    const end = lines.findIndex((l) => (m[1] ? l.replace(/^\t+/, '') : l) === (m[2] ?? m[3]))
    if (end < 0) return cmd
    const rest = lines.slice(end + 1).join('\n')
    // "$(cat <<'EOF' 꼴은 본문 바로 뒤에서 치환과 따옴표가 닫혀야 하고, 그 줄에서 출력을 다른 프로그램으로 잇지 않아야 한다 (… )" | sh: 커밋 결과 글에 제목이 실린다)
    if (arg && !/^[ \t]*\)"[^\n|]*(\n|$)/.test(rest)) return cmd
    cmd = `${cmd.slice(0, at)}</dev/null\n${rest}`
  }
  return cmd
}
