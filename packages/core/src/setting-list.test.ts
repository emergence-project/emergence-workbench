// 중앙이 카드로 제안할 수 있는 설정의 목록 (명세 139)
import { describe, expect, it } from 'vitest'
import { KIND_ACCOUNT, type ClaudeAccounts } from './contract/claudeAccounts.js'
import { APP_SETTINGS, FOLLOW_DEFAULT, isScreenOnly, settingOf, type CardSetting } from './setting-list.js'

const accounts = (more: Partial<ClaudeAccounts> = {}): ClaudeAccounts => ({
  kind: 'claude', base: 'default', cli: true, roles: { central: 'default' }, unset: ['central'],
  accounts: [
    { id: 'default', name: '이 컴퓨터', plan: 'Max', email: 'someone@example.com', login: true, limits: { at: '2026-12-26T00:00:00', five: { used: 12.4 }, week: { used: 91 } } },
    { id: 'a1', name: '콘솔', type: 'console', login: true, cost: '쓴 만큼 요금을 냅니다' },
    { id: 'a2', name: '새 계정', login: false, signing: { url: 'https://example.com/login?code=secret' } },
  ],
  ...more,
})
const card = (key: string) => settingOf(key) as CardSetting

describe('설정의 목록', () => {
  it('열쇠는 겹치지 않고, 「기본을 따름」은 계정 라우트가 받는 값과 같다', () => {
    expect(new Set(APP_SETTINGS.map((s) => s.key)).size).toBe(APP_SETTINGS.length)
    expect(FOLLOW_DEFAULT).toBe(KIND_ACCOUNT)
  })

  it('돈이 들 수 있는 계정과 로그인하지 않은 계정의 위험을 밝히고, 이메일과 로그인 주소는 옮기지 않는다', () => {
    const got = card('claude-default-account').read({ 'claude-accounts': accounts() })!
    expect(got.value).toBe('default')
    expect(got.choices.map((x) => [x.value, x.label.ko, x.screen, x.warns.length])).toEqual([['default', '이 컴퓨터 · Max', undefined, 0], ['a1', '콘솔', true, 1], ['a2', '새 계정', undefined, 1]])
    expect(got.choices[0]!.note?.ko).toBe('쓴 한도: 5시간 12% · 이번 주 91%')
    expect(got.choices[0]!.fine).toBeDefined()
    expect(got.choices[1]!.fine).toBeUndefined()
    expect(JSON.stringify(got)).not.toMatch(/someone@|secret/)
  })

  it('중앙이 쓸 계정은 고르지 않았으면 「기본을 따름」이고, 기본 계정에 돈이 들면 그 위험도 따른다', () => {
    const central = card('central-account')
    expect(central.read({ 'claude-accounts': accounts() })!.value).toBe(FOLLOW_DEFAULT)
    const picked = central.read({ 'claude-accounts': accounts({ base: 'a1', unset: [], roles: { central: 'a2' } }) })!
    expect(picked.value).toBe('a2')
    expect(picked.choices[0]).toMatchObject({ value: FOLLOW_DEFAULT, screen: true })
  })

  it('다른 응답만 읽었으면 값을 지어내지 않는다', () => {
    expect(card('codex-default-account').read({ 'claude-accounts': accounts() })).toBeUndefined()
    expect(APP_SETTINGS.filter(isScreenOnly).map((s) => s.key)).toEqual(['agent-sign-in', 'next-accounts'])
  })
})
