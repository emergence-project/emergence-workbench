// Google 줄과 「Google로 연결」 창 (12/30 사용자 결정, 시안 google-connect): 기기의 설치 · 연결에 따라 할 일 하나만 보인다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { AcpAgents } from './AcpAgents'
import { GoogleDialog, GoogleRow, googleState } from './GoogleConnect'
import { qk } from './queries'

type Row = Record<string, unknown>
const AT = '2026-12-30T00:00:00.000Z'
const agy = (more: Row = {}): Row => ({ id: 'x-Antigravity', name: 'Antigravity', installed: true, version: '1.6.4', custom: true, builtin: true, ...more })
/** here = 이 컴퓨터의 목록, server = 서버의 목록 */
const client = (here: Row[], server: Row[] = here) => {
  const c = new QueryClient()
  c.setQueryData(qk.chatPlace, { remote: true, server: { machine: 'studio', label: 'Mac mini' } })
  c.setQueryData(qk.agentKindsHere, here)
  c.setQueryData(qk.agentKinds, server)
  return c
}
const text = (h: string) => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
const row = (c: QueryClient, at?: string) => renderToStaticMarkup(<QueryClientProvider client={c}><table><GoogleRow roles={false} {...(at && { at })} onSaved={() => {}} /></table></QueryClientProvider>)

describe('Google 줄', () => {
  it('상태: 없음 → 확인 전 → 로그인 필요 · 실패 · 연결됨', () => {
    expect(googleState(undefined)).toBe('missing')
    expect(googleState({ installed: false })).toBe('missing')
    expect(googleState({ installed: true })).toBe('new')
    for (const state of ['login', 'error', 'ok'] as const) expect(googleState({ installed: true, checked: { at: AT, state } })).toBe(state)
  })
  it('없으면 「Google로 연결」, 로그인 전이면 로그인, 연결됐으면 확인', () => {
    const missing = row(client([agy({ installed: false })]))
    expect(text(missing)).toContain('이 컴퓨터에 Antigravity가 없습니다'); expect(missing).toContain('data-ui="Google로 연결"')
    expect(row(client([agy({ checked: { at: AT, state: 'login' } })]))).toContain('data-ui="Google 로그인"')
    const ok = row(client([agy({ checked: { at: AT, state: 'ok' } })]))
    expect(text(ok)).toContain('Antigravity로 연결됨'); expect(ok).toContain('data-ui="Google 연결 확인"')
  })
  it('서버의 줄은 서버의 목록을 읽고, 설치와 로그인은 그 기기에서 하라고 알린다', () => {
    const h = row(client([agy({ checked: { at: AT, state: 'ok' } })], [agy({ installed: false })]), 'Mac mini')
    expect(text(h)).toContain('Mac mini에 Antigravity가 없습니다'); expect(text(h)).toContain('설치와 로그인은 Mac mini의 앱에서')
    expect(h).not.toContain('data-ui="Google로 연결"')
  })
})

describe('「Google로 연결」 창', () => {
  // 창은 연 곳의 초점을 기억한다
  beforeAll(() => { vi.stubGlobal('document', { activeElement: null, body: {} }) }); afterAll(() => { vi.unstubAllGlobals() })
  const none = () => {}
  const draw = (p: Partial<Parameters<typeof GoogleDialog>[0]>) => renderToStaticMarkup(<GoogleDialog state="missing" busy={false} terminal install="curl agy" onSaved={none} onClose={none} onInstall={none} onLogin={none} onCheck={none} {...p} />)
  const button = (h: string, ui: string) => new RegExp(`<button[^>]*data-ui="${ui}"[^>]*>`).exec(h)?.[0]
  it('설치 전에는 설치 명령을 보이고 로그인 · 확인은 막힌다', () => {
    const h = draw({})
    expect(h).toContain('curl agy'); expect(button(h, '설치 명령 터미널에 넣기')).toBeDefined()
    for (const ui of ['Google 터미널 로그인', 'Google 연결 확인']) expect(button(h, ui)).toContain('disabled')
  })
  it('깔렸으면 설치 단추가 없고 로그인할 수 있다', () => {
    const h = draw({ state: 'login' })
    expect(button(h, '설치 명령 터미널에 넣기')).toBeUndefined(); expect(button(h, 'Google 터미널 로그인')).not.toContain('disabled')
  })
  it('터미널이 없는 화면은 명령을 복사한다', () => expect(button(draw({ terminal: false }), '설치 명령 터미널에 넣기')).toBeUndefined())
})

describe('기기의 에이전트', () => {
  const open = (id: string, name: string): Row => ({ id, name, installed: true, custom: true })
  const draw = (at: 'here' | 'server' | 'other', name: string) => renderToStaticMarkup(<QueryClientProvider client={client([agy(), open('x-OpenCode', 'OpenCode')], [agy(), open('x-Grok', 'Grok')])}><AcpAgents at={at} name={name} nameEn={name} onSaved={() => {}} /></QueryClientProvider>)
  it('고른 기기의 목록을 그 이름으로 보인다. 기본 제공에는 삭제가 없다', () => {
    const here = draw('here', '이 컴퓨터'), server = draw('server', 'Mac mini')
    expect(text(here)).toContain('이 컴퓨터의 에이전트'); expect(text(here)).toContain('OpenCode'); expect(text(here)).not.toContain('Grok')
    expect(text(server)).toContain('Mac mini의 에이전트'); expect(text(server)).toContain('Grok'); expect(text(server)).not.toContain('OpenCode')
    expect(here.match(/data-ui="에이전트 삭제"/g)).toHaveLength(1)
  })
  it('목록을 읽을 수 없는 기기는 이 컴퓨터의 것을 대신 보이지 않는다', () => {
    const h = draw('other', 'MacBook')
    expect(text(h)).toContain('MacBook의 에이전트는 그 기기의 앱에서'); expect(text(h)).not.toContain('OpenCode'); expect(h).not.toContain('<button')
  })
})
