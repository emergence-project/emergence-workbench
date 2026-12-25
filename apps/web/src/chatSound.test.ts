import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const osc = vi.fn()
let blocked = false
class FakeAudio {
  state = 'suspended'
  currentTime = 0
  destination = {}
  resume() { if (blocked) return new Promise<void>(() => {}); this.state = 'running'; return Promise.resolve() }
  createOscillator() { osc(); return { frequency: { value: 0 }, connect: (x: unknown) => x, start() {}, stop() {} } }
  createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (x: unknown) => x } }
}

describe('알림 소리 (피드백 12/18 23:22)', () => {
  let m: typeof import('./chatSound')
  beforeEach(async () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v) }, removeItem: (k: string) => { kept.delete(k) }, key: () => null, length: 0 })
    vi.stubGlobal('AudioContext', FakeAudio)
    vi.useFakeTimers({ now: 1_000_000 })
    vi.resetModules()
    osc.mockClear()
    blocked = false
    m = await import('./chatSound')
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('답할 것이 아니던 대화가 답할 것이 될 때만', () => {
    const was = new Map([['a', false], ['b', true]])
    expect(m.newlyAsks(was, new Map([['a', true], ['b', true]]))).toEqual(['a'])
    expect(m.newlyAsks(was, new Map([['a', false], ['b', true]]))).toEqual([])
    expect(m.newlyAsks(was, new Map([['new', true]]))).toEqual([])
  })
  it('처음에는 끔이라 앱도 OS 알림도 소리를 내지 않는다', async () => {
    expect(m.soundOn()).toBe(false)
    expect(m.claimSound()).toBe(false)
    await m.soundForUser()
    expect(osc).not.toHaveBeenCalled()
  })
  it('OS 알림이 소리를 맡았으면 앱의 두 음은 내지 않는다', async () => {
    m.setSoundOn(true)
    expect(m.claimSound()).toBe(true)
    expect(m.claimSound()).toBe(false)
    await m.soundForUser()
    expect(osc).not.toHaveBeenCalled()
  })
  it('켜면 한 번 내고, 잇달아 와도 겹쳐 내지 않는다', async () => {
    m.setSoundOn(true)
    await m.soundForUser()
    await m.soundForUser()
    expect(osc).toHaveBeenCalledTimes(2) // 두 음 = 소리 한 번
    vi.advanceTimersByTime(3000)
    await m.soundForUser()
    expect(osc).toHaveBeenCalledTimes(4)
  })
  it('브라우저가 막으면 기다리지 않고 그만둔다', async () => {
    m.setSoundOn(true)
    blocked = true
    const r = m.soundForUser()
    await vi.advanceTimersByTimeAsync(1000)
    await r
    expect(osc).not.toHaveBeenCalled()
    expect(m.claimSound()).toBe(true) // 다음 소식이나 다른 창이 바로 낼 수 있다
  })
})

// useAgentNotify가 소리를 가르는 분기: OS 알림음과 앱의 두 음이 함께 나거나 둘 다 빠지지 않게
describe('소리를 누가 낼지 (soundPlan)', () => {
  let plan: typeof import('./chatSound').soundPlan
  beforeEach(async () => { plan = (await import('./chatSound')).soundPlan })

  it('OS 알림이 뜨지 않으면(창을 봄 · 대화 알림 끔 · 막힘) 새로 기다리는 대화에 앱의 두 음', () => {
    expect(plan(new Set(['a']), [])).toEqual({ chime: true, loud: new Set() })
  })
  it('새로 기다리는 대화의 OS 알림이 뜨면 그 알림음에 맡기고 앱의 두 음은 내지 않는다', () => {
    expect(plan(new Set(['a']), ['a'])).toEqual({ chime: false, loud: new Set(['a']) })
  })
  it('새로 기다리는 대화와 답을 마친 대화가 함께 오면 기다리는 대화만 소리를 맡는다', () => {
    const p = plan(new Set(['a']), ['done', 'a'])
    expect(p.chime).toBe(false)
    expect([...p.loud]).toEqual(['a'])
    expect(p.loud.has('done')).toBe(false)
  })
  it('새로 기다리는 대화가 없으면 두 음도 없고 모든 알림이 소리 없이 뜬다', () => {
    expect(plan(new Set(), ['done', 'error'])).toEqual({ chime: false, loud: new Set() })
    expect(plan(new Set(), [])).toEqual({ chime: false, loud: new Set() })
  })
  it('새로 기다리는 대화의 알림이 없고 다른 대화의 알림만 뜨면 앱의 두 음', () => {
    expect(plan(new Set(['a']), ['done'])).toEqual({ chime: true, loud: new Set() })
  })
})
