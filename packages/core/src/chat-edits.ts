// 읽기만 하는 대화가 「이 줄이 무엇을 고치는가」를 볼 때 쓰는 셈과 임시 폴더 판단 (chat-auto.ts의 holdsEdit, 할 일 38)
import type { ChatKind } from './chat-auto.js'
import { inTemp, tmpdirKept } from './chat-bypass.js'

/** 셈: 위가 더 무겁다. 여러 명령을 이으면 가장 무거운 것 */
export const WEIGHT: Record<ChatKind, number> = { read: 0, edit: 1, run: 2, web: 3, delete: 4, outside: 5 }
/** 편집 · 삭제를 앞에 두는 셈 (holdsEdit) */
const EDIT_FIRST: Record<ChatKind, number> = { read: 0, run: 1, web: 2, outside: 3, edit: 4, delete: 5 }
export const heft = (o: { editFirst?: unknown }) => (o.editFirst ? EDIT_FIRST : WEIGHT)

/** 값을 글자 그대로 적은 변수 정하기 (CI=1 명령). 임시 폴더나 낱말 나누기, 안쪽 셸이 먼저 읽는 파일을 정하는 이름은 아니다 */
const PLAIN_SET = /(^|[\s;&|])(?!\w*TMPDIR|(?:IFS|ENV|BASH_ENV|ZDOTDIR)=)[A-Z_][A-Z0-9_]*=[\w./:,@%-]*(?=[\s;&|]|$)/g
/** 고쳐도 되는 자리인가: 화면과 임시 폴더. $TMPDIR는 그 줄이 값을 바꾸지 않을 때만 임시 폴더다 (tmpdirKept보다 위의 변수 정하기만 더 받는다) */
export function tempOf(cmd: string): (path: string) => boolean {
  const kept = tmpdirKept(cmd) || (!cmd.includes('\\') && tmpdirKept(cmd.replace(PLAIN_SET, '$1')))
  return (p) => /^\/dev\/(null|stdout|stderr|tty)$/.test(p) || ((kept || !p.includes('$')) && inTemp(p))
}
/** 고쳐 쓰는 프로그램(EDITS)이 쓰는 곳이 모두 temp 안인가. 옵션으로 받는 폴더(-t)와 쓰는 곳을 적지 않은 것은 아니다. ln은 가리키는 곳도 temp 안이어야 한다 */
export function tempOnly(prog: string, args: string[], temp: (path: string) => boolean): boolean {
  if (!/^(mv|cp|mkdir|touch|tee|ln)$/.test(prog) || args.some((a) => /^-\w*t|^--t/.test(a))) return false
  const named = args.filter((a) => !a.startsWith('-')), to = prog === 'cp' ? named.slice(1).slice(-1) : named
  return to.length > (prog === 'ln' ? 1 : 0) && to.every(temp)
}
