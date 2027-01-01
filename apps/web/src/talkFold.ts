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
export const isSay =(b: FoldBlock): boolean => b.kind === 'answer' || b.kind === 'stopped' || (b.kind === 'one' && !!b.item && ((b.item.kind === 'text' && !isMergeNotice(b.item.text ?? '')) || b.item.kind === 'error' || (b.item.kind === 'user' && !b.item.auto)))

/**
 * 자동 처리를 켠 항목의 맡은 대화(12/23 15:55 피드백, 12/25): 주고받은 기록처럼 마지막 두 글을 보인다(talkStart).
 * 내 마지막 말과 그 뒤의 답은 둘을 넘어도 늘 보인다 (12/26 「왜 대화가 사라진거지?」: 일하며 남긴 짧은 글 둘에 밀려 방금 한 말이 접혔다).
 * 그 뒤 도는 차례의 짧은 글은 가장 최근 하나만 보이고, 앞의 것은 사이의 과정 줄과 함께 접는다.
 * shown = 접었을 때 보일 블록의 차례, older = 접힌 글 수
 */
export function chatFold(blocks: readonly FoldBlock[]): { shown: number[]; older: number } {
  const says = blocks.flatMap((b, i) => (isSay(b) ? [i] : []))
  const mine = says.filter((i) => blocks[i]?.item?.kind === 'user').pop() ?? -1
  // 끝난 차례의 글은 answer 블록이라, 글 한 줄(one)로 남은 것은 도는 차례의 짧은 글이다
  const working = says.filter((i) => i > mine && blocks[i]?.item?.kind === 'text')
  const latest = working.pop() ?? -1
  const counted = says.filter((i) => !working.includes(i))
  const second = counted[talkStart(counted.length)] ?? 0
  const first = mine < 0 ? second : Math.min(second, mine)
  const start = says.some((i) => i < first) ? first : 0
  // 접은 짧은 글 사이의 과정 줄도 접는다: 그 앞의 글(내 말 · 답 · 오류)부터 가장 최근 글까지
  const before = counted.filter((i) => i < latest).pop() ?? -1
  const shown = blocks.flatMap((_, i) => (i < start || working.includes(i) || (working.length > 0 && i > before && i < latest) ? [] : [i]))
  return { shown, older: says.filter((i) => !shown.includes(i)).length }
}

/** 세는 글(isSay)만으로 본 접을 자리. 주고받은 기록(FeedbackTalk)도 쓴다 */
export function foldBy<T>(rows: readonly T[], counts: (r: T) => boolean): { start: number; older: number } {
  const says = rows.flatMap((r, i) => (counts(r) ? [i] : []))
  const older = talkStart(says.length)
  return { start: older ? (says[older] ?? 0) : 0, older }
}
