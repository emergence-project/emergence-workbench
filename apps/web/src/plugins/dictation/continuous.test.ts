import { expect, it, vi } from 'vitest'
import { record, type Caption } from './record'

// Feed frames directly so the exercise covers buffer rotation, even with no microphone.
let windows = 0
vi.mock('../../api/http', () => ({
  BY_USER: {},
  json: (value: unknown) => value,
  req: async (_: string, { body }: { body: ArrayBuffer }) => {
    expect(body.byteLength).toBeLessThanOrEqual(24 * 16000 * 4)
    if (body.byteLength >= 12 * 16000 * 4) windows++
    return { text: 'part' + windows, fix: '' }
  },
}))

it('370초 분량의 무음이 이어져도 직접 멈출 때 한 번만 종료한다', async () => {
  let tick = () => {}
  let frame = (_event: { data: Float32Array }) => {}
  const stop = vi.fn()
  const track = { stop, addEventListener() {} }
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] }
  const captions: Caption[] = []
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => stream } })
  vi.stubGlobal('window', { clearInterval, setInterval: (run: () => void) => { tick = run } })
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('AudioContext', class {
    sampleRate = 16000
    audioWorklet = { addModule: async () => {} }
    async resume() {}
    async close() {}
    createMediaStreamSource() { return { connect() {} } }
  })
  vi.stubGlobal('AudioWorkletNode', class {
    port = { close() {}, set onmessage(f: typeof frame) { frame = f } }
    connect() {}
    disconnect() {}
  })
  try {
    const session = record(f => captions.push(f), () => {})
    const flush = () => new Promise(resolve => setTimeout(resolve, 0))
    await flush()
    for (let seconds = 0; seconds < 370; seconds++) {
      frame({ data: new Float32Array(16000) })
      tick()
      await flush()
    }
    expect(stop).not.toHaveBeenCalled()
    expect(captions.at(-1)?.phase).toBe('recording')
    await session.stop()
    await session.stop()
    expect(stop).toHaveBeenCalledTimes(1)
    expect(captions.filter(f => f.phase === 'review')).toHaveLength(1)
    expect(windows).toBeGreaterThan(30)
    expect(captions.at(-1)?.incomplete).toBe(false)
  } finally { vi.unstubAllGlobals() }
})
