import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AWAY_MS, DOWN_MS, eventLink, keepLink, OPEN_MS, RETRY_MS, watchDevice } from './eventLink'

class Fake {
  onopen: (() => void) | null = null; onclose: (() => void) | null = null; onmessage: ((m: { data: string }) => void) | null = null
  closed = false
  close() { this.closed = true }
}
let made: Fake[] = []
const last = () => made[made.length - 1]!
const start = () => {
  const again = vi.fn(), got = vi.fn()
  return { again, got, link: keepLink(() => { const s = new Fake(); made.push(s); return s as unknown as WebSocket }, got, again) }
}
beforeEach(() => { made = []; vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('실시간 알림의 연결', () => {
  it('끊기면 다시 붙고, 붙은 뒤에 한 번 다시 읽는다', () => {
    const { again, link } = start()
    last().onopen?.()
    expect(again).not.toHaveBeenCalled()
    last().onclose?.()
    vi.advanceTimersByTime(RETRY_MS)
    expect(made).toHaveLength(2)
    last().onopen?.()
    expect(again).toHaveBeenCalledTimes(1)
    link.close()
  })
  it('소리 없이 죽은 연결도 renew가 버리고 새로 붙는다. 버린 연결은 더 듣지 않는다', () => {
    const { again, got, link } = start()
    const dead = last()
    dead.onopen?.()
    link.renew()
    expect(dead.closed).toBe(true)
    expect(made).toHaveLength(2)
    dead.onclose?.(); dead.onmessage?.({ data: '{}' })
    vi.advanceTimersByTime(RETRY_MS)
    expect(made).toHaveLength(2)
    expect(got).not.toHaveBeenCalled()
    last().onopen?.()
    expect(again).toHaveBeenCalledTimes(1)
    link.close()
  })
  it('답 없는 연결 시도는 오래 기다리지 않고 다시 한다', () => {
    const { link } = start()
    vi.advanceTimersByTime(OPEN_MS + RETRY_MS)
    expect(made).toHaveLength(2)
    link.close()
  })
  it('잠깐 끊긴 것은 알리지 않고, 이어지지 않으면 알리고, 붙으면 거둔다', () => {
    const { link } = start()
    last().onopen?.()
    last().onclose?.()
    vi.advanceTimersByTime(DOWN_MS - 1)
    expect(eventLink.down()).toBe(false)
    vi.advanceTimersByTime(1)
    expect(eventLink.down()).toBe(true)
    last().onopen?.()
    expect(eventLink.down()).toBe(false)
    link.close()
  })
  it('그만 받으면 다시 붙지 않고 알림도 남기지 않는다', () => {
    const { link } = start()
    last().onclose?.()
    link.close()
    vi.advanceTimersByTime(60_000)
    expect(made).toHaveLength(1)
    expect(eventLink.down()).toBe(false)
  })
})

describe('기기가 깨어나거나 네트워크가 바뀔 때', () => {
  const device = () => { const win = new EventTarget(), doc = Object.assign(new EventTarget(), { visibilityState: 'visible' }), renew = vi.fn(); return { win, doc, renew, stop: watchDevice(renew, win, doc) } }
  const show = (d: ReturnType<typeof device>, v: string) => { d.doc.visibilityState = v; d.doc.dispatchEvent(new Event('visibilitychange')) }
  it('오래 떠났다 돌아오면 새로 붙고, 잠깐이면 그대로 둔다', () => {
    const d = device()
    show(d, 'hidden'); vi.advanceTimersByTime(AWAY_MS - 1); show(d, 'visible')
    expect(d.renew).not.toHaveBeenCalled()
    show(d, 'hidden'); vi.advanceTimersByTime(AWAY_MS); show(d, 'visible')
    expect(d.renew).toHaveBeenCalledTimes(1)
    d.stop()
  })
  it('네트워크가 끊기거나 이어지면 새로 붙는다. 멈추면 듣지 않는다', () => {
    const d = device()
    d.win.dispatchEvent(new Event('offline')); d.win.dispatchEvent(new Event('online'))
    expect(d.renew).toHaveBeenCalledTimes(2)
    d.stop()
    d.win.dispatchEvent(new Event('online'))
    expect(d.renew).toHaveBeenCalledTimes(2)
  })
})
