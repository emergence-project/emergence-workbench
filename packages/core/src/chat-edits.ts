// 읽기만 하는 대화가 「이 줄이 무엇을 고치는가」를 볼 때 쓰는 판단 (할 일 38)
import { commandKind, type Where } from './chat-auto.js'
import { inTemp, tmpdirKept } from './chat-bypass.js'
import { touchesSecret } from './chat-readonly.js'

/** 값을 글자 그대로 적은 변수 정하기 (CI=1 명령). 임시 폴더나 낱말 나누기, 안쪽 셸이 먼저 읽는 파일을 정하는 이름은 아니다 */
const PLAIN_SET = /(^|[\s;&|])(?!\w*TMPDIR|(?:IFS|ENV|BASH_ENV|ZDOTDIR)=)[A-Z_][A-Z0-9_]*=[\w./:,@%-]*(?=[\s;&|]|$)/g
/** 고쳐도 되는 자리인가: 화면과 임시 폴더. $TMPDIR는 그 줄이 값을 바꾸지 않을 때만 임시 폴더다 (tmpdirKept보다 위의 변수 정하기만 더 받는다) */
export function tempOf(cmd: string): (path: string) => boolean {
  const kept = tmpdirKept(cmd) || (!cmd.includes('\\') && tmpdirKept(cmd.replace(PLAIN_SET, '$1')))
  return (p) => /^\/dev\/(null|stdout|stderr|tty)$/.test(p) || ((kept || !p.includes('$')) && inTemp(p))
}

/**
 * 줄 어딘가에 편집 · 삭제가 들었는가 (읽기만 하는 대화가 쓴다). 읽는 법은 commandKind와 같다.
 * 화면과 임시 폴더에 쓰는 것은 세지 않는다: 실행의 출력을 임시 파일에 받아 보는 것은 읽기만 하는 대화도 한다
 */
export function holdsEdit(cmd: string, o: Where): boolean {
  const kind = commandKind(cmd, { ...o, editFirst: tempOf(cmd) })
  return kind === 'edit' || kind === 'delete'
}

/** 임시 폴더 바로 아래의 파일 하나를 글자 그대로 적은 것 */
const TEMP_FILE = String.raw`("?)((?:(?:/private)?/tmp|\$TMPDIR|\$\{TMPDIR\})/[A-Za-z0-9_][\w.+-]*)`
/** 앱과 에이전트가 임시 폴더에 두는 파일의 이름. 맥의 디스크처럼 대소문자를 가리지 않는다 */
const APP_FILE = /\/(claude|rw|cc)-[^/]*$/i
/** 출력을 그 파일에 받는 꼴: > · >> · 2> · &> (낱말이 거기서 끝나야 한다: zsh의 꼬리표 (:t)는 쓰는 곳을 바꾼다) */
const TO_FILE = new RegExp(String.raw`(?<![<>=\\])(?:(?<=[ \t])[12]|&)?>>?[ \t]*${TEMP_FILE}\1(?=[ \t\n;&|)]|$)`, 'g')
/** | tee 파일: 파일 하나만, 그 뒤에 낱말이 없어야 한다 (tee /tmp/x -n.md 는 n.md 같은 이름에도 쓴다) */
const TO_TEE = new RegExp(String.raw`\|[ \t]*tee(?:[ \t]+-a)?[ \t]+${TEMP_FILE}\1(?=[ \t]*(?:[;&|)\n]|$))`, 'g')

/**
 * 읽기뿐인 줄에 출력을 임시 파일로 받는 것만 붙었는가 (12/28, 읽기만 하는 대화가 쓴다): git log > /tmp/x.log.
 * 막을 꼴을 세지 않고 아는 꼴만 받는다 (독립 검토): 위의 두 꼴을 떼어 낸 나머지가 보통 판정으로 읽기이고, 떼지 않은 줄도 임시 폴더에 쓰는 것 말고는 읽기여야 한다.
 * 받는 곳이 대화의 폴더 안(프로젝트가 /tmp 아래일 때)이거나 비밀이 든 줄(사본이 남는다)이면 아니다.
 * place = 그 파일의 실제 자리 ($TMPDIR를 풀고 링크를 따라간 것, 모르면 없음): 파일을 보는 서버가 준다
 */
export function readsToTemp(cmd: string, o: Where, place: (file: string) => string | null | undefined): boolean {
  const kept = (f: string) => { const at = place(f); return !at || o.inside(at, at) || o.inside(f, f) || APP_FILE.test(f) || APP_FILE.test(at) }
  const files: string[] = []
  const cut = (_: string, _quote: string, file: string) => { files.push(file); return ' ' }
  const rest = cmd.replace(TO_TEE, cut).replace(TO_FILE, cut)
  if (!files.length || files.some(kept) || touchesSecret(cmd)) return false
  return commandKind(rest, o) === 'read' && commandKind(cmd, { ...o, editFirst: tempOf(cmd) }) === 'read'
}
