/** 화면 글에 적는 시각. 아무것도 불러오지 않는 잎 파일로 둔다: 작업 현황(agentBoard.ts)과 한도 시각(agentLimitTime.ts)이 함께 쓴다 */
const two = (n: number) => String(n).padStart(2, '0')
/** 이 컴퓨터의 시각. 오늘이 아니면 날짜도 */
export function clockOf(at: Date, from = new Date()): string {
  const time = `${two(at.getHours())}:${two(at.getMinutes())}`
  return at.toDateString() === from.toDateString() ? time : `${at.getMonth() + 1}/${at.getDate()} ${time}`
}
