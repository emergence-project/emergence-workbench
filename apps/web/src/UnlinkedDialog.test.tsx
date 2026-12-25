import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { UNLINKED_HEADER } from '@rw/core/contract/phone'
import { appLink, linkPage, relinkHow, req, windowMayStayOut } from './api/http'
import { UnlinkedBody, UnlinkedDialog } from './UnlinkedDialog'

const saved = new Map<string, string>()
const refuse = () => new Response('{"error":"x"}', { status: 401, headers: { [UNLINKED_HEADER]: '1' } })
const answer = (f: (url: string, init: RequestInit) => Response | Promise<Response>) => vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => f(url, init)))
const relinked = async () => { answer(() => Response.json({ key: 'new' })); await linkPage() }

beforeEach(() => {
  saved.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => { saved.set(k, v) }, removeItem: (k: string) => { saved.delete(k) } })
})
afterEach(async () => { await relinked(); vi.unstubAllGlobals() })

describe('앱 열쇠가 없어 거절당한 창', () => {
  it('다른 401(바깥 서비스의 로그인)에는 뜨지 않는다', async () => {
    answer(() => Response.json({ error: '구글 로그인이 끝났습니다' }, { status: 401 }))
    expect((await req('/api/google/events')).status).toBe(401)
    expect(appLink.lost()).toBe(false)
    expect(renderToStaticMarkup(<UnlinkedDialog />)).toBe('')
  })

  it('여러 요청이 함께 거절돼도 한 번만 알린다', async () => {
    const seen = vi.fn()
    const stop = appLink.watch(seen)
    answer(refuse)
    await Promise.all([req('/api/a'), req('/api/b'), req('/api/c', { method: 'POST' })])
    await req('/api/d')
    expect(appLink.lost()).toBe(true)
    expect(seen).toHaveBeenCalledTimes(1)
    stop()
  })

  it('열쇠를 다시 받으면 풀리고, 옛 열쇠로 보낸 늦은 거절로 다시 뜨지 않는다', async () => {
    answer(refuse)
    await req('/api/a')
    expect(await linkPage()).toBe(false)
    expect(appLink.lost()).toBe(true)
    let late = (_: Response) => {}
    answer((url) => (url === '/api/slow' ? new Promise<Response>((r) => { late = r }) : Response.json({ key: 'new' })))
    const slow = req('/api/slow')
    expect(await linkPage()).toBe(true)
    expect(appLink.lost()).toBe(false)
    late(refuse())
    await slow
    expect(appLink.lost()).toBe(false)
    // 새 열쇠도 거절당하면 다시 알린다
    answer(refuse)
    await req('/api/a')
    expect(appLink.lost()).toBe(true)
  })

  it('서버가 답하지 못하는 동안에는 이어진 것으로 보지 않는다', async () => {
    answer(refuse)
    await req('/api/a')
    answer(() => new Response('', { status: 503 }))
    await linkPage()
    expect(appLink.lost()).toBe(true)
  })
})

describe('다시 잇는 법', () => {
  it('설치한 앱과 다른 기기에는 명령을 보이지 않는다', () => {
    for (const x of [{ standalone: true }, { windows: true }, { standalone: false, host: 'mac.example.ts.net' }, { host: 'mac.example.ts.net' }, { windows: true, host: 'mac.example.ts.net' }]) {
      expect(relinkHow(x).commands).toEqual([])
      expect(relinkHow(x).text).not.toMatch(/pnpm|터미널/)
    }
    expect(relinkHow({ windows: true, host: 'mac.example.ts.net' }).text).toContain('QR')
  })
  it('맥 앱 창은 새로 만들기와 크롬으로 열기를, 브라우저는 그 브라우저를 잇는 명령을 보인다', () => {
    expect(relinkHow({ standalone: false }).commands).toEqual(['pnpm desktop:build', 'pnpm app:open:chrome'])
    expect(relinkHow({}).commands).toEqual(['pnpm app:open'])
    expect(relinkHow({ chrome: true }).commands).toEqual(['pnpm app:open:chrome'])
  })
  it('창의 글: 적던 글이 남아 있음 · 명령 그대로 · 아직이면 그렇게 알린다', () => {
    const html = renderToStaticMarkup(<UnlinkedBody how={relinkHow({})} still />)
    for (const x of ['적던 글은 이 창에 그대로 있습니다', '<code>pnpm app:open</code>', '아직 연결되지 않았습니다']) expect(html).toContain(x)
  })
  it('열쇠를 건네며 연 표시가 없는 맥 앱 창만 이어지지 않을 수 있다고 본다', () => {
    expect(windowMayStayOut(undefined)).toBeNull()
    expect(windowMayStayOut(true)).toBeNull()
    expect(windowMayStayOut(false)).toBe(true)
    saved.set('rw-window-key', 'true')
    expect(windowMayStayOut(false)).toBe(false)
  })
})
