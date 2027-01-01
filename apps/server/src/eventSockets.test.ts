// 실시간 알림 연결: 다른 컴퓨터의 앱 서버가 붙인 연결은 「열린 창」으로 세지 않는다 (11/29 0½단계)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { DEVICE_KEY_HEADER } from './deviceServer.js'
import { EventSockets, fromOtherServer } from './eventSockets.js'

let tmp = ''
afterEach(() => { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }) })

describe('실시간 알림 연결', () => {
  it('기기 열쇠 머리가 붙은 연결은 다른 컴퓨터의 앱 서버다', () => {
    expect(fromOtherServer({ [DEVICE_KEY_HEADER]: 'k' })).toBe(true)
    expect(fromOtherServer({ cookie: 'a=b' })).toBe(false)
  })

  it('살아 있는지 묻는 화면에 답하고, 다른 말에는 답하지 않는다 (12/29)', () => {
    const got: string[] = []
    let hear: (d: unknown) => void = () => undefined
    new EventSockets().add({ readyState: 1, send: (d) => { got.push(d) }, on: (_e, f) => { hear = f } }, false)
    hear(Buffer.from('ping')); hear('{"type":"x"}')
    expect(got).toEqual(['pong'])
  })

  it('알림은 모두에게 보내고, 열린 창은 브라우저 연결만 센다. 닫힌 연결은 빼고', () => {
    const got: string[] = []
    const sock = (name: string, readyState = 1) => ({ readyState, send: (d: string) => { got.push(`${name}:${d}`) } })
    const s = new EventSockets()
    const win = sock('창'), relay = sock('맥북 서버'), closed = sock('닫힌 창', 3)
    s.add(win, false); s.add(relay, true); s.add(closed, false)
    expect(s.windows()).toBe(1)
    s.send('x')
    expect(got).toEqual(['창:x', '맥북 서버:x'])
    // 터미널 읽기의 물음은 다른 컴퓨터의 앱 서버에만 (12/31)
    expect(s.sendRelays('y')).toBe(1)
    expect(got.slice(2)).toEqual(['맥북 서버:y'])
    s.delete(win)
    expect(s.windows()).toBe(0)
    s.delete(relay)
    got.length = 0
    s.send('y')
    expect(got).toEqual([])
  })

  it('보내다 던지는 연결은 그 연결만 빼고, 나머지 연결에는 계속 보낸다 (안정성 검토 #20)', () => {
    const got: string[] = []
    const s = new EventSockets()
    const broken = { readyState: 1, send: () => { throw new Error('closing') } }
    const ok = { readyState: 1, send: (d: string) => { got.push(d) } }
    s.add(broken, false); s.add(ok, false)
    expect(() => s.send('x')).not.toThrow()
    expect(got).toEqual(['x'])
    expect(s.windows()).toBe(1)
  })

  it('서버: 다른 컴퓨터의 앱 서버가 /api/events에 붙으면 알림을 그대로 받는다 (자기 창에 다시 알리려고)', async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-events-'))
    const dir = path.join(tmp, 'feedback')
    fs.mkdirSync(dir, { recursive: true })
    // 피드백을 읽을 때 받기가 새 것을 가져오면 열린 연결에 알린다 (feedbackRoutes.test.ts와 같은 길)
    const feedbackSync = async () => { fs.writeFileSync(path.join(dir, 'status.yaml'), 'x:\n  state: 반영\n'); return { ok: true } }
    const app = buildApp({ configDir: path.join(tmp, 'config'), feedbackDir: dir, feedbackSync })
    await app.ready()
    const ws = await app.injectWS('/api/events', { headers: { host: '127.0.0.1:5174', [DEVICE_KEY_HEADER]: 'k' } })
    const got = new Promise<string>((resolve) => ws.on('message', (d: Buffer) => resolve(d.toString())))
    expect((await app.inject({ method: 'GET', url: '/api/feedback/all' })).statusCode).toBe(200)
    expect(JSON.parse(await got)).toEqual({ type: 'feedback', research: null })
    ws.terminate()
    await app.close()
  })
})
