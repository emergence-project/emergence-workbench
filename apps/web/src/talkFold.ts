// 대화 접기의 자리 셈 (피드백 화면의 주고받은 기록과 맡은 대화가 함께 쓴다). 화면은 OlderToggle.tsx

/**
 * 펼치지 않은 대화에서 처음 보일 자리: 누구의 글이든 마지막 두 글 (12/23 피드백 「마지막 두개 대화를 보이게하자」).
 * 내 마지막 말부터 보이면 에이전트가 일하며 남긴 짧은 글이 모두 펼쳐졌다
 */
export const talkStart = (count: number): number => Math.max(0, count - 2)

/** 접기에서 세는 「글」: 지시 · 답 · 에이전트 글 · 오류. 과정 줄 · 고친 파일 줄 · 차례 끝 줄 같은 나머지는 글 사이에 붙어 함께 접힌다 */
type FoldBlock = { kind: string; item?: { kind: string; auto?: boolean } }
const isSay = (b: FoldBlock): boolean => b.kind === 'answer' || (b.kind === 'one' && !!b.item && (b.item.kind === 'text' || b.item.kind === 'error' || (b.item.kind === 'user' && !b.item.auto)))

/**
 * 자동 처리를 켠 항목의 맡은 대화(12/23 15:55 피드백, 12/25): 주고받은 기록처럼 마지막 두 글만 보인다(talkStart).
 * 보이는 첫 글 앞의 줄은 모두 접고, 그 뒤의 줄(과정 · 고친 파일)은 보인다. start = 보일 첫 블록, older = 접힌 글 수
 */
export function chatFold(blocks: readonly FoldBlock[]): { start: number; older: number } {
  const says = blocks.flatMap((b, i) => (isSay(b) ? [i] : []))
  const older = talkStart(says.length)
  return { start: older ? (says[older] ?? 0) : 0, older }
}
