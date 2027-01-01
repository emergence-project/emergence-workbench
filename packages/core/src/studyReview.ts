/**
 * 복습 날짜 (명세 181 PR 4): 정해진 간격(라이트너 방식). 처음 배운 것과 틀린 것은 다음 날, 맞힐 때마다 3 · 7 · 14 · 30일로 늘린다.
 * 푼 기록(tries)만 있으면 다시 셀 수 있어, 간격을 바꿔도 파일은 그대로다.
 */
export const STUDY_STEPS = [1, 3, 7, 14, 30] as const

export interface StudyTry { on: string; right: boolean }

const DAY = 864e5
const at = (day: string) => { const [y = 0, m = 1, d = 1] = day.split('-').map(Number); return Date.UTC(y, m - 1, d) }
/** 달력의 날짜 더하기 (YYYY-MM-DD) */
export const addDays = (day: string, n: number): string => new Date(at(day) + n * DAY).toISOString().slice(0, 10)
/** 두 날짜의 사이 (to가 뒤면 양수) */
export const daysBetween = (from: string, to: string): number => Math.round((at(to) - at(from)) / DAY)

/**
 * 다음에 나올 날. learned = 장을 마치며 이미 한 번 배운 것(노트).
 * 나올 날보다 일찍 다시 풀어 맞힌 것은 날짜를 바꾸지 않는다: 같은 날 여러 번 풀어도 간격이 뛰지 않는다. 틀리면 언제든 다음 날이다
 */
export function nextReview(tries: readonly StudyTry[], learned = false): string | undefined {
  let step = learned ? 1 : 0, next: string | undefined
  for (const x of tries) {
    if (x.right && next && x.on < next) continue
    step = x.right ? Math.min(step + 1, STUDY_STEPS.length) : 1
    next = addDays(x.on, STUDY_STEPS[step - 1]!)
  }
  return next
}
/** 오늘 맞히면(또는 기억하면) 며칠 뒤에 나오는가 */
export const daysIfRight = (tries: readonly StudyTry[], today: string, learned = false): number => daysBetween(today, nextReview([...tries, { on: today, right: true }], learned)!)
