// chat_open의 에이전트 · 모델 · 노력 (12/28 피드백): 지시한 것으로 열고, 비우면 설정의 기본, 쓸 수 없는 이름이면 열지 않고 고를 수 있는 이름을 알린다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import type { ModelChoice } from '@rw/core/contract/agentChats'
import { TALK_TURNS, type TurnsCard } from '@rw/core/contract/agentTalk'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CentralChats } from './agentCentral.js'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import type { Mem } from './appMemory.js'
import { sampleAppWork } from './appWorktree.js'
import { checkPick, type PickHost } from './openPick.js'

const CLAUDE: ModelChoice[] = [{ value: 'opus', name: 'Opus', desc: '', resolved: 'claude-opus-x', efforts: ['low', 'medium', 'high'] }, { value: 'haiku', name: 'Haiku', desc: '', efforts: ['low'] }]
const CODEX: ModelChoice[] = [{ value: 'default', name: '기본 모델', desc: '', resolved: 'gpt-x/high' }, { value: 'gpt-x/high', name: 'GPT X (high)', desc: '' }]
const agents: PickHost['agents'] = () => [
  { id: 'claude-code', name: 'Claude', installed: true, login: true }, { id: 'codex', name: 'Codex', installed: true, login: true },
  { id: 'gemini', name: 'Gemini', installed: true, login: false },
]
const host = (o: Partial<PickHost> = {}): PickHost => ({ agents, models: async (a) => (a === 'codex' ? CODEX : a ? [] : CLAUDE), startModel: () => 'opus', ...o })

describe('chat_open에 적은 이름을 확인한다', () => {
  it('id · 화면의 이름 · 실제 모델 이름으로 고르고, 목록의 id로 바꾼다', async () => {
    expect(await checkPick({ agent: 'codex' }, host())).toEqual({ agent: 'codex' })
    expect(await checkPick({ agent: 'codex', model: 'gpt x (HIGH)' }, host())).toEqual({ agent: 'codex', model: 'gpt-x/high' })
    expect(await checkPick({ agent: 'codex', model: 'gpt-x/high' }, host())).toEqual({ agent: 'codex', model: 'gpt-x/high' })
    expect(await checkPick({ model: 'claude-opus-x', effort: 'high' }, host())).toEqual({ model: 'opus', effort: 'high' })
  })
  it('없는 모델은 고를 수 있는 이름과 함께, 목록을 읽지 못했으면 그렇다고 거절한다', async () => {
    await expect(checkPick({ model: 'gpt-x/high' }, host())).rejects.toThrow(/opus.*haiku/i)
    await expect(checkPick({ model: 'opus' }, host({ models: async () => [] }))).rejects.toThrow(/읽지 못해|could not be read/)
  })
  it('없는 에이전트와 로그인하지 않은 에이전트는 쓸 수 있는 에이전트와 함께 거절한다', async () => {
    await expect(checkPick({ agent: 'x-none' }, host())).rejects.toThrow(/claude-code, codex/)
    await expect(checkPick({ agent: 'gemini' }, host())).rejects.toThrow(/로그인하지 않아|not signed in/)
  })
  it('API 키 없는 Gemini CLI로는 로그인했어도 새 대화를 열지 않고, 다른 에이전트로 바꾸지도 않는다 (12/30)', async () => {
    const keyless = () => agents().map((a) => (a.id === 'gemini' ? { ...a, login: true, existingOnly: true as const } : a))
    await expect(checkPick({ agent: 'gemini' }, host({ agents: keyless }))).rejects.toThrow(/API (키|key).*claude-code, codex$/)
    expect(await checkPick({ agent: 'gemini' }, host({ agents: () => agents().map((a) => ({ ...a, login: true })) }))).toEqual({ agent: 'gemini' })
  })
  it('노력: 모델이 받는 것만. 모델을 비우면 설정이 정한 모델로 본다. Codex에는 따로 없다', async () => {
    await expect(checkPick({ model: 'haiku', effort: 'high' }, host())).rejects.toThrow(/haiku.*low/)
    await expect(checkPick({ effort: 'high' }, host({ startModel: () => 'haiku' }))).rejects.toThrow(/haiku/)
    expect(await checkPick({ effort: 'high' }, host())).toEqual({ effort: 'high' })
    await expect(checkPick({ agent: 'codex', effort: 'high' }, host())).rejects.toThrow(/effort/)
  })
})

describe('지시한 에이전트와 모델로 연다', () => {
  const dirs: string[] = [], made: CentralChats[] = [], ran: string[] = []
  const runner = (name: string, models: ModelChoice[]): AgentRunner => Object.assign(async function* (i: RunInput): AsyncIterable<RunEvent> { ran.push(`${name}:${i.model}`); yield { type: 'session', id: 's' }; yield { type: 'text', text: '## 보고\n- 결론: 끝' }; yield { type: 'result', ok: true } }, { models: async () => models })
  const make = (free = 0.9) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-pick-')); dirs.push(dir)
    const chats = new CentralChats({ dir, runner: runner('claude', CLAUDE), others: { codex: runner('codex', CODEX) }, limit: 5, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, settings: () => DEFAULT_AGENT_SETTINGS, app: sampleAppWork(path.join(dir, 'wt')) })
    chats.wakeMs = 60_000; chats.talkMs = 5
    chats.agentsHere = agents
    const mem = { free }
    chats.memory = async (): Promise<Mem> => ({ free: mem.free, total: 32 * 1024 ** 3 })
    made.push(chats)
    return { chats, mem }
  }
  const idle = (chats: CentralChats, id: string) => vi.waitFor(() => expect(chats.get(id).state).toBe('idle'))
  const mainOf = async (chats: CentralChats) => {
    const m = chats.create({ rid: 'p', text: '해 줘', title: '주' })
    await idle(chats, m.id)
    const stored: unknown = Reflect.get(chats, 'chats')
    if (stored instanceof Map) stored.get(m.id).main = true
    return m.id
  }
  afterEach(() => { for (const c of made.splice(0)) c.stopAll(); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); ran.length = 0 })

  it('중앙: 앱 고치기와 프로젝트 대화를 지시한 것으로 열고, 비우면 기본으로 연다', async () => {
    const { chats } = make(), c = chats.talk('해 줘')
    await idle(chats, c.id)
    const open = async (b: object) => chats.get((await chats.openOrHold({ role: 'project', project: 'p', title: '일', task: '일', ...b })).kid!.id)
    const codex = await open({ agent: 'codex', model: 'GPT X (high)' })
    expect(codex).toMatchObject({ agent: 'codex', model: 'gpt-x/high' })
    await idle(chats, codex.id)
    expect(ran).toContain('codex:gpt-x/high')
    expect(await open({ model: 'haiku', effort: 'low' })).toMatchObject({ agent: 'claude-code', model: 'haiku', effort: 'low' })
    expect(await open({ role: 'app', project: undefined, agent: 'codex' })).toMatchObject({ rid: '_app', agent: 'codex' })
    expect(await open({})).toMatchObject({ agent: 'claude-code', model: 'opus', modelBy: 'kind' })
  })

  it('중앙: 없는 모델이면 아무것도 열지 않고, 피드백에는 이 칸을 받지 않는다', async () => {
    const { chats } = make(), c = chats.talk('해 줘')
    await idle(chats, c.id)
    await expect(chats.openOrHold({ role: 'project', project: 'p', title: '일', task: '일', model: 'none' })).rejects.toThrow(/haiku/)
    await expect(chats.openOrHold({ role: 'feedback', feedback: 'k', title: '일', task: '일', agent: 'codex' })).rejects.toThrow(/피드백|feedback/)
    expect(chats.centralState().kids).toEqual([])
  })

  it('자리를 기다린 앱 고치기도 지시한 것으로 열린다', async () => {
    const { chats, mem } = make(0.01), c = chats.talk('해 줘')
    await idle(chats, c.id)
    // 하나는 언제나 열리므로 일하는 앱 고치기를 하나 둔다
    const busy = chats.create({ rid: '_app', text: '일', title: '먼저' }), stored: unknown = Reflect.get(chats, 'chats')
    await idle(chats, busy.id)
    if (stored instanceof Map) stored.get(busy.id).state = 'running'
    expect(await chats.openOrHold({ role: 'app', title: '나중', task: '일', agent: 'codex', model: 'gpt-x/high' })).toEqual({ held: 1 })
    mem.free = 0.9
    const openHeld: unknown = Reflect.get(chats, 'openHeld')
    if (typeof openHeld === 'function') await openHeld.call(chats)
    const kid = chats.list().find((x) => x.title === '나중')
    expect(kid).toMatchObject({ agent: 'codex', model: 'gpt-x/high' })
  })

  it('주 대화: 지시한 것으로 열고, 차례를 다 써 카드로 물은 뒤에도 그대로 연다', async () => {
    const { chats } = make(), main = await mainOf(chats)
    const pick = await chats.openPick({ agent: 'codex', model: 'gpt-x/high' }, 'p', 'project')
    expect(chats.get(chats.openByMain(main, { title: '하나', task: '일', ...pick }).id!)).toMatchObject({ agent: 'codex', model: 'gpt-x/high' })
    for (let i = 1; i < TALK_TURNS; i++) expect(chats.openByMain(main, { title: `일 ${i}`, task: '일' }).result).toBe('opened')
    expect(chats.openByMain(main, { title: '막힘', task: '막힌 일', ...pick }).result).toBe('limit')
    const card = chats.get(main).items.find((i): i is TurnsCard => i.kind === 'turns')!
    chats.answerTurns(main, { card: card.id, answer: 'more' })
    expect(chats.list().find((x) => x.title === '막힘')).toMatchObject({ agent: 'codex', model: 'gpt-x/high' })
  })
})
