/**
 * 앱 지침에 든 안전 규칙의 줄 (명세 157): 되돌릴 수 없는 일 · 돈과 계정 · 밖으로 보내기 · 원고와 원자료를 다룬다.
 * 내 글로 저장할 때 이 줄이 그대로 없으면 저장하기 전에 보인다. 뜻이 같은지는 앱이 가리지 못한다: 「빠지거나 바뀐 줄」이다.
 * 여기에는 줄의 첫머리만 적는다. 줄의 글은 앱의 글에서 읽는다. 첫머리가 앱의 글에 없으면 guideSafety.test.ts가 실패한다
 */
import type { MyGuideId } from './guide.js'

const RESEARCH = ['**Manuscripts and raw data are protected.**', '**Stop and ask**', 'Work git cannot undo:', 'Ask in the conversation even if']
export const SAFETY_STARTS: Partial<Record<MyGuideId, readonly string[]>> = {
  'core-principles': ['**Manuscripts are never lost.**', 'While working, ask about only five', 'Work git cannot undo is:', 'When you meet one of these five', 'The user permits work git cannot undo', 'The app takes that sentence', 'The permission card does not recognize'],
  research: RESEARCH, library: RESEARCH,
}

const linesOf = (text: string): string[] => text.split(/\r?\n/).map((l) => l.replace(/^\s*[-*+]\s+/, '').trim())

/** 앱의 글에 있는 안전 규칙의 줄 가운데, 저장하려는 글에 그대로 없는 줄 */
export function missingSafety(id: MyGuideId, app: string, body: string): string[] {
  const starts = SAFETY_STARTS[id] ?? [], has = new Set(linesOf(body))
  return linesOf(app).filter((l) => starts.some((s) => l.startsWith(s)) && !has.has(l))
}
