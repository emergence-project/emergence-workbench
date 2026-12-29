// 명령 판정의 셈 (chat-auto.ts). 편집을 앞에 두는 셈과 임시 폴더에만 쓰는지는 chat-edits.ts의 holdsEdit이 쓴다
import type { ChatKind } from './chat-auto.js'

/** 셈: 위가 더 무겁다. 여러 명령을 이으면 가장 무거운 것 */
export const WEIGHT: Record<ChatKind, number> = { read: 0, edit: 1, run: 2, web: 3, delete: 4, outside: 5 }
/** 편집 · 삭제를 앞에 두는 셈 (holdsEdit) */
const EDIT_FIRST: Record<ChatKind, number> = { read: 0, run: 1, web: 2, outside: 3, edit: 4, delete: 5 }
export const heft = (o: { editFirst?: unknown }) => (o.editFirst ? EDIT_FIRST : WEIGHT)

/** 고쳐 쓰는 프로그램(EDITS)이 쓰는 곳이 모두 temp 안인가. 옵션으로 받는 폴더(-t)와 쓰는 곳을 적지 않은 것은 아니다. ln은 가리키는 곳도 temp 안이어야 한다 */
export function tempOnly(prog: string, args: string[], temp: (path: string) => boolean): boolean {
  if (!/^(mv|cp|mkdir|touch|tee|ln)$/.test(prog) || args.some((a) => /^-\w*t|^--t/.test(a))) return false
  const named = args.filter((a) => !a.startsWith('-')), to = prog === 'cp' ? named.slice(1).slice(-1) : named
  return to.length > (prog === 'ln' ? 1 : 0) && to.every(temp)
}
