// 설정 제안 카드의 「승인」이 실제로 하는 저장 (명세 139, settingSource.ts). 카드를 그려 단추의 일을 꺼내 누르고, 나간 요청과 사건을 차례로 본다
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_UI } from '@rw/core'
import type { Chat } from './api'
import { SettingCard, type SettingCardItem } from './AgentSettingCard'
import { qk } from './queries'
import { UI_SAVED } from './ui'

const shown = vi.hoisted((): { choices: { ui?: string; run(): void }[] } => ({ choices: [] }))
vi.mock('./AgentAskFrame', async (original) => ({
  ...await original<typeof import('./AgentAskFrame')>(),
  Choices: (p: { choices: typeof shown.choices }) => { shown.choices = p.choices; return null },
}))

const same = (s: string) => ({ ko: s, en: s })
const card = (setting: string, now: string, next: string): SettingCardItem => ({ kind: 'setting', at: '2027-01-01T00:00:00.000Z', id: 'c1', setting, name: same(setting), why: '까닭', warns: [], now: { value: now, label: same(now) }, next: { value: next, label: same(next) } })
const ALERTS = { chats: false, feedback: false, sound: false }

/** 나간 요청과 사건의 차례 */
let log: string[]
/** 저장한 것: 이 컴퓨터('')와 서버('?at=server') */
let saved: Record<string, Record<string, unknown>>
/** 저장을 거절한다 */
let refuse: boolean
let kept: Map<string, string>

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const settle = () => new Promise((r) => setTimeout(r, 20))

beforeEach(() => {
  log = []; refuse = false; kept = new Map()
  saved = { '': { ...DEFAULT_UI, theme: 'light', makeTable: 'tsv' }, '?at=server': { ...DEFAULT_UI, theme: 'light', makeTable: 'tsv' } }
  const page = new EventTarget()
  page.addEventListener(UI_SAVED, () => log.push('UI_SAVED'))
  vi.stubGlobal('window', page)
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) })
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET', at = url.includes('?') ? url.slice(url.indexOf('?')) : ''
    log.push(`${method} ${url}`)
    if (url.endsWith('/setting-card')) { log.push(`답 ${JSON.parse(String(init?.body)).answer}`); return reply({ chat: { id: 'central', items: [] } }) }
    if (method === 'PUT') {
      if (refuse) return reply({ error: '저장하지 못함' }, 400)
      Object.assign(saved[at]!, JSON.parse(String(init?.body)).ui)
    }
    return reply({ ui: saved[at] })
  })
})
afterEach(() => { vi.unstubAllGlobals() })

/** remote = 중앙이 서버에서 돈다 · local = 이 컴퓨터에서 도는 대화 */
async function approve(it: SettingCardItem, { remote = false, local = false } = {}) {
  const client = new QueryClient(), errors: string[] = []
  client.setQueryData(qk.chatPlace, { server: { machine: 'studio', label: 'Studio', this: !remote }, remote, live: true, checked: true, open: false })
  for (const at of ['', '?at=server']) client.setQueryData(qk.settingSource('settings', at), { ui: saved[at] })
  client.setQueryData(qk.settingSource('browser', ''), ALERTS)
  // 화면에 떠 있는 카드를 대신해 같은 값을 보고 있는다: 다시 읽으라고 하면 GET이 나간다
  const watch = ['', '?at=server'].map((at) => new QueryObserver(client, { queryKey: qk.settingSource('settings', at), staleTime: Infinity, queryFn: () => fetch(`/api/settings${at}`).then((r) => r.json()) }).subscribe(() => undefined))
  renderToStaticMarkup(<QueryClientProvider client={client}><SettingCard chat={{ id: 'central', ...(local && { local }) } as Chat} it={it} onError={(m) => errors.push(m)} /></QueryClientProvider>)
  const press = shown.choices.find((c) => c.ui === '설정 승인 버튼')
  expect(press).toBeDefined()
  expect(log).toEqual([])
  press!.run()
  await settle()
  for (const stop of watch) stop()
  return errors
}
const puts = () => log.filter((x) => x.startsWith('PUT'))

describe('카드의 승인', () => {
  it.each([['alert-chats', 'rw-agent-notify'], ['alert-feedback', 'rw-feedback-notify'], ['alert-sound', 'rw-agent-sound']])('알림(%s)은 이 브라우저에만 적고, 서버에는 카드의 답만 보낸다', async (key, item) => {
    for (const k of ['rw-agent-notify', 'rw-feedback-notify', 'rw-agent-sound']) kept.set(k, 'false')
    // 중앙이 서버에서 돌아도 이 브라우저의 값이다
    expect(await approve(card(key, 'off', 'on'), { remote: true })).toEqual([])
    expect(Object.fromEntries(kept)).toMatchObject({ 'rw-agent-notify': 'false', 'rw-feedback-notify': 'false', 'rw-agent-sound': 'false', [item]: 'true' })
    expect(log).toEqual(['POST /api/agent-chats/central/setting-card', '답 changed'])
  })

  it('중앙이 서버에서 돌면 서버의 값을 읽고 저장하며, 이 화면의 모양은 다시 입히지 않는다', async () => {
    expect(await approve(card('makeTable', 'tsv', 'csv'), { remote: true })).toEqual([])
    expect(log[0]).toBe('GET /api/settings?at=server')
    expect(puts()).toEqual(['PUT /api/settings?at=server'])
    expect([saved['?at=server']!.makeTable, saved['']!.makeTable]).toEqual(['csv', 'tsv'])
    expect(log).toContain('답 changed')
    expect(log).not.toContain('UI_SAVED')
  })

  it.each([['이 컴퓨터에서 도는 대화', 'makeTable', 'tsv', 'csv', { remote: true, local: true }], ['서버를 쓰지 않는 컴퓨터', 'makeTable', 'tsv', 'csv', {}], ['서버에서 도는 중앙이 제안한 화면 모양', 'theme', 'light', 'dark', { remote: true }]])('%s의 저장에는 서버의 표시가 없다. 답을 알린 뒤에 화면의 모양을 입힌다', async (_, key, now, next, where) => {
    expect(await approve(card(key, now, next), where)).toEqual([])
    expect(puts()).toEqual(['PUT /api/settings'])
    expect([saved['']![key], saved['?at=server']![key]]).toEqual([next, now])
    expect(log.filter((x) => x === 'UI_SAVED')).toHaveLength(1)
    expect(log.indexOf('UI_SAVED')).toBeGreaterThan(log.indexOf('답 changed'))
    expect(log.indexOf('답 changed')).toBeGreaterThan(log.indexOf('PUT /api/settings'))
  })

  it.each([['이 컴퓨터', 'theme', 'light', 'dark', {}, ''], ['서버', 'makeTable', 'tsv', 'csv', { remote: true }, '?at=server']] as const)('%s의 저장이 거절되면 변경함으로 답하지 않고, 까닭을 알리고, 값을 다시 읽는다', async (_, key, now, next, where, at) => {
    refuse = true
    expect(await approve(card(key, now, next), where)).toEqual(['저장하지 못함'])
    expect(log).toEqual([`GET /api/settings${at}`, `PUT /api/settings${at}`, `GET /api/settings${at}`])
    expect(saved[at]![key]).toBe(now)
  })
})
