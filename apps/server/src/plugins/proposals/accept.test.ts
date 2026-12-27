// 받기 카드 (12/27 피드백 「검수 대화 › 받기」): 검수 대화는 카드만 열고, 사용자가 카드에서 고른 보고만 피드백이 된다
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AcceptCard } from '@rw/core/contract/acceptCard'
import type { Chat } from '@rw/core/contract/agentChats'
import { buildApp } from '../../app.js'
import type { AgentRunner } from '../../agentChats.js'
import { sampleAppWork } from '../../appWorktree.js'
import { listAllFeedback } from '../../feedback.js'
import { repo, tmp, useSampleApp } from '../../testkit.js'
import { addReport, answerReport, listReports, screenReports } from './store.js'

useSampleApp()

let n = 0
const apps: ReturnType<typeof buildApp>[] = []
afterEach(async () => { for (const a of apps.splice(0)) await a.close() })

/** 검수 대화가 도는 앱과 보고 넷: 올림 · 보류 · 대기 · 거름 */
async function setup() {
  const dir = path.join(tmp, `accept-${++n}`)
  fs.mkdirSync(dir, { recursive: true })
  const add = (what: string) => addReport(dir, { kind: '버그', type: '수정', what, evidence: [{ kind: '재현', text: '켠다' }], importance: '중간', urgency: '이번 주', chat: 'c-1', target: '노트 › 본문' }).id
  const raised = add('올린 문제'), held = add('보류한 문제'), waiting = add('기다리는 문제'), dropped = add('거른 문제')
  screenReports(dir, 's0', [
    { id: raised, verdict: '올림', reasons: ['재현됨'], type: '제안' }, { id: held, verdict: '보류', reasons: ['확인 못 함'] }, { id: dropped, verdict: '거름', reasons: ['효과가 작다'], criterion: 5 },
  ])
  const prompts: string[] = []
  let end = () => {}
  // 첫 차례는 놓아줄 때까지 돈다: 검수 도구는 도는 검수 대화만 쓴다
  const runner: AgentRunner = async function* (o) {
    prompts.push(o.prompt)
    yield { type: 'session', id: 's-1' }
    await new Promise<void>((r) => { end = r })
    yield { type: 'text', text: '끝' }
    yield { type: 'result', ok: true }
  }
  const steps = { install: async () => {}, build: async () => {}, restart: () => false, canRestart: () => false }
  const app = buildApp({ configDir: path.join(tmp, `config-accept-${n}`), feedbackDir: dir, agentRunner: runner, appRepo: { root: repo, running: 'x', steps }, agentApp: sampleAppWork(path.join(tmp, `wt-accept-${n}`)) })
  apps.push(app)
  const post = (url: string, payload: object, headers?: Record<string, string>) => app.inject({ method: 'POST', url, payload, ...(headers && { headers }) })
  const chat = (await post('/api/proposals/screen-now', {})).json().chat as string
  expect(chat).toBeTruthy()
  await vi.waitFor(() => expect(prompts).toHaveLength(1), 5000)
  const chatOf = async () => (await app.inject({ method: 'GET', url: `/api/agent-chats/${chat}` })).json().chat as Chat
  const cards = async () => (await chatOf()).items.filter((x): x is AcceptCard => x.kind === 'accept')
  const ask = (ids: string[], from = chat) => post('/api/proposals/accept-ask', { chat: from, ids }, { 'x-rw-agent': 'claude-code' })
  const answer = (b: object, headers?: Record<string, string>) => post(`/api/agent-chats/${chat}/accept-card`, b, headers)
  return { dir, chat, chatOf, cards, ask, answer, post, prompts, end: () => end(), raised, held, waiting, dropped }
}

describe('받기 카드', () => {
  it('카드를 열기만 하면 보고도 피드백도 그대로다. 줄의 글은 보고에서 읽는다', async () => {
    const s = await setup()
    const r = await s.ask([s.raised, s.held, s.waiting, s.raised])
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json()).toMatchObject({ count: 3, replaced: false })
    const [card] = await s.cards()
    expect(card!.reports[0]).toEqual({ id: s.raised, what: '올린 문제', type: '제안', kind: '버그', importance: '중간' }) // 검수가 다시 매긴 유형
    expect(card!.answer).toBeUndefined()
    expect(listAllFeedback(s.dir)).toEqual([])
    expect(listReports(s.dir).some((x) => x.state === '받음')).toBe(false)
    // 같은 보고로 다시 부르면 그 카드, 다른 보고면 새 카드가 대신한다
    expect((await s.ask([s.waiting, s.held, s.raised])).json().card).toBe(card!.id)
    expect((await s.ask([s.raised])).json()).toMatchObject({ count: 1, replaced: true })
    expect((await s.cards()).map((x) => x.answer)).toEqual(['withdrawn', undefined])
  })

  it('거른 보고 · 없는 보고 · 검수 대화가 아닌 대화로는 카드를 열지 못한다', async () => {
    const s = await setup()
    const no = await s.ask([s.raised, s.dropped, 'r-20261227-000000-zz'])
    expect(no.statusCode).toBe(400)
    expect(no.body).toContain(s.dropped)
    expect(no.body).toContain('r-20261227-000000-zz')
    expect((await s.ask([s.raised], 'other')).statusCode).toBe(403)
    expect(await s.cards()).toEqual([])
  })

  it('에이전트는 답하지 못하고, 사용자가 고른 보고만 피드백이 된다. 결과는 다음 말 앞에 한 번 전한다', async () => {
    const s = await setup()
    const card = (await s.ask([s.raised, s.held, s.waiting])).json().card as string
    expect((await s.answer({ card, answer: 'accept', ids: [s.raised] }, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    expect((await s.answer({ card, answer: 'accept', ids: [s.dropped] })).statusCode).toBe(400) // 카드에 없는 보고
    expect(listAllFeedback(s.dir)).toEqual([])

    const ok = await s.answer({ card, answer: 'accept', ids: [s.raised, s.held] })
    expect(ok.statusCode, ok.body).toBe(200)
    const fb = listAllFeedback(s.dir)
    expect(fb.map((x) => x.report).sort()).toEqual([s.raised, s.held].sort())
    const state = (id: string) => listReports(s.dir).find((x) => x.id === id)!.state
    expect([s.raised, s.held, s.waiting].map(state)).toEqual(['받음', '받음', '대기'])
    const [done] = await s.cards()
    expect(done!.answer).toBe('accepted')
    expect(done!.done!.map((x) => x.key).sort()).toEqual(fb.map((x) => x.key).sort())
    // 두 번 눌러도 피드백은 둘이 되지 않는다
    expect((await s.answer({ card, answer: 'accept', ids: [s.raised] })).statusCode).toBe(409)
    expect(listAllFeedback(s.dir)).toHaveLength(2)

    s.end()
    await vi.waitFor(async () => expect((await s.chatOf()).state).toBe('idle'), 5000)
    await s.post(`/api/agent-chats/${s.chat}/messages`, { text: '고마워' })
    await vi.waitFor(() => expect(s.prompts).toHaveLength(2), 5000)
    expect(s.prompts[1]).toContain('the user accepted 2 of 3 reports')
    expect(s.prompts[1]).toContain(`the user left out: ${s.waiting}`)
    expect(s.prompts[1]).toContain('고마워')
    s.end()
  })

  it('그새 거절된 보고는 까닭을 남기고, 하나도 받지 못하면 카드를 열어 둔다', async () => {
    const s = await setup()
    const card = (await s.ask([s.raised, s.waiting])).json().card as string
    answerReport(s.dir, s.raised, { answer: '거절' })
    const none = await s.answer({ card, answer: 'accept', ids: [s.raised] })
    expect(none.statusCode).toBe(409)
    expect((await s.cards())[0]!.answer).toBeUndefined()
    expect((await s.answer({ card, answer: 'accept', ids: [s.raised, s.waiting] })).statusCode).toBe(200)
    const [done] = await s.cards()
    expect(done!.done!.map((x) => x.id)).toEqual([s.waiting])
    expect(done!.failed!.map((x) => x.id)).toEqual([s.raised])
  })

  it('「받지 않기」는 보고를 거절하지 않고 그대로 둔다', async () => {
    const s = await setup()
    const card = (await s.ask([s.raised])).json().card as string
    expect((await s.answer({ card, answer: 'drop' })).statusCode).toBe(200)
    expect((await s.cards())[0]!.answer).toBe('dropped')
    expect(listReports(s.dir).find((x) => x.id === s.raised)!.state).toBe('올림')
    expect(listAllFeedback(s.dir)).toEqual([])
  })
})
