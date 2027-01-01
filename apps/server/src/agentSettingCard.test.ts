// 설정 제안 카드 (명세 139): setting_propose는 카드를 열 뿐 아무것도 바꾸지 않고, 답은 화면의 사용자만 한다. 저장은 화면이 한다(apps/web/src/settingCard.test.ts)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_UI, SETTING_SAVES, settingOf, type CardSetting } from '@rw/core'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import type { SettingCard, SettingRows } from '@rw/core/contract/agentSettingCard'
import { APP_VIEW_MANIFEST } from '@rw/core/plugins/app-view'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { MAX_ITEMS } from './agentChatsStored.js'
import { centralMark, centralRelayed, draftSettingCard, settingRows, type SettingReader } from './agentSettingCard.js'
import { buildApp, type AppOptions } from './app.js'
import { machineName } from './backup.js'
import { DEVICE_KEY_HEADER, readServerConfig, writeServerConfig } from './deviceServer.js'
import { contractHeader } from './sharedContract.js'
import { fastPassword, SCREEN } from './testPassword.js'

/** 앱이 대화마다 여는 도구 서버 (routes/agentChats.ts mcpFor)와, 그 도구의 요청에 앱이 붙인 머리 */
const own = vi.hoisted(() => ({ make: undefined as undefined | ((appChat?: string, central?: boolean, chat?: string) => McpServer), more: [] as Record<string, string>[] }))
vi.mock('./agentMcpHttp.js', async (orig) => {
  const real = await orig<typeof import('./agentMcpHttp.js')>()
  return { ...real, registerChatMcp: ((app, make) => { own.make = make; return real.registerChatMcp(app, make) }) satisfies typeof real.registerChatMcp }
})
vi.mock('./injectFetch.js', async (orig) => {
  const real = await orig<typeof import('./injectFetch.js')>()
  return { ...real, injectFetch: ((app, more) => { own.more.push(more ?? {}); return real.injectFetch(app, more) }) satisfies typeof real.injectFetch }
})

const tmp: string[] = [], apps: ReturnType<typeof buildApp>[] = [], seen: RunInput[] = []
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close()
  for (const d of tmp.splice(0)) fs.rmSync(d, { recursive: true, force: true })
  seen.length = 0
})
const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
  seen.push(input)
  yield { type: 'session', id: 's1' }
  yield { type: 'text', text: 'ok' }
  if (input.prompt.includes('길게')) for (let i = 0; i < MAX_ITEMS + 5; i++) yield { type: 'text', text: `줄 ${i}` }
  yield { type: 'result', ok: true }
}
const AGENT = { 'x-rw-agent': 'claude-code' }
/** 화면이 아닌 요청들: 머리 없음, 에이전트 도구, 화면의 머리를 흉내 낸 에이전트 도구 */
const NOT_USER: Record<string, string>[] = [{}, AGENT, { ...AGENT, ...SCREEN }]
const KEY = 'claude-default-account'
/** 중앙 대화의 도구가 보내는 머리 */
const central = () => ({ ...AGENT, ...centralMark() })

async function setup(opened = true, more: Pick<AppOptions, 'backup' | 'chatPlace' | 'researchAutoPullMs' | 'recordsAutoPublishMs'> = {}) {
  const configDir = path.join(fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'settingcard-')), 'config')
  tmp.push(path.dirname(configDir))
  fs.mkdirSync(configDir)
  // 둘째 · 셋째는 로그인하지 않은 구독, 콘솔은 돈이 들 수 있는 계정
  fs.writeFileSync(path.join(configDir, 'claude-accounts.json'), JSON.stringify({ accounts: [{ id: 'a111111', name: '둘째' }, { id: 'a222222', name: '셋째' }, { id: 'a333333', name: '콘솔', type: 'console' }], roles: {} }))
  fs.writeFileSync(path.join(configDir, 'codex-accounts.json'), JSON.stringify({ accounts: [{ id: 'a444444', name: '넷째' }], roles: {} }))
  const app = buildApp({ configDir, agentRunner: runner, appPassword: fastPassword(configDir), ...more })
  apps.push(app)
  const make = own.make!
  /** 앱이 그 대화에 여는 도구로 부른다 */
  const tool = async (name: string, args: Record<string, unknown>, isCentral = true): Promise<string> => {
    const [a, b] = InMemoryTransport.createLinkedPair(), client = new Client({ name: 'claude-code', version: '0' })
    await (isCentral ? make(undefined, true) : make(undefined, false, 'c0')).connect(a)
    await client.connect(b)
    try { return ((await client.callTool({ name, arguments: args })).content as { text: string }[])[0]!.text } finally { await client.close() }
  }
  const call = (method: 'GET' | 'POST', url: string, payload?: object, headers: Record<string, string> = {}) => app.inject({ method, url, headers, ...(payload && { payload }) })
  let id = ''
  const chatOf = async (chat = id): Promise<Chat> => (await call('GET', `/api/agent-chats/${chat}`)).json().chat
  const idle = (chat = id) => vi.waitFor(async () => expect((await chatOf(chat)).state).toBe('idle'))
  if (opened) {
    const made = await call('POST', '/api/agent-central/messages', { text: '안녕' }, SCREEN)
    expect(made.statusCode, made.body).toBe(200)
    id = made.json().chat.id
    await idle()
  }
  const base = async () => (await call('GET', '/api/claude-accounts')).json().base as string
  /** 설정 화면과 같은 저장 */
  const save = (account: string) => call('POST', '/api/claude-accounts/roles', { role: 'base', id: account }, SCREEN)
  const ask = (setting: string, value?: string, why = '한도가 거의 찼습니다') => call('POST', '/api/agent-central/setting', { setting, why, ...(value && { value }) }, central())
  const answer = (payload: object, headers: Record<string, string> = SCREEN, chat = id) => call('POST', `/api/agent-chats/${chat}/setting-card`, payload, headers)
  const cards = async (chat = id) => (await chatOf(chat)).items.filter((x: ChatItem): x is SettingCard => x.kind === 'setting')
  const say = async (text: string) => { expect((await call('POST', '/api/agent-central/messages', { text }, SCREEN)).statusCode).toBe(200); await idle() }
  /** 중앙 새로 시작. 새 중앙의 id */
  const fresh = async (): Promise<string> => {
    const r = await call('POST', '/api/agent-central/fresh', { from: id, text: '넘길 요약' }, SCREEN)
    expect(r.statusCode, r.body).toBe(200)
    const next = r.json().chat.id as string
    expect(next).not.toBe(id)
    await idle(next)
    return next
  }
  return { app, id, call, chatOf, base, save, ask, answer, cards, say, tool, fresh }
}

describe('설정 제안 카드', () => {
  it('제안은 중앙 대화에 카드만 열고 설정을 바꾸지 않는다. 대화는 사용자 차례로 보인다', async () => {
    const s = await setup()
    const r = await s.ask(KEY, 'a111111')
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json()).toMatchObject({ name: 'Claude 기본 계정', screen: false, replaced: false })
    expect((await s.cards())[0]).toMatchObject({ setting: KEY, now: { value: 'default' }, next: { value: 'a111111', label: { ko: expect.stringContaining('둘째') } }, why: '한도가 거의 찼습니다' })
    expect(await s.base()).toBe('default')
    const row = (await s.call('GET', '/api/agent-chats')).json().chats.find((c: { id: string }) => c.id === s.id)
    expect(row).toMatchObject({ asks: true, waiting: { kind: 'question', text: '설정을 변경할까요? · Claude 기본 계정 · 한도가 거의 찼습니다' } })
  })

  it('목록은 지금 값과 고를 값을 알리고, 로그인처럼 값을 다루지 않는 설정에는 값이 없다', async () => {
    const s = await setup(false)
    const { settings } = (await s.call('GET', '/api/agent-central/settings', undefined, central())).json() as SettingRows
    const row = settings.find((x) => x.key === KEY)!
    expect(row.now).toBe('default')
    expect(row.choices!.map((x) => x.value)).toEqual(['default', 'a111111', 'a222222', 'a333333'])
    expect(row.choices!.find((x) => x.value === 'a333333')).toMatchObject({ screen: true, warns: [expect.stringContaining('돈이 들 수 있습니다')] })
    expect(settings.find((x) => x.key === 'agent-sign-in')).not.toHaveProperty('choices')
    // 중앙 대화가 없으면 카드를 열 곳이 없다
    expect((await s.ask(KEY, 'a111111')).statusCode).toBe(409)
  })

  it('목록에 없는 설정, 고를 수 없는 값, 지금과 같은 값, 화면만 여는 설정의 값은 거절하고 카드를 열지 않는다', async () => {
    const s = await setup()
    for (const k of ['no-such-setting', 'extension:no-such', 'extension:../x']) expect((await s.ask(k, 'on')).statusCode, k).toBe(404)
    for (const [k, v] of [[KEY, undefined], [KEY, 'gone'], [KEY, 'default'], ['agent-sign-in', 'a111111']] as const) expect((await s.ask(k, v)).statusCode, `${k} ${v}`).toBe(400)
    expect(await s.cards()).toEqual([])
  })

  it('확장 켜기: 제안만으로는 꺼진 그대로이고, 카드에 그 확장이 적은 위험이 담긴다. 에이전트가 직접 켜는 요청은 거절하고, 화면이 켠 뒤에만 변경함으로 적는다', async () => {
    const s = await setup(), key = 'extension:app-view', url = '/api/plugins/app-view'
    const on = async () => (await s.call('GET', '/api/plugins')).json().plugins.find((p: { id: string }) => p.id === 'app-view').installed as boolean
    const put = (headers: Record<string, string>, installed = true) => s.app.inject({ method: 'PUT', url, headers, payload: { installed } })
    const { settings } = (await s.call('GET', '/api/agent-central/settings', undefined, central())).json() as SettingRows
    expect(settings.find((x) => x.key === key)).toMatchObject({ name: APP_VIEW_MANIFEST.name.ko, now: 'off', choices: [{ value: 'on', warns: APP_VIEW_MANIFEST.risks!.map((x) => x.ko) }, { value: 'off', warns: [] }] })
    const card = (await s.ask(key, 'on')).json().card as string
    expect((await s.cards())[0]).toMatchObject({ setting: key, name: APP_VIEW_MANIFEST.name, now: { value: 'off' }, next: { value: 'on' }, warns: APP_VIEW_MANIFEST.risks })
    for (const h of [AGENT, { ...AGENT, ...SCREEN }, central()]) for (const v of [true, false]) expect((await put(h, v)).statusCode).toBe(403)
    expect(await on()).toBe(false)
    expect((await s.answer({ card, answer: 'changed' })).statusCode).toBe(409)
    expect((await put(SCREEN)).statusCode).toBe(200)
    expect((await s.answer({ card, answer: 'changed' })).statusCode).toBe(200)
    expect(await on()).toBe(true)
    // 거절하면 켜진 그대로다
    const off = (await s.ask(key, 'off')).json().card as string
    expect((await s.answer({ card: off, answer: 'drop' })).statusCode).toBe(200)
    expect(await on()).toBe(true)
  })

  it('사용자가 아니면 답하지 못한다: 에이전트의 요청, 화면을 흉내 낸 에이전트, 중앙의 chat_answer, 다른 대화의 말', async () => {
    const s = await setup()
    const card = (await s.ask(KEY, 'a111111')).json().card as string
    for (const h of NOT_USER) for (const answer of ['changed', 'opened', 'drop']) expect((await s.answer({ card, answer }, h)).statusCode).toBe(403)
    // chat_answer의 길은 이 카드를 답할 물음으로 보지 않는다
    expect((await s.call('POST', `/api/agent-chats/${s.id}/answer`, { ask: card, answer: 'allow' }, AGENT)).statusCode).toBeGreaterThanOrEqual(400)
    // 계정을 직접 바꾸는 요청도 전처럼 거절한다
    for (const h of NOT_USER) expect((await s.call('POST', '/api/claude-accounts/roles', { role: 'base', id: 'a111111' }, h)).statusCode).toBe(403)
    await s.say('승인')
    expect((await s.cards())[0]!.answer).toBeUndefined()
    expect(await s.base()).toBe('default')
  })

  it('승인: 화면이 저장한 뒤에만 변경함으로 적고, 답은 한 번뿐이다', async () => {
    const s = await setup()
    const card = (await s.ask(KEY, 'a111111')).json().card as string
    expect((await s.answer({ card, answer: 'changed' })).statusCode).toBe(409)
    expect((await s.cards())[0]!.answer).toBeUndefined()
    // 제안한 뒤 다른 값으로 바뀐 것을 보고 다시 승인하면, 카드에는 바꾸기 바로 전의 값이 남는다
    expect((await s.save('a222222')).statusCode).toBe(200)
    expect((await s.save('a111111')).statusCode).toBe(200)
    expect((await s.answer({ card, answer: 'changed', before: { value: 'a222222', label: { ko: '셋째', en: '셋째' } } })).statusCode).toBe(200)
    expect((await s.cards())[0]).toMatchObject({ answer: 'changed', now: { value: 'a222222' }, next: { value: 'a111111' } })
    expect((await s.answer({ card, answer: 'drop' })).statusCode).toBe(409)
    expect(await s.base()).toBe('a111111')
  })

  it('거절하면 설정은 그대로다. 답은 대화를 깨우지 않고 다음 말 앞에 한 번만 전한다', async () => {
    const s = await setup()
    const card = (await s.ask(KEY, 'a111111')).json().card as string, n = seen.length
    expect((await s.answer({ card, answer: 'drop' })).statusCode).toBe(200)
    expect(await s.base()).toBe('default')
    expect(seen).toHaveLength(n)
    await s.say('이어서')
    await s.say('또')
    expect(seen.slice(n).map((x) => JSON.stringify(x).includes(`Settings card ${card}`))).toEqual([true, false])
  })

  it('돈이 들 수 있는 계정은 위험을 밝히고 「설정 열기」만 있는 카드가 된다. 앱 비밀번호 없이는 저장되지 않는다', async () => {
    const s = await setup()
    const r = (await s.ask(KEY, 'a333333')).json()
    expect(r.screen).toBe(true)
    expect((await s.cards())[0]).toMatchObject({ screen: true, warns: [{ ko: expect.stringContaining('돈이 들 수 있습니다') }] })
    expect((await s.save('a333333')).statusCode).toBeGreaterThanOrEqual(400)
    expect(await s.base()).toBe('default')
  })

  it('로그인은 값 없이 설정 화면을 여는 카드다. 연 것은 바뀐 것으로 전하지 않는다', async () => {
    const s = await setup()
    const card = (await s.ask('agent-sign-in')).json().card as string
    const it = (await s.cards())[0]!
    expect(it).toMatchObject({ screen: true, warns: [] })
    expect(it).not.toHaveProperty('next')
    expect((await s.answer({ card, answer: 'changed' })).statusCode).toBe(409)
    expect((await s.answer({ card, answer: 'opened' })).statusCode).toBe(200)
    const n = seen.length
    await s.say('이어서')
    expect(JSON.stringify(seen[n])).toContain('do not assume it changed')
  })

  it('대화의 줄이 한도를 넘어 잘려도 답하지 않은 카드는 남고, 답한 카드는 잘린다', async () => {
    const s = await setup()
    const old = (await s.ask(KEY, 'a111111')).json().card as string
    expect((await s.answer({ card: old, answer: 'drop' })).statusCode).toBe(200)
    const card = (await s.ask(KEY, 'a111111')).json().card as string
    await s.say('길게')
    const c = await s.chatOf()
    expect(c.trimmed).toBeGreaterThan(0)
    expect((await s.cards()).map((x) => [x.id, x.answer])).toEqual([[card, undefined]])
    expect((await s.answer({ card, answer: 'drop' })).statusCode).toBe(200)
  })

  it('같은 설정의 새 제안만 답하지 않은 옛 카드를 대신하고, 같은 제안은 카드를 더하지 않는다', async () => {
    const s = await setup()
    const first = (await s.ask(KEY, 'a111111')).json().card
    expect((await s.ask(KEY, 'a111111')).json()).toMatchObject({ card: first, replaced: false })
    expect((await s.ask('central-account', 'a111111')).json().replaced).toBe(false)
    expect((await s.ask(KEY, 'a222222')).json().replaced).toBe(true)
    expect((await s.cards()).map((x) => [x.setting, x.answer])).toEqual([[KEY, 'withdrawn'], ['central-account', undefined], [KEY, undefined]])
  })

  it('중앙을 새로 시작하면 답하지 않은 카드만 새 중앙으로 옮겨 가고, 답한 카드는 옛 중앙에 남는다. 새 중앙에서 답한다', async () => {
    const s = await setup()
    const done = (await s.ask(KEY, 'a111111')).json().card as string
    expect((await s.answer({ card: done, answer: 'drop' })).statusCode).toBe(200)
    const open = (await s.ask(KEY, 'a222222')).json().card as string
    const next = await s.fresh()
    expect((await s.cards(next)).map((x) => [x.id, x.answer])).toEqual([[open, undefined]])
    expect((await s.cards()).map((x) => [x.id, x.answer])).toEqual([[done, 'dropped']])
    expect((await s.answer({ card: open, answer: 'drop' }, SCREEN, next)).statusCode).toBe(200)
  })
})

describe('목록의 설정 모두 (명세 139 C3 · C5)', () => {
  const rows = async (s: Awaited<ReturnType<typeof setup>>) => ((await s.call('GET', '/api/agent-central/settings', undefined, central())).json() as SettingRows).settings
  /** 값이 있는 곳에 설정 화면과 같은 요청으로 저장한다 */
  const store = (s: Awaited<ReturnType<typeof setup>>, key: string, value: string) => {
    const save = (settingOf(key) as CardSetting).save(value)
    return s.app.inject({ method: save.method, url: save.url, headers: SCREEN, payload: save.body })
  }

  it('제안만으로는 그대로이고, 거절하면 그대로이고, 화면이 저장한 뒤에만 변경함이 된다', async () => {
    const s = await setup(true, { researchAutoPullMs: 600_000, recordsAutoPublishMs: 30_000 }), skipped: string[] = []
    // 시작 권한을 좁혀 두었던 컴퓨터로: 「묻지 않게 바꾸기」에 고를 것이 있다
    expect((await s.app.inject({ method: 'PUT', url: '/api/settings/agents', headers: SCREEN, payload: { kinds: { project: { trust: 'ask' }, app: { trust: 'ask' } } } })).statusCode).toBe(200)
    // 혼자 쓰는 컴퓨터로: 화면마다 다른 값도 이 컴퓨터의 값 하나다
    expect((await store(s, 'multi-device', 'off')).statusCode).toBe(200)
    const list = (await rows(s)).filter((x) => x.choices).sort((a, b) => Number(a.key === 'multi-device') - Number(b.key === 'multi-device'))
    for (const { key, now: was, choices } of list) {
      const setting = settingOf(key) as CardSetting, next = choices!.find((x) => x.value !== was && !x.screen)
      // 지금 값이 없으면 사용자의 브라우저에만 있는 값이다. 저장은 화면의 시험이 본다
      if (!next || was === undefined) { skipped.push(key); continue }
      const nowOf = async () => setting.read(Object.assign({}, ...await Promise.all(setting.sources.map(async (x) => ({ [x]: (await s.call('GET', `/api/${x}`)).json() })))))?.value
      const first = await s.ask(key, next.value)
      expect(first.statusCode, `${key} ${first.body}`).toBe(200)
      expect((await s.cards()).at(-1), key).toMatchObject({ setting: key, now: { value: was }, next: { value: next.value } })
      expect((await s.answer({ card: first.json().card, answer: 'changed' })).statusCode, key).toBe(409)
      expect((await s.answer({ card: first.json().card, answer: 'drop' })).statusCode, key).toBe(200)
      expect(await nowOf(), key).toBe(was)
      const card = (await s.ask(key, next.value)).json().card as string
      const saved = await store(s, key, next.value)
      expect(saved.statusCode, `${key} ${saved.body}`).toBe(200)
      expect(await nowOf(), key).toBe(next.value)
      expect((await s.answer({ card, answer: 'changed' })).statusCode, key).toBe(200)
    }
    // 시험의 앱에서는 고를 값이 하나뿐인 것: 모델 목록 · 업데이트를 받지 않거나 이어 가기를 쓰지 않는 앱 · 서버가 아닌 컴퓨터 · 먼저 설치하는 확장. 저장하는 요청은 setting-list.test.ts가 본다.
    // 에이전트를 깔고 로그인한 컴퓨터에서만 고를 것이 있는 둘은 어느 쪽이어도 된다 (CI에는 깔려 있지 않다)
    expect(skipped.filter((k) => k !== 'default-agent' && k !== 'answer-ai')).toEqual(['default-model', 'stay-awake', 'alert-chats', 'alert-feedback', 'alert-sound', 'app-update', 'app-restart', 'agent-keeper', 'extension:dictation'])
  })

  it('저장하는 길은 모두 사용자의 화면만 쓴다: 표시 없는 요청, 에이전트, 화면을 흉내 낸 에이전트, 중앙은 403이고 값은 그대로다', async () => {
    const s = await setup(), before = await rows(s)
    for (const x of SETTING_SAVES) {
      const [method, route] = x.split(' ') as ['POST' | 'PUT', string], url = route.replace(':id', 'flow')
      const go = async (headers: Record<string, string>) => (await s.app.inject({ method, url, headers, payload: { provider: null, role: 'base', id: 'default' } })).statusCode
      for (const h of [...NOT_USER, central()]) expect(await go(h), `${x} ${JSON.stringify(h)}`).toBe(403)
      // 견줌: 화면의 요청은 이 문을 지나 그 길의 값 검사까지 간다
      expect(await go(SCREEN), x).not.toBe(403)
    }
    expect(await rows(s)).toEqual(before)
  })

  it('여러 기기로 쓰면 화면마다 다른 값은 지금 값을 말하지 않고, 카드의 「변경 전」은 답한 화면이 적는다', async () => {
    const s = await setup()
    for (const [v, now] of [['off', 'system'], ['on', undefined]] as const) {
      expect((await store(s, 'multi-device', v)).statusCode).toBe(200)
      expect((await rows(s)).find((x) => x.key === 'theme')!.now).toBe(now)
    }
    const theme = (await rows(s)).find((x) => x.key === 'theme')!
    expect(theme).not.toHaveProperty('now')
    expect(theme.choices!.map((x) => x.value)).toEqual(['system', 'light', 'dark'])
    // 만드는 형식은 대화가 도는 이 컴퓨터의 값이라 안다
    expect((await rows(s)).find((x) => x.key === 'makeTable')!.now).toBe('auto')
    const card = (await s.ask('theme', 'dark')).json().card as string
    expect((await s.cards())[0]).not.toHaveProperty('now')
    const before = { value: 'light', label: { ko: '라이트', en: 'Light' } }
    expect((await s.answer({ card, answer: 'changed', before })).statusCode).toBe(200)
    expect((await s.cards())[0]).toMatchObject({ answer: 'changed', now: before, next: { value: 'dark' } })
  })

  it('settings_read는 찾는 말이 없으면 열쇠와 지금 값만 짧게, 있으면 그 설정의 고를 값과 위험을 보인다', async () => {
    const s = await setup(false), all = await s.tool('settings_read', {})
    expect(all).toContain('makeTable · 표 형식 = auto')
    expect(all).toContain('theme · 테마 (set on each screen)')
    expect(all).toContain('backup · 백업 (opens the settings screen)')
    expect(all).not.toMatch(/undefined|\[object|values:/)
    expect(all.length).toBeLessThan(6_000)
    const found = await s.tool('settings_read', { find: 'outside-permission' })
    expect(found).toContain('now ask')
    expect(found).toContain('auto = 자동 [권한이 넓어집니다')
    expect(found).not.toContain('makeTable')
    expect(await s.tool('settings_read', { find: '작업물' })).toContain('makeSlides')
    expect(await s.tool('settings_read', { find: 'no-such' })).toContain('No setting matches')
  })

  it('하나를 읽지 못하면 그 줄만 읽지 못했다고 하고 나머지는 보인다', async () => {
    const read: SettingReader['read'] = async (x) => { if (x === 'settings') return { settings: { ui: DEFAULT_UI } }; throw new Error(x) }
    const from = { admin: false, away: async () => false }
    const { settings } = await settingRows({ ...from, read })
    expect(settings.find((x) => x.key === 'theme')).toMatchObject({ now: 'system' })
    expect(settings.find((x) => x.key === 'questions')).toMatchObject({ unread: true })
    // 관리자의 설정은 관리자 앱이 아니면 없는 것이다
    expect(settings.map((x) => x.key)).not.toContain('feedback-merge')
    await expect(draftSettingCard({ setting: 'feedback-merge', value: 'never', why: 'x' }, { ...from, read })).rejects.toThrow('목록에 없는 설정')
  })
})

describe('설정 변경은 중앙 대화만 제안한다 (2027-01-01 사용자 결정)', () => {
  const body = { setting: KEY, value: 'a111111', why: '한도가 거의 찼습니다' }
  const no = { card: false, list: 403, ask: 403 }
  /** 그 머리로 목록과 제안을 불러 본다 */
  const tryBoth = async (s: Awaited<ReturnType<typeof setup>>, headers: Record<string, string>) => ({
    list: (await s.call('GET', '/api/agent-central/settings', undefined, headers)).statusCode,
    ask: (await s.call('POST', '/api/agent-central/setting', body, headers)).statusCode,
    card: (await s.cards()).length > 0,
  })

  it('다른 대화 · 바깥 에이전트 · 표시 없는 요청 · 화면 · 중앙인 척 적은 값은 403이고 카드가 남지 않는다', async () => {
    const s = await setup()
    const name = Object.keys(centralMark())[0]!
    const faked = ['', '1', 'true', 'central', s.id, '0'.repeat(48), 'é'.repeat(48), ...Object.values(centralRelayed())].map((v) => ({ [name]: v }))
    // 꾸민 기기 열쇠도 듣지 않는다
    const device = { ...contractHeader(), ...centralRelayed(), [DEVICE_KEY_HEADER]: 'f'.repeat(48) }
    for (const h of [{}, AGENT, { 'x-rw-agent': 'codex' }, { ...AGENT, 'x-rw-chat-tool': '1' }, SCREEN, ...faked, ...faked.map((x) => ({ ...AGENT, ...x })), device]) expect(await tryBoth(s, h), JSON.stringify(h)).toEqual(no)
    expect(await tryBoth(s, central())).toEqual({ card: true, list: 200, ask: 200 })
  })

  it('앱이 중앙에게 연 도구로는 읽고 제안한다. 중앙을 새로 시작한 뒤에도 된다. 다른 대화의 도구에는 중앙의 표시가 붙지 않는다', async () => {
    const s = await setup()
    expect(await s.tool('settings_read', {})).toContain(`${KEY} · Claude 기본 계정`)
    expect(await s.tool('setting_propose', body)).toContain('is open for the user')
    expect(await s.cards()).toHaveLength(1)
    const next = await s.fresh()
    expect(await s.tool('setting_propose', { ...body, value: 'a222222' })).toContain('replacing the earlier unanswered one')
    expect((await s.cards(next)).map((x) => [x.next?.value, x.answer])).toEqual([['a111111', 'withdrawn'], ['a222222', undefined]])
    // 견줌: 앱이 도구의 요청에 붙인 머리
    const name = Object.keys(centralMark())[0]!
    expect(own.more.at(-1)).toMatchObject(centralMark())
    expect(await s.tool('setting_propose', body, false)).toMatch(/not found/i)
    expect(own.more.at(-1)).not.toHaveProperty(name)
  })

  it('다른 컴퓨터에서 도는 중앙의 제안은 그 컴퓨터가 확인하고 서버로 넘긴다. 그 밖의 요청은 넘기지 않는다', async () => {
    const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'settingcard-far-'))
    tmp.push(root)
    const [here, there] = ['laptop', 'studio'].map((x) => path.join(root, x)) as [string, string], url = 'https://studio.example.ts.net'
    // 두 컴퓨터는 같은 열쇠를 안다. 서버에서는 서버로 정한 컴퓨터가 자기다
    writeServerConfig(there, { machine: machineName(), url })
    const file = '_settings/server.yaml', secret = readServerConfig([there])!.secret
    fs.mkdirSync(path.join(here, '_settings'), { recursive: true })
    fs.writeFileSync(path.join(here, file), fs.readFileSync(path.join(there, file), 'utf8').replace(machineName(), 'studio'))
    const socket = () => ({ on: () => {}, close: () => {} })
    const server = await setup(true, { backup: { dir: there, remote: null }, chatPlace: { socket } })
    const passed: Record<string, string>[] = []
    const far = (async (input, init) => {
      const u = new URL(String(input)), headers = Object.fromEntries(new Headers(init?.headers))
      if (u.pathname.startsWith('/api/agent-central/setting')) passed.push(headers)
      const r = await server.app.inject({ method: init?.method === 'POST' ? 'POST' : 'GET', url: u.pathname + u.search, headers, ...(typeof init?.body === 'string' && { payload: init.body }) })
      return new Response(r.body, { status: r.statusCode, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const laptop = await setup(false, { backup: { dir: here, remote: null }, chatPlace: { fetch: far, socket } })
    const odd = Object.fromEntries(Object.keys(centralMark()).map((k) => [k, 'é'.repeat(48)]))
    for (const h of [{}, AGENT, SCREEN, { ...AGENT, ...centralRelayed() }, odd]) {
      expect((await laptop.call('GET', '/api/agent-central/settings', undefined, h)).statusCode).toBe(403)
      expect((await laptop.call('POST', '/api/agent-central/setting', body, h)).statusCode).toBe(403)
    }
    expect(passed).toEqual([])
    expect(await laptop.tool('settings_read', {})).toContain(`${KEY} · Claude 기본 계정`)
    expect(await laptop.tool('setting_propose', body)).toContain('is open for the user')
    expect(await server.cards()).toHaveLength(1)
    // 이 컴퓨터의 값은 밖으로 나가지 않고, 확인했다는 표시만 간다
    for (const h of passed) { expect(h).toMatchObject(centralRelayed()); expect(Object.values(h)).not.toContain(Object.values(centralMark())[0]) }
    // 표시 없이 기기 열쇠만 있는 요청(확인을 모르는 앞 버전의 앱)은 서버도 받지 않는다
    expect((await server.call('POST', '/api/agent-central/setting', body, { ...contractHeader(), [DEVICE_KEY_HEADER]: secret })).statusCode).toBe(403)
  })
})
