import { afterEach, expect, it, vi } from 'vitest'
import { reportScreenError } from './appHistory'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

it('화면이 그리다 낸 오류를 앱 이력에 알리고, 잇달아 난 같은 오류는 한 번만 알린다', () => {
  vi.useFakeTimers()
  const sent: { url: string; init: RequestInit }[] = []
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => { sent.push({ url, init }); return Promise.reject(new Error('off')) })
  const e = new Error('Cannot read properties of null')
  reportScreenError(e, '\n    at Foo')
  reportScreenError(e, '\n    at Foo')
  reportScreenError(e, null, 'flow/info')
  expect(sent.map((x) => x.url)).toEqual(['/api/app-history/screen', '/api/app-history/screen'])
  expect(JSON.parse(String(sent[0]!.init.body))).toMatchObject({ message: e.message, stack: expect.stringContaining('at Foo') })
  expect(JSON.parse(String(sent[1]!.init.body))).toMatchObject({ at: 'flow/info' })
  expect(new Headers(sent[0]!.init.headers).get('x-rw-screen')).toBe('1')
  vi.advanceTimersByTime(10_000)
  reportScreenError(e)
  expect(sent).toHaveLength(3)
})
