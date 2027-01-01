// 설정 제안 카드의 「추가 설명」 (명세 139 3절): 어느 컴퓨터의 값인지 적는다. 서버를 쓰는 맥에서는 읽고 저장하는 것이 서버의 값이다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SettingCard, type SettingCardItem } from './AgentSettingCard'
import { DEFAULT_AGENT_SETTINGS, DEFAULT_UI } from '@rw/core'
import { APP_VIEW_MANIFEST } from '@rw/core/plugins/app-view'
import type { Chat, ClaudeAccounts, PluginRow, PluginsView } from './api'
import { ACCOUNT_KEY } from './ClaudeAccountsSettings'
import { qk } from './queries'

const same = (s: string) => ({ ko: s, en: s })
const card: SettingCardItem = {
  kind: 'setting', at: '2026-12-29T00:00:00.000Z', id: 'c1', setting: 'claude-default-account', name: same('Claude 기본 계정'), warns: [], why: '한도가 거의 찼습니다',
  now: { value: 'default', label: same('첫째') }, next: { value: 'a1', label: same('둘째') },
}
const book = (place?: ClaudeAccounts['place']): ClaudeAccounts => ({ kind: 'claude', cli: true, base: 'default', roles: {}, accounts: [{ id: 'default', name: '첫째', login: true }, { id: 'a1', name: '둘째', login: true }], ...(place && { place }) })
function draw(place?: ClaudeAccounts['place'], it: SettingCardItem = card) {
  const client = new QueryClient()
  client.setQueryData(ACCOUNT_KEY.claude, book(place))
  return renderToStaticMarkup(<QueryClientProvider client={client}><SettingCard chat={{ id: 'central' } as Chat} it={it} onError={() => undefined} /></QueryClientProvider>)
}

describe('어느 컴퓨터의 값인가', () => {
  it('서버를 쓰는 맥에서는 서버의 이름을, 서버가 없으면 이 컴퓨터를 적는다', () => {
    expect(draw({ server: 'Studio' })).toContain('서버(Studio)의 값입니다.')
    expect(draw({ server: 'Studio' })).not.toContain('이 컴퓨터의 값입니다.')
    expect(draw()).toContain('이 컴퓨터의 값입니다.')
  })

  it('서버에 닿지 않아 이 컴퓨터의 값을 읽었으면 서버의 값이라고 적지 않고 까닭을 경고로 보인다', () => {
    const html = draw({ server: 'Studio', error: '서버(Studio)에 닿지 않아 이 컴퓨터의 계정을 보입니다: 끊김' })
    expect(html).toContain('닿지 않아 이 컴퓨터의 계정을 보입니다')
    expect(html).toContain('설정 카드 경고')
    expect(html).not.toContain('의 값입니다.')
  })

  it('값이 없는 설정(설정 화면만 여는 카드)에는 적지 않는다', () => {
    const { now: _now, next: _next, ...rest } = card
    expect(draw({ server: 'Studio' }, { ...rest, setting: 'agent-sign-in', screen: true })).not.toContain('의 값입니다.')
  })
})

describe('나머지 설정', () => {
  const place = (remote: boolean) => ({ server: { machine: 'studio', label: 'Studio', this: !remote }, remote, live: true, checked: true, open: false })
  const ui = (theme: 'light' | 'dark') => ({ ui: { ...DEFAULT_UI, theme, makeTable: theme === 'dark' ? 'csv' : 'tsv' } })
  /** here · server = 이 컴퓨터와 서버의 화면 설정 */
  function drawUi(it: SettingCardItem, { remote = true, local = false } = {}) {
    const client = new QueryClient()
    client.setQueryData(qk.chatPlace, place(remote))
    client.setQueryData(qk.settingSource('settings', ''), ui('light'))
    client.setQueryData(qk.settingSource('settings', '?at=server'), ui('dark'))
    client.setQueryData(qk.settingSource('browser', ''), { chats: false, feedback: true, sound: false })
    return renderToStaticMarkup(<QueryClientProvider client={client}><SettingCard chat={{ id: 'central', ...(local && { local }) } as Chat} it={it} onError={() => undefined} /></QueryClientProvider>)
  }
  const { now: _now, ...noNow } = card
  const before = (html: string) => /설정 변경 전"><span>([^<]*)/.exec(html)?.[1]

  it('화면 모양은 서버에서 도는 중앙의 카드여도 이 컴퓨터의 값이고, 카드에 없던 「변경 전」을 이 화면의 값으로 보인다', () => {
    const html = drawUi({ ...noNow, setting: 'theme', name: same('테마'), next: { value: 'system', label: same('시스템 따름') } })
    expect(before(html)).toBe('라이트')
    expect(html).toContain('이 컴퓨터의 값입니다.')
    expect(html).toContain('설정 승인 버튼')
  })

  it('만드는 형식은 중앙이 도는 서버의 값이다. 이 컴퓨터에서 도는 대화면 이 컴퓨터의 값이다', () => {
    const it_: SettingCardItem = { ...noNow, setting: 'makeTable', name: same('표 형식'), next: { value: 'auto', label: same('자동') } }
    const far = drawUi(it_)
    expect(before(far)).toBe('csv')
    expect(far).toContain('서버(Studio)의 값입니다.')
    expect(before(drawUi(it_, { local: true }))).toBe('tsv')
    expect(before(drawUi(it_, { remote: false }))).toBe('tsv')
  })

  it('알림은 이 브라우저의 값이라고 적는다', () => {
    const html = drawUi({ ...noNow, setting: 'alert-chats', name: same('대화 알림'), next: { value: 'on', label: same('켜짐') } })
    expect(before(html)).toBe('꺼짐')
    expect(html).toContain('이 브라우저의 값입니다.')
  })

  it('권한을 넓히는 값은 위험을 경고로 밝히고, 돈이 드는 AI는 승인 대신 설정 열기만 있다', () => {
    const client = new QueryClient()
    client.setQueryData(qk.chatPlace, place(false))
    client.setQueryData(qk.settingSource('settings/agents', ''), DEFAULT_AGENT_SETTINGS)
    client.setQueryData(qk.settingSource('settings/ai-key', ''), { key: null, saved: { gemini: '9999' } })
    client.setQueryData(qk.settingSource('settings/codex', ''), { installed: false })
    const show = (it: SettingCardItem) => renderToStaticMarkup(<QueryClientProvider client={client}><SettingCard chat={{ id: 'central' } as Chat} it={it} onError={() => undefined} /></QueryClientProvider>)
    const wide = show({ ...card, setting: 'outside-permission', name: same('권한'), now: { value: 'ask', label: same('묻기') }, next: { value: 'auto', label: same('자동') } })
    expect(wide).toContain('권한이 넓어집니다')
    expect(wide).toContain('설정 카드 경고')
    expect(wide).toContain('설정 승인 버튼')
    const paid = show({ ...card, setting: 'answer-ai', name: same('AI'), now: { value: 'computer', label: same('이 컴퓨터의 Claude') }, next: { value: 'gemini', label: same('Gemini API') } })
    expect(paid).toContain('돈을 냅니다')
    expect(paid).toContain('앱 비밀번호')
    expect(paid).not.toContain('설정 승인 버튼')
    // 키의 끝 네 자는 카드에 나오지 않는다
    expect(paid).not.toContain('9999')
  })
})

describe('확장의 켜기', () => {
  const [risk] = APP_VIEW_MANIFEST.risks!
  const it_: SettingCardItem = { ...card, setting: 'extension:app-view', name: APP_VIEW_MANIFEST.name, now: { value: 'off', label: same('꺼짐') }, next: { value: 'on', label: same('켜짐') } }
  const { id, name, summary, risks, stage, version } = APP_VIEW_MANIFEST
  const view = (more: Partial<PluginRow> = {}): PluginsView => ({ later: false, groupRoom: false, plugins: [{ id, name, summary, ...(risks && { risks }), stage, version, installed: false, requires: [], requiredBy: [], keeps: [], reads: [], writes: [], places: [], settings: [], tools: [], ...more }] })
  /** here · server = 이 컴퓨터와 서버의 확장. remote = 중앙이 서버에서 돈다 */
  function drawExt({ remote = false, local = false, here = view(), server = view() }) {
    const client = new QueryClient()
    client.setQueryData(qk.chatPlace, { server: { machine: 'studio', label: 'Studio', this: !remote }, remote, live: true, checked: true, open: false })
    client.setQueryData(qk.plugins, here)
    client.setQueryData(qk.pluginsAtServer, server)
    return renderToStaticMarkup(<QueryClientProvider client={client}><SettingCard chat={{ id: 'central', ...(local && { local }) } as Chat} it={it_} onError={() => undefined} /></QueryClientProvider>)
  }

  it('추가 설명에 확장의 설명과 위험이 보인다. 위험은 경고로 한 번만 적고, 설정 화면의 설명 글과 같은 말이다', () => {
    const html = drawExt({})
    expect(html).toContain(summary.ko)
    expect(html.split(risk!.ko)).toHaveLength(2)
    expect(html).toContain('설정 카드 경고')
    expect(html).toContain('설정 승인 버튼')
    expect(html).toContain('이 컴퓨터의 값입니다.')
  })

  it('서버에서 도는 중앙의 카드는 서버의 확장을 보이고, 이 컴퓨터에서 도는 대화의 카드는 이 컴퓨터의 것을 보인다', () => {
    const server = view({ summary: same('서버의 설명.') })
    const far = drawExt({ remote: true, server })
    expect(far).toContain('서버(Studio)의 값입니다.')
    expect(far).toContain('서버의 설명.')
    expect(far).not.toContain('설정 자리 열기')
    expect(drawExt({ remote: true, local: true, server })).not.toContain('서버의 설명.')
  })

  it('설치가 필요한 확장은 승인 대신 설정 열기만 있다', () => {
    const html = drawExt({ here: view({ setup: true }) })
    expect(html).toContain('설정 열기 버튼')
    expect(html).not.toContain('설정 승인 버튼')
    expect(html).toContain('설치한 뒤 켭니다')
    expect(html).not.toContain('앱 비밀번호')
  })
})
