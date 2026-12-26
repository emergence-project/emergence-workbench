// 주제 제안 카드 (12/25 피드백 18:59): topic_propose는 이미 있는 주제의 이름 · 설명을 바꾸자는 카드를 열 뿐이고, 답은 화면의 사용자만 한다. 저장은 화면이 한다(apps/web/src/topicCard.test.ts)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import type { TopicCard } from '@rw/core/contract/topicCard'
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
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'topiccard-'))
  tmp.push(root)
  const app = buildApp({ configDir: path.join(root, 'config'), agentRunner: runner })
  apps.push(app)
  const made = await app.inject({ method: 'POST', url: '/api/researches/new', payload: { title: '네 색 문제', parent: root, question: '' } })
  expect(made.statusCode, made.body).toBe(200)
  const rid = made.json().id as string
  const topics = async () => (await app.inject({ method: 'GET', url: `/api/researches/${rid}/topics/overview` })).json() as { topics: { id: string; title: string; description?: string }[]; hash: string }
  const add = async (title: string, description: string): Promise<string> => {
    const r = await app.inject({ method: 'POST', url: `/api/researches/${rid}/topics`, payload: { title, description, baseHash: (await topics()).hash } })
    expect(r.statusCode, r.body).toBe(200)
    return r.json().topic.id
  }
  const a = await add('평면 지도', '옛 설명'), b = await add('다른 주제', '')
  const opened = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid, text: '안녕' } })
  expect(opened.statusCode, opened.body).toBe(200)
  const id = opened.json().chat.id as string
  const chatOf = async (): Promise<Chat> => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
  const idle = () => vi.waitFor(async () => expect((await chatOf()).state).toBe('idle'))
  await idle()
  const ask = (topic: string, changes: Record<string, unknown>, c = id) => app.inject({ method: 'POST', url: `/api/agent-chats/${c}/topic`, payload: { topic, changes, why: '노트가 늘었습니다' }, headers: { 'x-rw-agent': 'claude-code' } })
  const answer = (payload: Record<string, unknown>, headers?: Record<string, string>) => app.inject({ method: 'POST', url: `/api/agent-chats/${id}/topic-card`, payload, ...(headers && { headers }) })
  const cards = async (): Promise<TopicCard[]> => (await chatOf()).items.filter((x: ChatItem): x is TopicCard => x.kind === 'topic')
  return { app, rid, id, a, b, topics, idle, ask, answer, cards }
}

describe('주제 제안 카드', () => {
  it('바꿀 칸만 담은 카드를 열고, 답하기 전에는 주제를 바꾸지 않는다. 대화는 사용자 차례로 보인다', async () => {
    const s = await setup(), before = await s.topics()
    const r = await s.ask(s.a, { title: ' 평면  지도 ', description: '새 설명\n- 목록' })
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json()).toMatchObject({ title: '평면 지도', fields: ['description'], replaced: false })
    const card = (await s.cards())[0]!
    expect(card).toMatchObject({ rid: s.rid, project: '네 색 문제', topic: s.a, now: { title: '평면 지도', description: '옛 설명' } })
    expect(card.next).toEqual({ description: '새 설명\n- 목록' })
    expect(await s.topics()).toEqual(before)
    const row = (await s.app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats.find((c: { id: string }) => c.id === s.id)
    expect(row).toMatchObject({ asks: true, waiting: { kind: 'question', text: '주제를 바꿀까요? · 네 색 문제 › 평면 지도 · 노트가 늘었습니다' } })
  })

  it('없는 주제, 이름과 설명 아닌 칸, 지금과 같은 값, 저장이 받지 않을 값은 거절하고 카드를 열지 않는다', async () => {
    const s = await setup()
    const none = await s.ask('gone', { title: '새 이름' })
    expect(none.statusCode).toBe(404)
    for (const bad of [{}, { star: true }, { title: '새 이름', preview: { text: '글' } }, { title: '평면 지도', description: '옛 설명' }, { title: ' ' }, { title: '가'.repeat(81) }, { description: '가'.repeat(1001) }]) {
      expect((await s.ask(s.a, bad)).statusCode, JSON.stringify(bad)).toBe(400)
    }
    expect(await s.cards()).toEqual([])
  })

  it('에이전트는 답하지 못한다. 사용자의 답은 한 번뿐이다', async () => {
    const s = await setup()
    const card = (await s.ask(s.a, { title: '새 이름' })).json().card as string
    for (const x of ['changed', 'drop']) expect((await s.answer({ card, answer: x }, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    expect((await s.cards())[0]!.answer).toBeUndefined()
    expect((await s.answer({ card, answer: 'drop' })).statusCode).toBe(200)
    expect((await s.cards())[0]).toMatchObject({ answer: 'dropped' })
    expect((await s.answer({ card, answer: 'changed' })).statusCode).toBe(409)
  })

  it('같은 주제의 새 제안만 답하지 않은 옛 카드를 대신하고, 다른 주제의 카드는 남는다', async () => {
    const s = await setup()
    const first = (await s.ask(s.a, { title: '새 이름' })).json().card
    expect((await s.ask(s.a, { title: '새 이름' })).json()).toMatchObject({ card: first, replaced: false })
    expect((await s.ask(s.b, { title: '다른 새 이름' })).json().replaced).toBe(false)
    expect((await s.ask(s.a, { title: '더 새 이름' })).json().replaced).toBe(true)
    expect((await s.cards()).map((x) => [x.topic, x.answer])).toEqual([[s.a, 'withdrawn'], [s.b, undefined], [s.a, undefined]])
  })

  it('답은 대화를 깨우지 않고, 프로젝트 정보 카드의 답과 함께 다음 말 앞에 한 번만 전한다', async () => {
    const s = await setup()
    const card = (await s.ask(s.a, { title: '새 이름' })).json().card
    const info = (await s.app.inject({ method: 'POST', url: `/api/agent-chats/${s.id}/info`, payload: { changes: { question: '새 소개' }, why: '까닭' } })).json().card
    const n = seen.length
    await s.answer({ card, answer: 'changed', edited: true })
    await s.app.inject({ method: 'POST', url: `/api/agent-chats/${s.id}/info-card`, payload: { card: info, answer: 'drop' } })
    expect(seen).toHaveLength(n)
    const say = async (text: string) => { expect((await s.app.inject({ method: 'POST', url: `/api/agent-chats/${s.id}/messages`, payload: { text } })).statusCode).toBe(200); await s.idle() }
    await say('이어서')
    await say('또')
    const told = seen.slice(n).map((x) => JSON.stringify(x))
    expect(told.map((x) => x.includes(`Topic card ${card}`))).toEqual([true, false])
    expect(told.map((x) => x.includes(`Project info card ${info}`))).toEqual([true, false])
    expect(told[0]!.split('[Automatic message from the app').length).toBe(2)
  })

  it('중앙 대화는 이 카드를 열지 못한다', async () => {
    const s = await setup()
    const central = (await s.app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '안녕' } })).json().chat.id
    expect((await s.ask(s.a, { title: '새 이름' }, central)).statusCode).toBe(403)
  })
})
