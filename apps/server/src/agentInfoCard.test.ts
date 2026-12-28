// 프로젝트 정보 제안 카드 (12/23 피드백 09:12): project_info_propose는 바꿀 칸만 담은 카드를 열 뿐이고, 답은 화면의 사용자만 한다. 저장은 화면이 한다(apps/web/src/infoCard.test.ts)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import type { InfoCard } from '@rw/core/contract/projectInfoCard'
import type { AgentRunner, RunEvent, RunInput } from './agentChats.js'
import { buildApp } from './app.js'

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
  yield { type: 'result', ok: true }
}

async function setup() {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'infocard-'))
  tmp.push(root)
  const app = buildApp({ configDir: path.join(root, 'config'), agentRunner: runner })
  apps.push(app)
  const made = await app.inject({ method: 'POST', url: '/api/researches/new', payload: { title: '스핀파', parent: root, question: '옛 설명' } })
  expect(made.statusCode, made.body).toBe(200)
  const rid = made.json().id as string
  const opened = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid, text: '안녕' } })
  expect(opened.statusCode, opened.body).toBe(200)
  const id = opened.json().chat.id as string
  const chatOf = async (c = id): Promise<Chat> => (await app.inject({ method: 'GET', url: `/api/agent-chats/${c}` })).json().chat
  const idle = () => vi.waitFor(async () => expect((await chatOf()).state).toBe('idle'))
  await idle()
  const ask = (changes: Record<string, unknown>, c = id) => app.inject({ method: 'POST', url: `/api/agent-chats/${c}/info`, payload: { changes, why: '목표가 바뀌었습니다' }, headers: { 'x-rw-agent': 'claude-code' } })
  const answer = (payload: Record<string, unknown>, headers?: Record<string, string>) => app.inject({ method: 'POST', url: `/api/agent-chats/${id}/info-card`, payload, ...(headers && { headers }) })
  const cards = async (): Promise<InfoCard[]> => (await chatOf()).items.filter((x: ChatItem): x is InfoCard => x.kind === 'info')
  const saved = async () => ({
    research: (await app.inject({ method: 'GET', url: `/api/researches/${rid}` })).json().research,
    listed: (await app.inject({ method: 'GET', url: '/api/researches' })).json().researches.find((r: { id: string }) => r.id === rid),
  })
  return { app, rid, id, chatOf, idle, ask, answer, cards, saved }
}

describe('프로젝트 정보 제안 카드', () => {
  it('바꿀 칸만 담은 카드를 열고, 답하기 전에는 아무 값도 바꾸지 않는다. 대화는 사용자 차례로 보인다', async () => {
    const s = await setup(), before = await s.saved()
    const r = await s.ask({ title: '스핀파', question: '새 설명', state: 'paused', color: null })
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json()).toMatchObject({ fields: ['question', 'state'], replaced: false })
    expect(await s.cards()).toMatchObject([{ rid: s.rid, project: '스핀파', now: { question: '옛 설명', state: 'active' }, next: { question: '새 설명', state: 'paused' } }])
    expect(Object.keys((await s.cards())[0]!.next)).toEqual(['question', 'state'])
    expect(await s.saved()).toEqual(before)
    const row = (await s.app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats.find((c: { id: string }) => c.id === s.id)
    expect(row).toMatchObject({ asks: true, waiting: { kind: 'question', text: '프로젝트 정보를 바꿀까요? · 스핀파 · 목표가 바뀌었습니다' } })
  })

  it('시작일과 「레일에 보이기」, 지금과 같은 값, 저장이 받지 않을 값은 거절하고 카드를 열지 않는다', async () => {
    const s = await setup()
    for (const bad of [{ started: '2026-01-01' }, { rail: true }, { question: '새 설명', started: '2026-01-01' }, {}, { title: '스핀파' }, { title: ' ' }, { title: '가'.repeat(81) }, { question: '가'.repeat(1001) }, { state: 'gone' }, { image: '../out.png' }, { fields: ['가'.repeat(61)] }]) {
      expect((await s.ask(bad)).statusCode, JSON.stringify(bad)).toBe(400)
    }
    expect(await s.cards()).toEqual([])
  })

  it('에이전트와 중앙은 답하지 못한다. 사용자의 답은 한 번뿐이다', async () => {
    const s = await setup()
    const card = (await s.ask({ question: '새 설명' })).json().card as string
    for (const a of ['changed', 'drop']) expect((await s.answer({ card, answer: a }, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    // 중앙의 chat_answer · 허락 카드의 답으로도 답해지지 않는다
    expect((await s.app.inject({ method: 'POST', url: '/api/agent-central/answer', payload: { id: s.id, ask: card, answer: 'allow' }, headers: { 'x-rw-agent': 'claude-code' } })).statusCode).toBeGreaterThanOrEqual(400)
    expect((await s.app.inject({ method: 'POST', url: `/api/agent-chats/${s.id}/answer`, payload: { ask: card, answer: 'allow' } })).statusCode).toBeGreaterThanOrEqual(400)
    expect((await s.cards())[0]!.answer).toBeUndefined()
    expect((await s.answer({ card, answer: 'drop' })).statusCode).toBe(200)
    expect((await s.cards())[0]).toMatchObject({ answer: 'dropped' })
    expect((await s.answer({ card, answer: 'changed' })).statusCode).toBe(409)
  })

  it('같은 제안은 카드가 늘지 않고, 새 제안은 답하지 않은 옛 카드를 대신한다', async () => {
    const s = await setup()
    const a = (await s.ask({ question: '새 설명' })).json().card
    expect((await s.ask({ question: '새 설명' })).json()).toMatchObject({ card: a, replaced: false })
    expect((await s.ask({ question: '더 새 설명' })).json().replaced).toBe(true)
    expect((await s.cards()).map((x) => x.answer)).toEqual(['withdrawn', undefined])
  })

  it('답은 대화를 깨우지 않고 다음 말 앞에 한 번만 전한다', async () => {
    const s = await setup()
    const card = (await s.ask({ question: '새 설명' })).json().card
    const n = seen.length
    await s.answer({ card, answer: 'changed', edited: true })
    expect(seen).toHaveLength(n)
    const say = async (text: string) => { expect((await s.app.inject({ method: 'POST', url: `/api/agent-chats/${s.id}/messages`, payload: { text } })).statusCode).toBe(200); await s.idle() }
    await say('이어서')
    await say('또')
    const told = seen.slice(n).map((x) => JSON.stringify(x).includes(`Project info card ${card}`))
    expect(told).toEqual([true, false])
  })

  it('고유 폴더를 제안할 수 있고, 형식 점검이 막는 줄은 거절한다. 저장은 사용자가 누른 화면의 길로만 된다 (12/28)', async () => {
    const s = await setup(), next = ['biz-space — 사업 자료', 'talks — 발표']
    for (const folders of [['docs — 표준'], ['a/b — 하위'], ['.git — 숨김'], ['talks — 하나', 'talks — 둘']]) expect((await s.ask({ folders })).statusCode, folders.join()).toBe(400)
    expect((await s.ask({ folders: next.map((x) => ` ${x} `) })).statusCode).toBe(200)
    expect((await s.cards())[0]).toMatchObject({ now: { folders: [] }, next: { folders: next } })
    expect((await s.saved()).research.folders).toBeUndefined()
    const hash = (await s.app.inject({ method: 'GET', url: `/api/researches/${s.rid}/project` })).json().hash as string
    const saved = await s.app.inject({ method: 'PATCH', url: `/api/researches/${s.rid}/info`, payload: { folders: next, baseHash: hash } })
    expect(saved.statusCode, saved.body).toBe(200)
    expect((await s.saved()).research.folders).toEqual(next)
  })

  it('의견을 함께 보내면 답과 함께 바로 에이전트에게 간다. 의견만이면 바뀌는 것 없이 카드가 닫힌다 (12/28)', async () => {
    const s = await setup(), before = await s.saved()
    const a = (await s.ask({ question: '새 설명' })).json().card
    expect((await s.answer({ card: a, answer: 'say' })).statusCode).toBe(400)
    expect((await s.answer({ card: a, answer: 'say', note: '몰래' }, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    let n = seen.length
    expect((await s.answer({ card: a, answer: 'say', note: '더 짧게' })).statusCode).toBe(200)
    expect((await s.cards())[0]).toMatchObject({ answer: 'said', note: '더 짧게' })
    expect(await s.saved()).toEqual(before)
    await vi.waitFor(() => expect(seen).toHaveLength(n + 1)); await s.idle()
    for (const x of ['sent a comment instead', '더 짧게']) expect(JSON.stringify(seen[n])).toContain(x)
    const b = (await s.ask({ question: '짧은 설명' })).json().card
    n = seen.length
    await s.answer({ card: b, answer: 'drop', note: '지금이 낫습니다' })
    await vi.waitFor(() => expect(seen).toHaveLength(n + 1))
    for (const x of ['chose not to change it', '지금이 낫습니다']) expect(JSON.stringify(seen[n])).toContain(x)
  })

  it('중앙 대화는 이 카드를 열지 못한다', async () => {
    const s = await setup()
    const central = (await s.app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '안녕' } })).json().chat.id
    expect((await s.ask({ question: '새 설명' }, central)).statusCode).toBe(403)
  })
})
