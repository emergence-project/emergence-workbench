/**
 * 구독 한도 오류가 언제 풀리나 (명세 137 PR 1). 순수 함수만 둔다. 이어 가는 일은 agentNextChats.ts.
 * 5시간 한도의 글은 실제 기록에서 보았다: 「You've hit your 5-hour limit · resets 1:20pm (Asia/Seoul)」.
 * Codex의 글(「try again at 3:05 PM」 · 「Dec 29th, 2026 3:05 PM」)은 공개 소스(openai/codex codex-rs/protocol/src/error.rs)의 모양이다.
 * 날짜가 든 Claude의 글(주간 한도)과 남은 시간(「in 3h 20m」)은 실제 기록에서 확인하지 못했다. 읽지 못하면 없음으로 두고, 말을 보내지 않은 채 남은 한도만 30분마다 다시 본다
 */
import { limitOf } from './agentBoard.js'

const MIN = 60_000, DAY = 24 * 60 * MIN
/** 방금 지난 시각은 내일이 아니라 지금으로 본다 (13:20에 풀리는 오류가 13:20:10에 온 때) */
const JUST_PASSED = 10 * MIN
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Codex의 구독 한도 글에 붙는 「크레딧을 사거나 (나중에 다시)」. 이 말이 있다고 돈의 한도는 아니다 */
const BUY_OR_WAIT = /(?:purchase|buy|add) (?:more )?credits(?=[^\n]{0,80}\btry again\b)/gi
/** 기다리면 저절로 풀리는 구독 한도인가. 돈의 한도(콘솔 · 추가 사용량 · 크레딧 · 팀 예산)는 아니다: 저절로 잇지 않는다 */
export const waitsForReset = (error: string): boolean => !!limitOf(error) && !/\bspend|\bmonthly\b|\bbudget\b|\bcredits?\b|extra usage/i.test(error.replace(BUY_OR_WAIT, ''))

/** 그 시간대의 벽시계 시각이 가리키는 순간. 시간대를 모르면 이 컴퓨터의 시간대 */
function wallTime(y: number, mo: number, d: number, h: number, mi: number, tz: string | undefined): number {
  if (!tz) return new Date(y, mo, d, h, mi).getTime()
  const want = Date.UTC(y, mo, d, h, mi)
  const shown = (at: number) => { const p = partsIn(at, tz); return Date.UTC(p.y, p.mo, p.d, p.h, p.mi) }
  const first = want - (shown(want) - want)
  return first - (shown(first) - want) // 서머타임이 바뀌는 날도 맞게 한 번 더
}
function partsIn(at: number, tz: string | undefined): { y: number; mo: number; d: number; h: number; mi: number } {
  if (!tz) { const x = new Date(at); return { y: x.getFullYear(), mo: x.getMonth(), d: x.getDate(), h: x.getHours(), mi: x.getMinutes() } }
  const got = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(at)).map((p) => [p.type, Number(p.value)]))
  return { y: got.year!, mo: got.month! - 1, d: got.day!, h: got.hour!, mi: got.minute! }
}
const knownZone = (tz: string | undefined): string | undefined => { try { return tz && new Intl.DateTimeFormat('en-US', { timeZone: tz }) ? tz : undefined } catch { return undefined } }

/** 오류 글에 적힌 풀리는 순간(ms). 읽지 못하면 undefined */
export function resetTime(error: string, now = Date.now()): number | undefined {
  const text = /(?:\bresets?|try again)\s+([^\n]{1,80})/i.exec(error)?.[1]
  if (!text) return undefined
  const left = /^(?:in|after)\s+(?:(\d+)\s*d(?:ays?)?\s*)?(?:(\d+)\s*h(?:ours?|rs?)?\s*)?(?:(\d+)\s*m(?:in(?:ute)?s?)?)?/i.exec(text)
  if (left && (left[1] || left[2] || left[3])) return now + Number(left[1] ?? 0) * DAY + Number(left[2] ?? 0) * 60 * MIN + Number(left[3] ?? 0) * MIN
  // 요일 이름 · tomorrow가 붙은 시각은 날을 정하지 않는다: 시각만 읽으면 며칠 이르게 깨운다
  if (/\b(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow)\b/i.test(text)) return undefined
  const clock = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(text) ?? /\b(\d{1,2}):(\d{2})\b/.exec(text)
  if (!clock) return undefined
  const half = clock[3]?.toLowerCase(), raw = Number(clock[1])
  const h = half ? raw % 12 + (half === 'pm' ? 12 : 0) : raw, mi = Number(clock[2] ?? 0)
  if (h > 23 || mi > 59) return undefined
  const named = /\(([A-Za-z_]+(?:\/[A-Za-z_+\-0-9]+)*)\)/.exec(text)?.[1], tz = knownZone(named)
  // 적힌 시간대를 모르면 엉뚱한 때에 깨우지 않는다
  if (named && !tz) return undefined
  const today = partsIn(now, tz)
  const day = new RegExp(`\\b(${MONTHS.join('|')})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i').exec(text)
  if (day) {
    const mo = MONTHS.indexOf(day[1]!.toLowerCase()), at = wallTime(today.y, mo, Number(day[2]), h, mi, tz)
    return at < now - DAY ? wallTime(today.y + 1, mo, Number(day[2]), h, mi, tz) : at // 12월에 적힌 1월
  }
  const at = wallTime(today.y, today.mo, today.d, h, mi, tz)
  return at < now - JUST_PASSED ? wallTime(today.y, today.mo, today.d + 1, h, mi, tz) : at
}

const two = (n: number) => String(n).padStart(2, '0')
/** 이 컴퓨터의 시각. 오늘이 아니면 날짜도 */
export function clockOf(at: Date, from = new Date()): string {
  const time = `${two(at.getHours())}:${two(at.getMinutes())}`
  return at.toDateString() === from.toDateString() ? time : `${at.getMonth() + 1}/${at.getDate()} ${time}`
}
