// 읽기만 하는 대화가 「이 줄이 무엇을 고치는가」를 볼 때 쓰는 판단 (할 일 38)
import { commandKind, type Where } from './chat-auto.js'
import { inTemp, tmpdirKept } from './chat-bypass.js'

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
