// 설정 제안 카드의 「추가 설명」 (명세 139 3절): 어느 컴퓨터의 값인지 적는다. 서버를 쓰는 맥에서는 읽고 저장하는 것이 서버의 값이다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SettingCard, type SettingCardItem } from './AgentSettingCard'
import type { Chat, ClaudeAccounts } from './api'
import { ACCOUNT_KEY } from './ClaudeAccountsSettings'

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
