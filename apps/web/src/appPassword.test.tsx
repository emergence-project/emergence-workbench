// 앱 비밀번호의 화면 (명세 140): 맨 위 줄의 세 상태, 비밀번호 칸(컴퓨터 · 폰), 지울 것의 이름, 요청에 싣는 자리
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { accountApi } from './api/account'
import { passwordApi } from './api/appPassword'
import { claudeAccountsApi, codexAccountsApi } from './api/claudeAccounts'
import { devicesApi } from './api/devices'
import { googleApi } from './api/google'
import { nextAccountsApi } from './api/nextAccounts'
import { settingsCalls } from './api/settings'
import { PasswordError } from './api/http'
import { nextLines, PasswordField, PasswordRow, savedLabel, usePasswordInput, waitText } from './appPassword'
import { qk } from './queries'

const plain = (html: string) => html.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|')
const row = (v: Parameters<typeof PasswordRow>[0]['v']) => plain(renderToStaticMarkup(<PasswordRow v={v} onOpen={() => {}} />))
const field = (v: object) => {
  const client = new QueryClient()
  client.setQueryData(qk.appPassword, v)
  const Probe = () => <PasswordField input={usePasswordInput('키는 바꾸지 않았습니다.')} />
  return renderToStaticMarkup(<QueryClientProvider client={client}><Probe /></QueryClientProvider>)
}
afterEach(() => { vi.unstubAllGlobals() })

describe('앱 비밀번호의 화면', () => {
  it('맨 위 줄은 정하기 전 · 정한 뒤 · 확인할 수 없을 때를 가린다', () => {
    expect(row({ state: 'none', here: true })).toContain('없음|')
    expect(row({ state: 'none', here: true })).toContain('비밀번호 정하기')
    expect(row({ state: 'set', here: true })).toContain('비밀번호 바꾸기')
    expect(row({ state: 'lost', here: true })).toContain('새로 정하기')
    // 깨졌으면 까닭과, 새로 정할 때 지워지는 것을 먼저 알린다
    expect(row({ state: 'lost', here: true })).toContain('로그인과 키가 지워집니다')
    expect(row({ state: 'lost', here: true })).not.toContain('먼저 정해야')
    expect(row({ state: 'lost', here: false })).toContain('앱이 도는 컴퓨터에서 새로 정하세요')
    // 폰에서는 처음 정하지 못한다
    expect(row({ state: 'none', here: false })).not.toContain('비밀번호 정하기')
    expect(row({ state: 'none', here: false })).toContain('앱이 도는 컴퓨터에서 먼저')
  })

  it('비밀번호 칸은 가린 칸이고, 폰에는 「잊었을 때」 링크 대신 글이 있다', () => {
    const here = field({ state: 'set', here: true }), phone = field({ state: 'set', here: false })
    expect(here).toContain('type="password"')
    expect(here).toContain('잊었을 때')
    expect(phone).not.toContain('잊었을 때')
    expect(phone).toContain('잊었으면 컴퓨터에서 새로 정합니다')
  })

  it('기다리는 동안 칸을 막고 남은 분을 보인다', () => {
    const until = new Date(Date.now() + 3.5 * 60_000).toISOString()
    expect(field({ state: 'set', here: true, until })).toMatch(/disabled=""[^>]*>[\s\S]*여러 번 틀렸습니다\. 4분 뒤에 다시 넣을 수 있습니다\./)
    expect(waitText(new Date(1000).toISOString(), 0)).toContain('1분 뒤')
  })

  it('지울 것을 갈래마다 한 줄로 적는다', () => {
    expect(savedLabel({ kind: 'claude', count: 2, names: ['Pro', '콘솔'] })).toEqual({ label: 'Claude 계정 2개', meta: 'Pro · 콘솔' })
    expect(savedLabel({ kind: 'google', count: 1, names: ['a@example.com'] }).label).toBe('구글 로그인')
  })

  it('대화가 넘어갈 로그인에 돈이 들 수 있거나 확인하지 못했을 때만 한 줄로 알린다', () => {
    const claude = { kind: 'claude' as const, count: 1, names: ['Pro'] }, codex = { kind: 'codex' as const, count: 1, names: ['Plus'] }
    expect(nextLines([claude, codex])).toEqual([])
    expect(nextLines([{ ...claude, next: 'paid' }, codex])).toEqual(['Claude 대화는 기기 기본 로그인으로 넘어가고, 쓴 만큼 돈이 들 수 있습니다.'])
    expect(nextLines([{ ...claude, next: 'unknown' }, { ...codex, next: 'unknown' }])).toEqual(['Claude · Codex 대화는 기기 기본 로그인으로 넘어가고, 돈이 드는지는 확인하지 못했습니다.'])
  })

  it('비밀번호는 요청의 몸에만 싣고 주소에는 싣지 않으며, 거절된 까닭을 창이 읽는다', async () => {
    const seen: { url: string; init: RequestInit }[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      seen.push({ url, init })
      return new Response(JSON.stringify({ error: '비밀번호가 틀립니다', password: { why: 'wrong' } }), { status: 403, headers: { 'content-type': 'application/json' } })
    })
    const e = await settingsCalls.removeAiKey('claude', 'only-for-tests').catch((x: unknown) => x)
    expect(e).toBeInstanceOf(PasswordError)
    expect(e).toMatchObject({ why: 'wrong' })
    expect(seen[0]?.url).not.toContain('only-for-tests')
    expect(seen[0]?.init.body).toBe('{"appPassword":"only-for-tests"}')
  })

  it('비밀번호를 묻는 일마다 화면이 몸에만 싣는다', async () => {
    const seen: { url: string; body: unknown }[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => { seen.push({ url, body: JSON.parse(String(init.body)) }); return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }) })
    const P = 'only-for-tests'
    const calls: (() => Promise<unknown>)[] = [
      () => passwordApi.check(P), () => settingsCalls.loginCodex(P), () => settingsCalls.switchCodex(P),
      ...[claudeAccountsApi, codexAccountsApi].flatMap((a) => [() => a.add(P, '둘'), () => a.login('x', P), () => a.setLimit('x', 80, P), () => a.remove('x', P), () => a.setRole('base', 'x', P)]),
      () => accountApi.login(P), () => accountApi.logout(P), () => nextAccountsApi.set([], P),
      () => googleApi.setClient('a', 'b', P), () => googleApi.removeClient(P), () => googleApi.disconnect(P), () => googleApi.addCalendar(P, 'https://example.com/a.ics'), () => googleApi.removeCalendar('x', P),
      () => devicesApi.makeServer(P), () => devicesApi.logout('x', P), () => devicesApi.removeAccount('x', 'claude', 'y', P), () => devicesApi.accountJob('x', { op: 'login', kind: 'claude', id: 'y' }, P),
    ]
    for (const c of calls) await c()
    expect(seen).toHaveLength(calls.length)
    for (const r of seen) { expect(r.body, r.url).toMatchObject({ appPassword: P }); expect(r.url).not.toContain(P) }
  })
})
