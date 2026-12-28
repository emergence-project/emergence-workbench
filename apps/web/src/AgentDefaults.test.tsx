// 대화 기본 설정의 「계정 · 모델 · 노력」 하나 · 합친 안내 · 격리가 없는 대화의 권한 (명세 138)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_AGENT_SETTINGS, normalizeAgentSettings, type AgentSettings } from '@rw/core'
import { AgentDefaults, pickedChats } from './AgentDefaults'
import { accountNotice, settingsNotice } from './AgentMergeNotice'
import { OutsideCap } from './AgentPrefs'
import { UsageCard, usageUses } from './AgentUsageCard'
import type { ClaudeAccounts } from './api'
import { usesOf } from './ClaudeAccountsSettings'
import { qk } from './queries'

// 대화 목록은 서버 렌더링에서 읽지 못한다 (읽음 표시의 useSyncExternalStore)
vi.mock('./AgentChatParts', async (real) => ({ ...(await real<object>()), useChatList: () => ({ data: { chats: [] } }) }))

const chat = (extra: Record<string, unknown> = {}) => ({ id: 'c', rid: 'p', agent: 'claude-code', archived: false, account: 'work', accountBy: 'pick' as const, ...extra })
const accounts = [{ id: 'home', name: '집', login: true }, { id: 'work', name: '일', login: true, cost: '콘솔 계정입니다' }]
const unset = ['central', 'feedback', 'app', 'project'] as const
const book = (extra: Partial<ClaudeAccounts> = {}): ClaudeAccounts => ({ kind: 'claude', cli: true, accounts, roles: { central: 'home', feedback: 'home', app: 'home', project: 'home' }, base: 'home', unset: [...unset], ...extra })
const draw = (s: AgentSettings, claude = book()) => {
  const client = new QueryClient()
  client.setQueryData(qk.claudeAccounts, claude)
  client.setQueryData(qk.codexAccounts, book({ accounts: accounts.slice(0, 1) }))
  return renderToStaticMarkup(<QueryClientProvider client={client}><AgentDefaults s={s} save={() => undefined} locked={false} /></QueryClientProvider>)
}

describe('다른 계정을 직접 고른 대화', () => {
  it('따를 계정과 다른 계정을 직접 고른 대화를 센다', () => {
    expect(pickedChats([chat()], { claude: book() })).toHaveLength(1)
  })
  it('같은 계정 · 설정을 따른 대화 · 보관한 대화는 세지 않는다', () => {
    expect(pickedChats([chat({ account: 'home' }), chat({ accountBy: 'kind' }), chat({ archived: true })], { claude: book() })).toEqual([])
  })
  it('권한을 직접 고른 것만으로는 세지 않는다', () => {
    expect(pickedChats([chat({ accountBy: 'kind', modeBy: 'pick', mode: 'ask', write: 'notes' })], { claude: book() })).toEqual([])
  })
})

describe('계정 · 모델 · 노력', () => {
  it('기본값 한 벌만 보이고 종류의 줄은 없다', () => {
    const html = draw(DEFAULT_AGENT_SETTINGS)
    expect(html.match(/data-ui="기본 계정 줄"/g)).toHaveLength(2)
    expect(html.match(/data-ui="모델 고르기"/g)).toHaveLength(1)
    expect(html).not.toContain('프로젝트 대화')
    expect(html).not.toContain('합친 설정 안내')
  })
  it('쓰지 않게 된 값이 있으면 알리고, 본 뒤에는 보이지 않는다', () => {
    const s = normalizeAgentSettings({ kinds: { app: { model: 'claude-old-1', effort: 'max' } } })
    expect(draw(s)).toContain('data-ui="합친 값 안내"')
    expect(draw(s)).toContain('최대')
    expect(draw({ ...s, mergeSeen: true })).not.toContain('합친 값 안내')
  })
  it('Codex와 Gemini의 상한이 달랐으면 좁은 쪽을 쓴다고 알린다', () => {
    const s = normalizeAgentSettings({ per: { codex: { trust: 'auto' }, gemini: { trust: 'read' } } })
    expect(settingsNotice(s, (x) => x).join(' ')).toContain('더 좁은 쪽')
    expect(renderToStaticMarkup(<OutsideCap s={s} save={() => undefined} />)).toMatch(/<option value="read" selected="">/)
  })
})

describe('기본 계정으로 합친 안내', () => {
  it('기본 계정에 돈이 들 수 있으면 바꾸지 않았다고 알리고 단추로만 모은다', () => {
    const held = book({ base: 'work', roles: { central: 'work', feedback: 'work', app: 'home', project: 'work' }, unset: ['central', 'feedback', 'project'], old: { held: true, roles: { app: 'home' } } })
    const n = accountNotice('claude', held)!
    expect(n.name).toContain('바꾸지 않았습니다')
    expect(n.desc).toContain('콘솔 계정입니다')
    expect(n.desc).toContain('「집」')
    expect(draw(DEFAULT_AGENT_SETTINGS, held)).toContain('모두 기본 계정으로')
  })
  it('돈이 들지 않으면 합쳤다고만 알린다. 옛 값이 없으면 없다', () => {
    expect(accountNotice('claude', book({ old: { held: false, roles: { app: 'work' } } }))!.name).toContain('합쳤습니다')
    expect(accountNotice('claude', book())).toBeUndefined()
  })
})

describe('계정이 쓰이는 곳', () => {
  it('기본을 따르는 종류는 적지 않는다', () => {
    expect(usesOf(book(), 'home')).toEqual(['기본'])
    expect(usesOf(book({ roles: { central: 'work', feedback: 'home', app: 'home', project: 'home' }, unset: ['feedback', 'app', 'project'] }), 'work')).toEqual(['중앙'])
  })
  it('/usage 카드: 중앙 밖이 모두 이 계정이면 「기본」 하나', () => {
    expect(usageUses(['feedback', 'app', 'project'])).toEqual(['기본'])
    expect(usageUses(['central', 'feedback', 'app', 'project'])).toEqual(['기본', '중앙'])
    expect(usageUses(['app'])).toHaveLength(1)
  })
  it('/usage 카드: Codex 대화의 카드는 Codex를 적고, 옛 카드는 Claude 그대로 (12/28)', () => {
    const at = '2026-12-28T00:00:00.000Z', rows = [{ name: '이 컴퓨터', plan: 'Plus', roles: [], here: true, limits: { at, week: { used: 41 } } }, { name: '둘째', roles: [] }]
    const codex = renderToStaticMarkup(<UsageCard it={{ kind: 'usage', at, agent: 'codex', rows }} />)
    expect(codex).toContain('계정별 사용량 · Codex')
    expect(codex).toContain('이 컴퓨터 · Plus')
    expect(codex).toContain('Codex가 답하지 않았습니다')
    expect(codex).not.toContain('Claude')
    const old = renderToStaticMarkup(<UsageCard it={{ kind: 'usage', at, rows }} />)
    expect(old).toContain('<b>계정별 사용량</b>')
    expect(old).toContain('Claude Code가 답하지 않았습니다')
    expect(old).toContain('Claude가 알려 주지 않음')
  })
})
