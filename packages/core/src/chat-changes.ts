/**
 * 한 줄의 판정과, 그 줄에 폴더 안을 고치거나 지우는 조각이 있는지 (12/2).
 * commandKind 는 줄 전체에 가장 무거운 일 하나만 돌려주는데, 그 셈에서 편집은 실행 · 웹 보기보다, 삭제는 외부보다 가볍다:
 * `echo x >> old.txt; node a.js` 는 「실행」, `rm a; curl …` 은 「외부」가 된다. 편집 · 삭제를 막는 대화(읽기 전용)가 그 판정만 보면
 * 섞인 줄의 편집이 실행 토글로 지나간다. 그래서 조각(명령 하나 · 쓰는 돌려보내기 하나)마다의 일을 따로 모아 본다.
 * 조각의 일은 그 조각이 홀로 왔을 때의 판정과 같다: 폴더 밖 경로를 건드리는 명령(cp a ~/b)과 폴더 밖으로 쓰는 돌려보내기는 「외부」이지 편집이 아니다.
 */
import { commandKind, type ChatKind, type Where } from './chat-auto.js'

export function commandParts(cmd: string, o: Where): { kind: ChatKind; changes: boolean } {
  let changes = false
  const kind = commandKind(cmd, { ...o, seen: (k) => { if (k === 'edit' || k === 'delete') changes = true } })
  return { kind, changes: changes || kind === 'edit' || kind === 'delete' }
}
