// 중앙이 카드로 제안할 수 있는 설정의 목록 (명세 139)
import { describe, expect, it } from 'vitest'
import { DEFAULT_AGENT_SETTINGS, SCREEN_EVERY } from './agent-settings.js'
import { CLAUDE_START_MODEL, type ChatAgents, type ChatModels } from './contract/agentChatsItems.js'
import { KIND_ACCOUNT, type ClaudeAccounts } from './contract/claudeAccounts.js'
import type { PluginRow, PluginsView } from './contract/plugins.js'
import type { AgentSettings, AiKeyView, CodexStatus } from './contract/settings.js'
import { APP_SETTINGS, BROWSER_SAVE, extensionSettings, FOLLOW_DEFAULT, isScreenOnly, SETTING_SAVES, settingOf, START_MODEL, type CardSetting, type SettingSources } from './setting-list.js'
import { DEFAULT_UI } from './ui-settings.js'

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
    for (const s of APP_SETTINGS) if (!isScreenOnly(s)) expect(s.read({}), s.key).toBeUndefined()
    // 로그인 · 비밀 값 · 자료의 자리 · 한 번 하는 일은 화면만 연다
    expect(APP_SETTINGS.filter(isScreenOnly).map((s) => s.key)).toEqual(['agent-sign-in', 'next-accounts', 'outside-accounts', 'data-places', 'personal-repo', 'work-folder', 'devices', 'phone', 'app-isolation', 'agent-tools', 'environment-access', 'common-rules', 'update-now', 'backup', 'storage', 'documents'])
  })
})

describe('나머지 설정', () => {
  const agent = (id: string, more: Partial<ChatAgents['agents'][number]> = {}) => ({ id, name: id, installed: true, login: true, ...more }) as ChatAgents['agents'][number]
  const auto = (every: number) => ({ mode: 'auto' as const, every })
  const got = (agents: Partial<AgentSettings> = {}): Partial<SettingSources> => ({
    settings: { ui: DEFAULT_UI }, 'settings/agents': { ...DEFAULT_AGENT_SETTINGS, ...agents },
    'settings/sync': { publish: auto(30), pull: auto(600), update: { mode: 'manual', every: 7200 }, restart: 2700, available: { publish: true, pull: true, update: true }, keeper: { on: false } },
    'settings/ai-key': { key: null, saved: { gemini: '9999' } } as AiKeyView, 'settings/codex': { installed: true, login: true } as CodexStatus,
    'multi-device': { on: true, awake: false }, 'agent-chats/agents': { agents: [agent('claude-code'), agent('codex'), agent('gemini', { login: false })] },
    'agent-chats/models': { models: [{ value: 'default', name: '기본', efforts: [] }, { value: 'opus', name: 'Opus', efforts: ['low', 'medium', 'high'] }] as unknown as ChatModels['models'] },
    browser: { chats: true, feedback: false, sound: false },
  })
  const cards = APP_SETTINGS.filter((s): s is CardSetting => !isScreenOnly(s) && !s.sources[0].endsWith('-accounts'))
  const values = (key: string, g = got()) => card(key).read(g)!.choices.map((x) => x.value)

  it('지금 값은 고를 값에 있고, 저장하는 길은 사용자의 화면만 받는 길이다. 어느 값이나 바꿀 칸을 하나 이상 보낸다', () => {
    for (const s of cards) {
      const now = s.read(got())
      expect(now, s.key).toBeDefined()
      if (now!.choices.length) expect(now!.choices.map((x) => x.value), s.key).toContain(now!.value)
      expect(new Set(now!.choices.map((x) => x.value)).size, s.key).toBe(now!.choices.length)
      for (const { value } of now!.choices) {
        const { method, url, body } = s.save(value)
        expect([...SETTING_SAVES, `PUT ${BROWSER_SAVE}`], s.key).toContain(`${method} ${url}`)
        expect(Object.keys(body).length, `${s.key} ${value}`).toBeGreaterThan(0)
        expect(JSON.parse(JSON.stringify(body)), `${s.key} ${value}`).toEqual(body)
      }
    }
    for (const s of APP_SETTINGS) if (!isScreenOnly(s) && s.sources[0].endsWith('-accounts')) expect(SETTING_SAVES).toContain(`POST ${s.save('x').url}`)
    expect(START_MODEL).toBe(CLAUDE_START_MODEL)
  })

  it('권한을 넓히거나 묻지 않고 하는 일을 늘리거나 돈이 드는 값에는 위험이 있다 (C7)', () => {
    const warned = (key: string, g = got()) => card(key).read(g)!.choices.filter((x) => x.warns.length).map((x) => x.value)
    const narrow = got({ kinds: { ...DEFAULT_AGENT_SETTINGS.kinds, project: { trust: 'ask' } } })
    expect(Object.fromEntries(cards.map((s) => [s.key, warned(s.key)] as const).filter(([, v]) => v.length))).toEqual({
      'outside-permission': ['auto'], 'terminal-central': ['on'], 'terminal-project': ['on'], 'terminal-app': ['on'], questions: ['instant', 'daily'], instructions: ['instant', 'daily'], 'server-sync': ['on'], review: ['on'],
      'feedback-pick': ['instant'], 'feedback-merge': ['green'], 'screen-every': SCREEN_EVERY.filter((n) => n).map(String), 'feedback-helper': ['1', '2', '3'], 'answer-ai': ['gemini'],
    })
    expect(warned('start-free-project', narrow)).toEqual(['on'])
    expect(card('start-free-project').read(narrow)!.value).toBe('off')
    expect(values('start-free-project')).toEqual([])
    // 돈이 드는 AI는 설정 화면에서 앱 비밀번호로
    expect(card('answer-ai').read(got())!.choices.find((x) => x.value === 'gemini')!.screen).toBe('password')
  })

  it('저장한 키의 끝 네 자도 목록의 값에 옮기지 않는다 (C8)', () => {
    expect(JSON.stringify(cards.map((s) => s.read(got())))).not.toContain('9999')
  })

  it('서버의 값을 읽지 못한 컴퓨터는 서버에서 정하는 값을 지어내지 않는다', () => {
    const away = got({ place: { server: 'studio', error: '닿지 않음' } }), synced = got({ sync: 'on', place: { server: 'studio', error: '닿지 않음' } })
    expect(card('feedback-pick').read(away)).toBeUndefined()
    expect(card('default-effort').read(away)).toBeDefined()
    expect(card('default-effort').read(synced)).toBeUndefined()
    expect(card('questions').read(synced)!.value).toBe('manual')
  })

  it('로그인하지 않은 에이전트는 고를 수 없고, 이 앱에서 하지 않는 일에는 고를 값이 없다', () => {
    expect(values('default-agent')).toEqual(['claude-code', 'codex'])
    expect(values('default-agent', got({ agent: 'gemini' }))[0]).toBe('gemini')
    expect(values('default-effort')).toEqual(['low', 'medium', 'high'])
    expect(values('app-update')).toEqual(['manual', '600', '3600', '86400', '7200'])
    expect(values('app-restart')).toEqual([])
    expect(card('app-update').save('3600').body).toEqual({ update: { mode: 'auto', every: 3600 } })
    expect(card('default-model').save('opus').body).toEqual({ kinds: { base: { model: 'opus', effort: null } } })
    const off = got(); off['settings/sync'] = { ...off['settings/sync']!, available: { publish: false, pull: false, update: false } }
    expect(values('sync-pull', off)).toEqual([])
    // 서버를 정해 둔 동안에는 여러 기기로 쓰기를 끄지 못한다
    expect(values('multi-device', { 'multi-device': { on: true, locked: 'server' } })).toEqual(['on'])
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
