// 프로젝트 제안 카드 (12/14 피드백 14:38): 중앙의 project_propose는 카드를 열 뿐이고, 사용자가 「만들기」를 눌러 등록 창과 같은 길로 만든 뒤에만
// 카드가 만든 것으로 바뀌고 그 프로젝트의 대화가 열린다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import type { AgentRunner, RunEvent } from './agentChats.js'
import { expandHome, projectCardNote } from './agentProjectCard.js'
import { buildApp } from './app.js'

const tmp: string[] = []
const mk = () => { const d = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'projcard-')); tmp.push(d); return d }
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
type Card = Extract<ChatItem, { kind: 'project' }>

async function setup() {
  const root = mk()
  const app = buildApp({ configDir: path.join(root, 'config'), agentRunner: runner })
  apps.push(app)
  const chatOf = async (id: string): Promise<Chat> => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
  const talked = await app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '안녕' } })
  expect(talked.statusCode, talked.body).toBe(200)
  const central = talked.json().chat.id as string
  await vi.waitFor(async () => expect((await chatOf(central)).state).toBe('idle'))
  const propose = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/agent-central/project/add', payload })
  const answer = (payload: Record<string, unknown>, headers?: Record<string, string>) => app.inject({ method: 'POST', url: `/api/agent-chats/${central}/project-card`, payload, ...(headers && { headers }) })
  const cards = async (): Promise<Card[]> => (await chatOf(central)).items.filter((it): it is Card => it.kind === 'project')
  return { root, app, central, chatOf, propose, answer, cards }
}

describe('프로젝트 제안 카드', () => {
  it('project_propose는 카드를 열 뿐 아무것도 만들지 않고, 대화는 사용자 차례로 보인다. 같은 글은 카드가 늘지 않는다', async () => {
    const s = await setup()
    const parent = path.join(s.root, 'GitHub')
    const r = await s.propose({ title: 'Neural Quantum State', parent, goal: '작은 격자에서 ED와 맞춘다' })
    expect(r.statusCode, r.body).toBe(200)
    expect((await s.propose({ title: 'Neural Quantum State', parent, goal: '작은 격자에서 ED와 맞춘다' })).json().card).toBe(r.json().card)
    const [card, ...more] = await s.cards()
    expect(more).toEqual([])
    expect(card).toMatchObject({ id: r.json().card, proj: { title: 'Neural Quantum State', parent, goal: '작은 격자에서 ED와 맞춘다' } })
    expect(fs.existsSync(parent)).toBe(false)
    const row = (await s.app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats.find((c: { id: string }) => c.id === s.central)
    expect(row).toMatchObject({ asks: true, waiting: { kind: 'question', text: '프로젝트를 만들까요? · Neural Quantum State' } })
  })

  it('만들 곳이 없으면 이 컴퓨터의 기본 폴더, 「~」는 홈으로 바꾸고, 상대 경로는 거절한다', async () => {
    const s = await setup()
    expect((await s.propose({ title: 'A' })).statusCode).toBe(200)
    expect(path.isAbsolute((await s.cards())[0]!.proj.parent)).toBe(true)
    expect(expandHome('~/GitHub')).toBe(path.join(os.homedir(), 'GitHub'))
    expect((await s.propose({ title: 'B', parent: 'GitHub' })).statusCode).toBe(400)
  })

  it('에이전트 도구로는 답하지 못하고, 만들지 않기는 아무것도 만들지 않는다', async () => {
    const s = await setup()
    const card = (await s.propose({ title: 'C', parent: s.root })).json().card
    expect((await s.answer({ card, answer: 'drop' }, { 'x-rw-agent': 'claude' })).statusCode).toBe(403)
    expect((await s.answer({ card, answer: 'drop' })).statusCode).toBe(200)
    expect((await s.cards())[0]).toMatchObject({ answer: 'dropped' })
    expect((await s.answer({ card, answer: 'drop' })).statusCode).toBe(409)
  })

  it('화면이 등록 창의 길로 만든 뒤 알리면 카드에 프로젝트가 붙고, 그 프로젝트의 대화가 제안을 첫 지시로 열린다', async () => {
    const s = await setup()
    const card = (await s.propose({ title: 'Neural Quantum State', parent: s.root, goal: '바닥 상태 에너지' })).json().card
    expect((await s.answer({ card, answer: 'made', rid: 'no-such' })).statusCode).toBe(404)
    const made = await s.app.inject({ method: 'POST', url: '/api/researches/new', payload: { title: 'NQS', parent: s.root, question: '바닥 상태 에너지' } })
    expect(made.statusCode, made.body).toBe(200)
    const rid = made.json().id as string
    const r = await s.answer({ card, answer: 'made', rid, edit: { title: 'NQS', parent: s.root, goal: '바닥 상태 에너지' } })
    expect(r.statusCode, r.body).toBe(200)
    const got = (await s.cards())[0]!
    expect(got).toMatchObject({ answer: 'made', rid, edited: true, proj: { title: 'NQS' } })
    expect(got.kid).toBeTruthy()
    const kid = await s.chatOf(got.kid!)
    expect(kid.rid).toBe(rid)
    expect(JSON.stringify(kid.items)).toContain('바닥 상태 에너지')
    // 빈 프로젝트라 인터뷰부터 하고, 첫 주제 제안은 그 뒤에 (명세 171)
    expect(JSON.stringify(kid.items)).toContain('Interview the user briefly')
    expect(JSON.stringify(kid.items)).toContain('propose the first topics')
    // 새 프로젝트의 첫 대화가 곧 주 대화 (프로젝트를 열어도 주 대화를 하나 더 만들지 않는다)
    expect(kid).toMatchObject({ main: true, title: 'NQS' })
    expect((await s.app.inject({ method: 'POST', url: '/api/agent-chats/main', payload: { rid } })).json()).toEqual({})
    const told = new Set<string>()
    expect(projectCardNote([got], told, 0)).toContain(`the user made the project "NQS" after editing the card (id ${rid})`)
    expect(projectCardNote([got], told, 0)).toBe('')
  })
})
