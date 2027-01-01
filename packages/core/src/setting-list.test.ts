// 중앙이 카드로 제안할 수 있는 설정의 목록 (명세 139)
import { describe, expect, it } from 'vitest'
import { KIND_ACCOUNT, type ClaudeAccounts } from './contract/claudeAccounts.js'
import type { PluginRow, PluginsView } from './contract/plugins.js'
import { APP_SETTINGS, extensionSettings, FOLLOW_DEFAULT, isScreenOnly, settingOf, type CardSetting } from './setting-list.js'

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
    expect(got.choices.map((x) => [x.value, x.label.ko, x.screen, x.warns.length])).toEqual([['default', '이 컴퓨터 · Max', undefined, 0], ['a1', '콘솔', 'password', 1], ['a2', '새 계정', undefined, 1]])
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
    expect(picked.choices[0]).toMatchObject({ value: FOLLOW_DEFAULT, screen: 'password' })
  })

  it('다른 응답만 읽었으면 값을 지어내지 않는다', () => {
    expect(card('codex-default-account').read({ 'claude-accounts': accounts() })).toBeUndefined()
    expect(APP_SETTINGS.filter(isScreenOnly).map((s) => s.key)).toEqual(['agent-sign-in', 'next-accounts'])
  })
})

describe('확장의 켜기 · 끄기', () => {
  const w = (s: string) => ({ ko: s, en: s })
  const row = (id: string, more: Partial<PluginRow> = {}): PluginRow => ({ id, name: w(`이름 ${id}`), summary: w('설명'), stage: 'experiment', installed: false, requires: [], requiredBy: [], keeps: [], version: '0.1.0', reads: [], writes: [], places: [], settings: [], tools: [], ...more })
  const view = (...plugins: PluginRow[]): PluginsView => ({ plugins, later: false, groupRoom: false })
  const read = (v: PluginsView, id = 'a') => card(`extension:${id}`).read({ plugins: v })
  const values = (v: PluginsView, id = 'a') => read(v, id)!.choices.map((x) => x.value)

  it('확장마다 설정 하나가 생기고, 이름 · 설명 · 위험은 그 확장이 적은 것이다. 위험은 켤 때만 보인다', () => {
    const v = view(row('a', { risks: [w('자료가 나갑니다.')] }), row('b', { installed: true }))
    expect(extensionSettings(v).map((s) => [s.key, s.page])).toEqual([['extension:a', '#/settings/features/a'], ['extension:b', '#/settings/features/b']])
    const got = read(v)!
    expect(got).toMatchObject({ value: 'off', name: w('이름 a'), effect: w('설명.') })
    expect(got.choices.map((x) => [x.value, x.warns])).toEqual([['on', [w('자료가 나갑니다.')]], ['off', []]])
    expect(read(v, 'b')!.value).toBe('on')
    expect(card('extension:a').save('on')).toEqual({ method: 'PUT', url: '/api/plugins/a', body: { installed: true } })
    expect(card('extension:a').save('off').body).toEqual({ installed: false })
  })

  it('함께 켜지는 확장을 알리고, 설치가 필요한 확장은 설정 화면에서 켠다', () => {
    const on = (v: PluginsView) => read(v)!.choices.find((x) => x.value === 'on')!
    expect(on(view(row('a', { requires: ['b', 'c'] }), row('b'), row('c', { installed: true }))).warns.map((x) => x.ko)).toEqual(['함께 켜집니다: 이름 b'])
    expect(on(view(row('a', { setup: true }))).screen).toBe('setup')
  })

  it('다른 확장이 쓰는 확장은 끄기가, 공개판에서 켤 수 없는 확장은 켜기가 없다', () => {
    expect(values(view(row('a', { installed: true, requiredBy: ['b'] })))).toEqual(['on'])
    expect(values({ ...view(row('flow')), later: true }, 'flow')).toEqual(['off'])
    expect(values({ ...view(row('flow', { installed: true })), later: true }, 'flow')).toEqual(['on', 'off'])
  })

  it('없는 확장과 확장의 꼴이 아닌 열쇠에는 값이 없다', () => {
    expect(read(view(row('b')))).toBeUndefined()
    for (const k of ['extension:', 'extension:../x', 'extension:a/b', 'extension']) expect(settingOf(k), k).toBeUndefined()
  })
})
