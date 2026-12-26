/**
 * 알림 소리 (피드백 12/18 23:22, 12/23 안 가): 대화가 새로 사용자를 기다리면 소리 한 번. 이 브라우저에만 저장하고 처음에는 끔.
 * OS 알림이 뜨면 OS의 기본 알림음에 맡기고, 뜨지 않는 때에만 앱의 두 음을 낸다.
 */
import { store } from './store'

const KEY = 'rw-agent-sound'
const LAST_KEY = 'rw-agent-sound-at'
/** 이 안에 또 부르면 내지 않는다: 여러 대화가 함께 기다리거나 앱 창이 여럿이어도 한 번만 */
const GAP = 3000
/** 브라우저가 소리를 이만큼 붙잡으면 그만둔다: 한참 뒤 누를 때 늦은 소리가 나지 않게 */
const START_WAIT = 1000

export const soundOn = () => store.get<boolean>(KEY, false)
export const setSoundOn = (v: boolean) => store.set(KEY, v)

/** 새로 답할 것이 된 대화들. before: 지난번 목록의 대화 → 답할 것이었나 (처음 보는 대화는 알림처럼 세지 않는다). watching: 사용자가 지금 보고 있는 대화는 카드가 눈앞에 떠서 뺀다 (12/26) */
export const newlyAsks = (before: ReadonlyMap<string, boolean>, now: ReadonlyMap<string, boolean>, watching: (id: string) => boolean = () => false): string[] =>
  [...now].filter(([id, asks]) => asks && before.get(id) === false && !watching(id)).map(([id]) => id)

/** 방금(GAP 안) 낸 소리가 있는가. 시계가 뒤로 간 값은 보지 않는다 */
export const justPlayed = (last: number, now: number) => now >= last && now - last < GAP

let ctx: AudioContext | null = null

/** 소리 장치를 깨운다. 브라우저는 사용자가 한 번 누른 뒤에만 허락한다. 못 깨우면 false */
async function wake(): Promise<AudioContext | null> {
  if (typeof AudioContext === 'undefined') return null
  try {
    const c = (ctx ??= new AudioContext())
    const late = new Promise<void>((done) => { setTimeout(done, START_WAIT) })
    await Promise.race([c.resume(), late])
    return c.state === 'running' ? c : null
  } catch { return null }
}

/** 짧은 두 음을 낸다 (소리 파일 없이). 냈으면 true, 브라우저가 막았으면 false */
export async function playChime(): Promise<boolean> {
  const c = await wake()
  if (!c) return false
  for (const [i, hz] of [660, 880].entries()) {
    const at = c.currentTime + i * 0.13
    const osc = c.createOscillator()
    const gain = c.createGain()
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(0.15, at + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.35)
    osc.connect(gain).connect(c.destination)
    osc.start(at)
    osc.stop(at + 0.36)
  }
  return true
}

/** 소리 한 번을 맡는다: 켜 두었고 방금 난 소리가 없으면 true. OS 알림의 기본음과 앱의 두 음이 함께 쓴다 */
export function claimSound(): boolean {
  const now = Date.now()
  if (!soundOn() || justPlayed(store.get<number>(LAST_KEY, 0), now)) return false
  store.set(LAST_KEY, now)
  return true
}

/**
 * 소리를 누가 낼지 가른다 (useAgentNotify). fresh: 새로 사용자를 기다리는 대화, news: 이번에 OS 알림을 띄울 대화.
 * 둘이 겹치면 그 대화의 OS 알림음에 맡기고(loud), 겹치지 않으면 앱의 두 음(chime)이다. 둘이 함께 나지 않는다.
 * loud에 없는 알림(답을 마침 · 오류)은 소리 없이 뜬다
 */
export function soundPlan(fresh: ReadonlySet<string>, news: readonly string[]): { chime: boolean; loud: Set<string> } {
  const loud = new Set(news.filter((id) => fresh.has(id)))
  return { chime: fresh.size > 0 && loud.size === 0, loud }
}

/** OS 알림이 뜨지 않는 때(앱 창을 보고 있거나 알림이 꺼짐 · 막힘)의 소리: 앱의 두 음 */
export async function soundForUser(): Promise<void> {
  if (!claimSound()) return
  // 이 창이 내지 못했으면 다른 창이 낼 수 있게 되돌린다
  if (!await playChime()) store.set(LAST_KEY, 0)
}

/** 앱을 연 뒤 처음 누를 때 소리 장치를 깨워 둔다 (그 뒤에는 누르지 않아도 소리가 난다). 치우는 함수를 돌려준다 */
export function armSound(): () => void {
  const off = () => { window.removeEventListener('pointerdown', arm); window.removeEventListener('keydown', arm) }
  const arm = () => { if (soundOn()) void wake().then((c) => { if (c) off() }) }
  window.addEventListener('pointerdown', arm)
  window.addEventListener('keydown', arm)
  return off
}
