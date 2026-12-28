/**
 * 정기 검수의 시각 (12/28 피드백 「정기적으로 검수하자. 수면시간과 반복주기를 정하자」): 수면시간이 끝나는 때부터 반복주기마다, 다음 수면시간 전까지.
 * 처음 값(수면 00:00~11:00, 6시간)이면 11:00 · 17:00 · 23:00. 서버(여는 조건)와 화면(설정 · 피드백 머리줄)이 같은 계산을 쓴다. 시각은 부르는 컴퓨터의 시간대다
 */
import type { AgentSettings } from '../../agent-settings.js'

export type ScreenPlan = Pick<AgentSettings, 'screenEvery' | 'sleepFrom' | 'sleepTo'>

const hourOf = (at: string) => Number(at.slice(0, 2))
const label = (h: number) => `${String(h % 24).padStart(2, '0')}:00`

/** 깨는 때부터 몇 시간 뒤에 여나. 수면시간의 시작과 끝이 같으면 자지 않는 것으로 본다. 끔이면 빈 목록 */
function offsets(p: ScreenPlan): number[] {
  if (!p.screenEvery) return []
  const awake = (hourOf(p.sleepFrom) - hourOf(p.sleepTo) + 24) % 24 || 24
  return Array.from({ length: Math.ceil(awake / p.screenEvery) }, (_, i) => i * p.screenEvery)
}

/** 하루의 검수 시각 (HH:MM, 깨는 때부터) */
export const screenTimes = (p: ScreenPlan): string[] => offsets(p).map((o) => label(hourOf(p.sleepTo) + o))

/** 가장 최근에 깬 때부터 h시간 뒤 (h = 0이면 깬 때) */
function sinceWake(p: ScreenPlan, now: Date): (h: number) => Date {
  const wake = new Date(now)
  wake.setHours(hourOf(p.sleepTo), 0, 0, 0)
  if (wake > now) wake.setDate(wake.getDate() - 1)
  return (h) => { const d = new Date(wake); d.setHours(d.getHours() + h); return d }
}

/** 지금 맡을 차례: 이미 온 검수 시각 가운데 가장 늦은 것. 끔이거나 수면시간이면 null */
export function screenSlot(p: ScreenPlan, now: Date): Date | null {
  const at = sinceWake(p, now)
  const awake = (hourOf(p.sleepFrom) - hourOf(p.sleepTo) + 24) % 24 || 24
  if (now >= at(awake)) return null
  return offsets(p).map(at).filter((d) => d <= now).at(-1) ?? null
}

/** 다음 검수 시각 (HH:MM). 끔이면 null */
export function nextScreen(p: ScreenPlan, now: Date): string | null {
  const at = sinceWake(p, now), times = screenTimes(p)
  const i = offsets(p).findIndex((o) => at(o) > now)
  return times[i] ?? times[0] ?? null
}
