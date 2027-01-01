import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

class Socket {
  static readonly OPEN = 1
  static all: Socket[] = []
  readyState = 0
  sent: string[] = []
  closed = false
  onopen: (() => void) | null = null
  onmessage: ((m: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  constructor() { Socket.all.push(this) }
  send(x: string) { this.sent.push(x) }
  close() { this.closed = true }
  open() { this.readyState = 1; this.onopen?.() }
}
const doc = Object.assign(new EventTarget(), { visibilityState: 'visible', documentElement: {} })
const show = (state: string) => { doc.visibilityState = state; doc.dispatchEvent(new Event('visibilitychange')) }
const last = () => { const s = Socket.all.at(-1); if (!s) throw new Error('no socket'); return s }

describe('실시간 알림의 연결', () => {
  let win: EventTarget
  beforeEach(() => {
    vi.useFakeTimers()
    Socket.all = []
    doc.visibilityState = 'visible'
    win = Object.assign(new EventTarget(), { setTimeout, clearTimeout, setInterval, clearInterval })
    vi.stubGlobal('window', win)
    vi.stubGlobal('document', doc)
    vi.stubGlobal('location', { protocol: 'https:', host: 'mac.tail0000.ts.net' })
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined, key: () => null, length: 0 })
    vi.stubGlobal('WebSocket', Socket)
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
  const start = async () => {
    const { subscribeEvents } = await import('./events')
    const seen = vi.fn(), again = vi.fn()
    return { seen, again, stop: subscribeEvents(seen, again) }
  }

  it('돌아왔을 때 서버가 답하면 그 연결을 그대로 쓴다', async () => {
    const { seen, again, stop } = await start()
    last().open()
    show('hidden'); show('visible')
    expect(last().sent).toEqual(['ping'])
    last().onmessage?.({ data: 'pong' })
    vi.advanceTimersByTime(20_000)
    expect(Socket.all).toHaveLength(1)
    expect(seen).not.toHaveBeenCalled()
    expect(again).not.toHaveBeenCalled()
    stop()
  })

  it('끊겼다는 알림 없이 죽은 연결은 새로 잇고, 놓친 것을 다시 읽는다', async () => {
    const { again, stop } = await start()
    const dead = last()
    dead.open()
    show('hidden'); show('visible')
    vi.advanceTimersByTime(5_000)
    expect(dead.closed).toBe(true)
    expect(Socket.all).toHaveLength(2)
    last().open()
    expect(again).toHaveBeenCalledTimes(1)
    stop()
  })

  it('다시 붙기를 기다리던 중에 네트워크가 돌아오면 바로 붙고, 둘로 늘지 않는다', async () => {
    const { stop } = await start()
    last().onclose?.()
    win.dispatchEvent(new Event('online'))
    expect(Socket.all).toHaveLength(2)
    vi.advanceTimersByTime(1_500)
    expect(Socket.all).toHaveLength(2)
    stop()
  })

  it('느린 길에서는 붙을 때까지 15초를 기다린다', async () => {
    const { stop } = await start()
    show('visible')
    vi.advanceTimersByTime(14_000)
    expect(Socket.all).toHaveLength(1)
    vi.advanceTimersByTime(1_000)
    expect(Socket.all).toHaveLength(2)
    stop()
  })

  it('잠깐 끊긴 것은 알리지 않고, 이어지지 않으면 알리고, 붙으면 거둔다', async () => {
    const { stop } = await start()
    const { eventLink } = await import('./events')
    last().open()
    last().onclose?.()
    vi.advanceTimersByTime(3_900)
    expect(eventLink.down()).toBe(false)
    vi.advanceTimersByTime(200)
    expect(eventLink.down()).toBe(true)
    last().open()
    expect(eventLink.down()).toBe(false)
    last().onclose?.()
    stop()
    vi.advanceTimersByTime(10_000)
    expect(eventLink.down()).toBe(false)
  })

  it('첫 연결이 붙는 중에 멈춰도 4초 뒤에 알린다', async () => {
    const { again, stop } = await start()
    const { eventLink } = await import('./events')
    vi.advanceTimersByTime(3_900)
    expect(eventLink.down()).toBe(false)
    vi.advanceTimersByTime(200)
    expect(eventLink.down()).toBe(true)
    last().open()
    expect(eventLink.down()).toBe(false)
    expect(again).not.toHaveBeenCalled()
    stop()
  })

  it('그만 받으면 더 묻거나 잇지 않는다', async () => {
    const { stop } = await start()
    last().open()
    stop()
    show('visible'); vi.advanceTimersByTime(60_000)
    expect(last().closed).toBe(true)
    expect(Socket.all).toHaveLength(1)
    expect(last().sent).toEqual([])
  })
})
