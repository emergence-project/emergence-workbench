// 프로젝트로 보내기 (12/15 사용자 결정): 중앙의 project_send는 카드를 열 뿐이고, 사용자가 「보내기」를 눌러야 그 프로젝트의 새 대화가 글을 받는다.
// 받을 대화는 카드에서 사용자가 고른다(그 프로젝트의 열린 대화 · 새 대화). 기록은 받은 대화가 만든다(첫 지시에 적힘)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import type { AgentRunner, RunEvent } from './agentChats.js'
import { sendCardNote, sendTitle } from './agentSendCard.js'
import { buildApp } from './app.js'

const tmp: string[] = []
const mk = () => { const d = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'sendcard-')); tmp.push(d); return d }
const apps: ReturnType<typeof buildApp>[] = []
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close()
  for (const d of tmp.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})
const runner: AgentRunner = async function* (): AsyncIterable<RunEvent> {
  yield { type: 'session', id: 's1' }
  yield { type: 'text', text: 'ok' }
  yield { type: 'result', ok: true }
}
type Card = Extract<ChatItem, { kind: 'send' }>

async function setup() {
  const root = mk()
  const app = buildApp({ configDir: path.join(root, 'config'), agentRunner: runner })
  apps.push(app)
  const chatOf = async (id: string): Promise<Chat> => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
  const talked = await app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '안녕' } })
  expect(talked.statusCode, talked.body).toBe(200)
  const central = talked.json().chat.id as string
  await vi.waitFor(async () => expect((await chatOf(central)).state).toBe('idle'))
  const made = await app.inject({ method: 'POST', url: '/api/researches/new', payload: { title: 'NQS', parent: root } })
  expect(made.statusCode, made.body).toBe(200)
  const rid = made.json().id as string
  const offer = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/agent-central/send/add', payload })
  const answer = (payload: Record<string, unknown>, headers?: Record<string, string>) => app.inject({ method: 'POST', url: `/api/agent-chats/${central}/send-card`, payload, ...(headers && { headers }) })
  const cards = async (): Promise<Card[]> => (await chatOf(central)).items.filter((it): it is Card => it.kind === 'send')
  return { root, app, central, rid, chatOf, offer, answer, cards }
}

describe('프로젝트로 보내기', () => {
  it('project_send는 카드를 열 뿐 아무것도 보내지 않고, 대화는 사용자 차례로 보인다. 없는 프로젝트는 거절한다', async () => {
    const s = await setup()
    expect((await s.offer({ project: 'no-such', text: '추천 논문 목록' })).statusCode).toBe(404)
    const r = await s.offer({ project: s.rid, text: '추천 논문 목록\n- 2301.01234', why: 'NQS 프로젝트의 읽을거리' })
    expect(r.statusCode, r.body).toBe(200)
    expect((await s.offer({ project: s.rid, text: '추천 논문 목록\n- 2301.01234' })).json().card).toBe(r.json().card)
    const [card, ...more] = await s.cards()
    expect(more).toEqual([])
    expect(card).toMatchObject({ send: { rid: s.rid, title: 'NQS', text: '추천 논문 목록\n- 2301.01234', why: 'NQS 프로젝트의 읽을거리' } })
    const list = (await s.app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats as { id: string; rid: string }[]
    expect(list.filter((c) => c.rid === s.rid)).toEqual([])
    expect(list.find((c) => c.id === s.central)).toMatchObject({ asks: true, waiting: { kind: 'question', text: '프로젝트로 보낼까요? · NQS · 추천 논문 목록' } })
  })

  it('에이전트 도구로는 답하지 못하고, 보내지 않기는 아무것도 열지 않는다', async () => {
    const s = await setup()
    const card = (await s.offer({ project: s.rid, text: '메모' })).json().card
    expect((await s.answer({ card, answer: 'send' }, { 'x-rw-agent': 'claude' })).statusCode).toBe(403)
    expect((await s.answer({ card, answer: 'drop' })).statusCode).toBe(200)
    expect((await s.cards())[0]).toMatchObject({ answer: 'dropped' })
    expect((await s.answer({ card, answer: 'drop' })).statusCode).toBe(409)
  })

  it('보내면 그 프로젝트의 새 대화가 글을 첫 지시로 받고, 기록은 받은 대화가 한다고 적힌다. 고쳐 보내면 고친 글이 간다', async () => {
    const s = await setup()
    const card = (await s.offer({ project: s.rid, text: '처음 글' })).json().card
    const r = await s.answer({ card, answer: 'send', edit: { rid: s.rid, text: '고친 글\n둘째 줄' } })
    expect(r.statusCode, r.body).toBe(200)
    const got = (await s.cards())[0]!
    expect(got).toMatchObject({ answer: 'sent', edited: true, send: { text: '고친 글\n둘째 줄' } })
    const kid = await s.chatOf(got.kid!)
    expect(kid.rid).toBe(s.rid)
    expect(kid.title).toBe('고친 글')
    const first = JSON.stringify(kid.items)
    expect(first).toContain('고친 글')
    expect(first).toContain('record it yourself')
    const told = new Set<string>()
    expect(sendCardNote([got], told, 0)).toContain(`the user sent it to "NQS" after editing; the app opened the project conversation ${got.kid}`)
    expect(sendCardNote([got], told, 0)).toBe('')
  })

  it('카드에서 고른 그 프로젝트의 열린 대화로 보내면 새 대화를 열지 않고 그 대화가 받는다. 다른 프로젝트의 대화는 거절하고 카드를 되돌린다', async () => {
    const s = await setup()
    const first = (await s.offer({ project: s.rid, text: '처음 일' })).json().card
    expect((await s.answer({ card: first, answer: 'send' })).statusCode).toBe(200)
    const kid = (await s.cards())[0]!.kid!
    await vi.waitFor(async () => expect((await s.chatOf(kid)).state).toBe('idle'))
    const second = (await s.offer({ project: s.rid, text: '이어 붙일 일' })).json().card
    const bad = await s.answer({ card: second, answer: 'send', to: s.central })
    expect(bad.statusCode).toBe(409)
    expect((await s.cards()).find((c) => c.id === second)?.answer).toBeUndefined()
    const r = await s.answer({ card: second, answer: 'send', to: kid })
    expect(r.statusCode, r.body).toBe(200)
    const got = (await s.cards()).find((c) => c.id === second)!
    expect(got).toMatchObject({ answer: 'sent', kid, into: true })
    expect(JSON.stringify((await s.chatOf(kid)).items)).toContain('넘겨받음')
    expect(sendCardNote([got], new Set(), 0)).toContain(`passed it into the existing project conversation ${kid}`)
  })

  it('열어 보지 않은 주 대화로 보내면 기본 점검을 먼저 시작하고 넘긴 글도 받는다', async () => {
    const s = await setup()
    const main = (await s.app.inject({ method: 'POST', url: '/api/agent-chats/main', payload: { rid: s.rid } })).json().chat as Chat
    expect(main.unopened).toBe(true)
    const card = (await s.offer({ project: s.rid, text: '주 대화로 갈 일' })).json().card
    const r = await s.answer({ card, answer: 'send', to: main.id })
    expect(r.statusCode, r.body).toBe(200)
    await vi.waitFor(async () => expect((await s.chatOf(main.id)).state).toBe('idle'))
    const got = await s.chatOf(main.id)
    expect(got.unopened).toBeUndefined()
    expect(JSON.stringify(got.items)).toContain('몇 가지 물어보고')
    expect(JSON.stringify(got.items)).toContain('넘겨받음')
  })
})
