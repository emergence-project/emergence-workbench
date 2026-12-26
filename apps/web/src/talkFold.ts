// 대화 접기의 자리 셈 (피드백 화면의 주고받은 기록과 맡은 대화가 함께 쓴다). 화면은 OlderToggle.tsx

/**
 * 펼치지 않은 대화에서 처음 보일 자리: 누구의 글이든 마지막 두 글 (12/23 피드백 「마지막 두개 대화를 보이게하자」).
 * 내 마지막 말부터 보이면 에이전트가 일하며 남긴 짧은 글이 모두 펼쳐졌다
 */
export const talkStart = (count: number): number => Math.max(0, count - 2)

/**
 * 앱이 PR을 합친 뒤 대화에 남기는 알림 (12/26 피드백: 이 줄이 마지막 두 글에 들어 앞의 답이 접혔다). 에이전트 글과 같은 종류로 저장되어 글로 가린다:
 * 줄 형식은 strict라 새 칸을 더하면 옛 버전이 그 줄을 버린다. 쓰는 곳은 서버의 agentFeedbackTick.ts · agentCentralReview.ts이고, 글이 달라지면 talkFold.test.ts가 알린다
 */
const MERGED = /^(?:PR을 합쳤습니다\(#\d+\)\.(?: 아직 도는 앱에는 없습니다:)?(?: 앱이 새 버전을 받아 쓰지 않는 틈에 다시 시작합니다\.)?|Merged PR #\d+\.(?: It is not in the running app yet:)?(?: [Tt]he app picks up the new version and restarts when idle\.)?)$/
export const isMergeNotice = (text: string): boolean => MERGED.test(text.trim())

/** 접기에서 세는 「글」: 지시 · 답 · 에이전트 글 · 오류. 과정 줄 · 고친 파일 줄 · 차례 끝 줄 · 합침 알림 같은 나머지는 글 사이에 붙어 함께 접힌다 */
type FoldBlock = { kind: string; item?: { kind: string; auto?: boolean; text?: string } }
const isSay = (b: FoldBlock): boolean => b.kind === 'answer' || (b.kind === 'one' && !!b.item && ((b.item.kind === 'text' && !isMergeNotice(b.item.text ?? '')) || b.item.kind === 'error' || (b.item.kind === 'user' && !b.item.auto)))

/**
 * 자동 처리를 켠 항목의 맡은 대화(12/23 15:55 피드백, 12/25): 주고받은 기록처럼 마지막 두 글만 보인다(talkStart).
 * 보이는 첫 글 앞의 줄은 모두 접고, 그 뒤의 줄(과정 · 고친 파일)은 보인다. start = 보일 첫 블록, older = 접힌 글 수
 */
export const chatFold = (blocks: readonly FoldBlock[]) => foldBy(blocks, isSay)

/** 세는 글(isSay)만으로 본 접을 자리. 주고받은 기록(FeedbackTalk)도 쓴다 */
export function foldBy<T>(rows: readonly T[], counts: (r: T) => boolean): { start: number; older: number } {
  const says = rows.flatMap((r, i) => (counts(r) ? [i] : []))
  const older = talkStart(says.length)
  return { start: older ? (says[older] ?? 0) : 0, older }
}
