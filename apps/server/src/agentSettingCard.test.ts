// 설정 제안 카드 (명세 139): setting_propose는 카드를 열 뿐 아무것도 바꾸지 않고, 답은 화면의 사용자만 한다. 저장은 화면이 한다(apps/web/src/settingCard.test.ts)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import type { SettingCard, SettingRows } from '@rw/core/contract/agentSettingCard'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { MAX_ITEMS } from './agentChatsStored.js'
import { buildApp } from './app.js'
import { fastPassword, SCREEN } from './testPassword.js'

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

async function setup(central = true) {
  const configDir = path.join(fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'settingcard-')), 'config')
  tmp.push(path.dirname(configDir))
  fs.mkdirSync(configDir)
  // 둘째 · 셋째는 로그인하지 않은 구독, 콘솔은 돈이 들 수 있는 계정
  fs.writeFileSync(path.join(configDir, 'claude-accounts.json'), JSON.stringify({ accounts: [{ id: 'a111111', name: '둘째' }, { id: 'a222222', name: '셋째' }, { id: 'a333333', name: '콘솔', type: 'console' }], roles: {} }))
  const app = buildApp({ configDir, agentRunner: runner, appPassword: fastPassword(configDir) })
  apps.push(app)
  const call = (method: 'GET' | 'POST', url: string, payload?: object, headers: Record<string, string> = {}) => app.inject({ method, url, headers, ...(payload && { payload }) })
  let id = ''
  const chatOf = async (): Promise<Chat> => (await call('GET', `/api/agent-chats/${id}`)).json().chat
  const idle = () => vi.waitFor(async () => expect((await chatOf()).state).toBe('idle'))
  if (central) {
    const made = await call('POST', '/api/agent-central/messages', { text: '안녕' }, SCREEN)
    expect(made.statusCode, made.body).toBe(200)
    id = made.json().chat.id
    await idle()
  }
  const base = async () => (await call('GET', '/api/claude-accounts')).json().base as string
  /** 설정 화면과 같은 저장 */
  const save = (account: string) => call('POST', '/api/claude-accounts/roles', { role: 'base', id: account }, SCREEN)
  const ask = (setting: string, value?: string, why = '한도가 거의 찼습니다') => call('POST', '/api/agent-central/setting', { setting, why, ...(value && { value }) }, AGENT)
  const answer = (payload: object, headers: Record<string, string> = SCREEN) => call('POST', `/api/agent-chats/${id}/setting-card`, payload, headers)
  const cards = async () => (await chatOf()).items.filter((x: ChatItem): x is SettingCard => x.kind === 'setting')
  const say = async (text: string) => { expect((await call('POST', '/api/agent-central/messages', { text }, SCREEN)).statusCode).toBe(200); await idle() }
  return { id, call, chatOf, base, save, ask, answer, cards, say }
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
    const { settings } = (await s.call('GET', '/api/agent-central/settings', undefined, AGENT)).json() as SettingRows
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
    expect((await s.ask('no-such-setting', 'x')).statusCode).toBe(404)
    for (const [k, v] of [[KEY, undefined], [KEY, 'gone'], [KEY, 'default'], ['agent-sign-in', 'a111111']] as const) expect((await s.ask(k, v)).statusCode, `${k} ${v}`).toBe(400)
    expect(await s.cards()).toEqual([])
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
})
