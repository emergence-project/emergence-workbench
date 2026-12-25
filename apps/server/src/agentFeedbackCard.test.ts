// 피드백 카드 (12/1 사용자 결정 「중앙이 피드백을 올리기 전에 그 대화에서 카드로 묻기」): 중앙의 feedback_add는 카드를 열 뿐이고,
// 사용자가 카드에서 「올리기」를 누른 때에만 피드백 파일에 적힌다. 올린 항목은 다시 확인하지 않고 에이전트 차례가 된다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { agentTurns, centralUnconfirmed, feedbackBucket } from '@rw/core'
import { FEEDBACK_CARD_KINDS, type Chat, type ChatItem } from '@rw/core/contract/agentChats'
import { FEEDBACK_PICKABLE_KINDS } from '@rw/core/contract/feedback'
import { judge, rowOf, type AgentRunner, type PolicyCtx, type RunEvent } from './agentChats.js'
import { answerFeedbackCard, feedbackCardNote, OPEN_CARDS_MAX, openFeedbackCard } from './agentFeedbackCard.js'
import type { Stored } from './agentChatsBase.js'
import { buildApp } from './app.js'
import { listAllFeedback } from './feedback.js'
import { shareableDays } from './feedbackHeld.js'

const tmp: string[] = []
const mk = () => { const d = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'fbcard-')); tmp.push(d); return d }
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
type Card = Extract<ChatItem, { kind: 'feedback' }>

/** 피드백 폴더와 중앙 대화를 갖춘 앱 */
async function setup(root = mk()) {
  const dir = path.join(root, 'feedback')
  fs.mkdirSync(dir, { recursive: true })
  const app = buildApp({ configDir: path.join(root, 'config'), agentRunner: runner, feedbackDir: dir })
  apps.push(app)
  const chatOf = async (id: string): Promise<Chat> => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
  const idle = (id: string) => vi.waitFor(async () => expect((await chatOf(id)).state).toBe('idle'))
  const talked = await app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '안녕' } })
  expect(talked.statusCode, talked.body).toBe(200)
  const central = talked.json().chat.id as string
  await idle(central)
  /** 중앙의 feedback_add가 부르는 길 */
  const ask = (target: string, text = `${target} 글`, kind = '수정') => app.inject({ method: 'POST', url: '/api/agent-central/feedback/add', payload: { kind, target, text } })
  /** 대화 화면의 카드가 부르는 길 */
  const answer = (card: string, a: 'file' | 'drop', edit?: { kind: string; target: string; text: string }, headers?: Record<string, string>, chat = central) =>
    app.inject({ method: 'POST', url: `/api/agent-chats/${chat}/feedback-card`, payload: { card, answer: a, ...(edit && { edit }) }, ...(headers && { headers }) })
  const cards = async (): Promise<Card[]> => (await chatOf(central)).items.filter((it): it is Card => it.kind === 'feedback')
  const dayFiles = () => fs.readdirSync(dir).filter((f) => f.endsWith('.md'))
  return { root, dir, app, central, chatOf, idle, ask, answer, cards, dayFiles }
}

describe('피드백 카드: 올리기 전에는 쓰지 않는다', () => {
  it('feedback_add는 중앙 대화에 카드를 열 뿐 피드백 파일에 아무것도 쓰지 않고, 대화는 사용자 차례로 보인다', async () => {
    const s = await setup()
    const r = await s.ask('설정 › 에이전트 › 계정', '열린 대화는 옛 계정으로 돈다')
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json()).toMatchObject({ chat: s.central })
    const [card] = await s.cards()
    expect(card).toMatchObject({ id: r.json().card, fb: { kind: '수정', target: '설정 › 에이전트 › 계정', text: '열린 대화는 옛 계정으로 돈다' } })
    expect(card!.answer).toBeUndefined()
    expect(s.dayFiles()).toEqual([])
    expect(fs.existsSync(path.join(s.dir, 'reviews.yaml'))).toBe(false)
    expect(listAllFeedback(s.dir)).toEqual([])
    // 차례가 끝난 대화여도 답할 것으로 보인다 (대화 목록 · 알림 종이 이 줄을 읽는다)
    const row = (await s.app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats.find((c: { id: string }) => c.id === s.central)
    // 새 계약 값을 줄에 싣지 않는다 (옛 버전 기기가 모르는 값에 깨지지 않게): 있는 칸 asks와 question 한 줄로
    expect(row).toMatchObject({ state: 'idle', asks: true, waiting: { kind: 'question', text: '피드백으로 올릴까요? · 설정 › 에이전트 › 계정 · 열린 대화는 옛 계정으로 돈다' } })
    expect(row.wait).toBeUndefined()
  })

  it('카드를 연 대화는 답 전에만 고치거나 거둔다 (feedback_revise, 12/14): 파일에는 쓰지 않는다', async () => {
    const s = await setup()
    const card = (await s.ask('홈', '엉망인 글')).json().card as string
    const revise = (b: Record<string, unknown>) => s.app.inject({ method: 'POST', url: '/api/agent-central/feedback/revise', payload: { card, ...b } })
    expect((await revise({ text: '고친 글', kind: '제안' })).statusCode).toBe(200)
    expect((await s.cards())[0]).toMatchObject({ fb: { kind: '제안', target: '홈', text: '고친 글' }, revised: true })
    expect((await s.cards())[0]!.answer).toBeUndefined()
    expect((await revise({ target: '홈 #2' })).statusCode).toBe(400)
    expect((await revise({ withdraw: true })).statusCode).toBe(200)
    expect((await s.cards())[0]).toMatchObject({ answer: 'withdrawn' })
    expect(s.dayFiles()).toEqual([])
    expect(await s.chatOf(s.central)).not.toHaveProperty('waiting')
    // 거둔 카드 · 사용자가 답한 카드는 다시 고치지 못하고, 사용자도 거둔 카드는 올리지 못한다
    expect((await revise({ text: '또' })).statusCode).toBe(409)
    expect((await s.answer(card, 'file')).statusCode).toBe(409)
    const second = (await s.ask('설정')).json().card as string
    expect((await s.answer(second, 'drop')).statusCode).toBe(200)
    expect((await s.app.inject({ method: 'POST', url: '/api/agent-central/feedback/revise', payload: { card: second, text: 'x' } })).statusCode).toBe(409)
  })

  it('올리지 않기: 파일에 아무것도 없고 카드는 닫힌다', async () => {
    const s = await setup()
    const card = (await s.ask('홈')).json().card as string
    expect((await s.answer(card, 'drop')).statusCode).toBe(200)
    expect((await s.cards())[0]).toMatchObject({ answer: 'dropped' })
    expect(s.dayFiles()).toEqual([])
    expect(await s.chatOf(s.central)).not.toHaveProperty('waiting')
    // 닫은 카드는 다시 올리지 못한다
    expect((await s.answer(card, 'file')).statusCode).toBe(409)
    expect(s.dayFiles()).toEqual([])
  })

  it('올리기: 그때 처음 적히고, 다시 확인하지 않는 새 항목으로 바로 에이전트 차례가 된다', async () => {
    const s = await setup()
    const card = (await s.ask('홈', '제목을 줄여 줘', '제안')).json().card as string
    const r = await s.answer(card, 'file')
    expect(r.statusCode, r.body).toBe(200)
    const [e] = listAllFeedback(s.dir)
    expect(e).toMatchObject({ kind: '제안', target: '홈', text: '제목을 줄여 줘', by: 'central', review: { verdict: '진행' } })
    // 피드백 화면의 「뜻과 맞나요?」로 넘어가지 않는다
    expect(e!.status).toBeUndefined()
    expect(centralUnconfirmed(e!)).toBe(false)
    expect(feedbackBucket(e!)).toBe('대기')
    expect(agentTurns(e!)).toEqual(['new'])
    expect(JSON.stringify(shareableDays(s.dir))).toContain('제목을 줄여 줘')
    const [c] = await s.cards()
    expect(c).toMatchObject({ answer: 'filed', key: e!.key })
    expect(c!.edited).toBeUndefined()
    // 두 번 눌러도 항목은 하나
    expect((await s.answer(card, 'file')).statusCode).toBe(409)
    expect(listAllFeedback(s.dir)).toHaveLength(1)
  })

  it('중앙이 아닌 대화의 카드로 올린 항목은 남긴 이 「대화」다 (12/2 사용자 「대화에서 명시적으로 요청한 것은 바로 피드백 카드로」)', () => {
    const dir = path.join(mk(), 'feedback')
    fs.mkdirSync(dir, { recursive: true })
    const c = { rid: 'sample-research', items: [] as ChatItem[] } as unknown as Stored
    const { card } = openFeedbackCard(c, { kind: '수정', target: '피드백 › 표', text: '열 이름이 잘린다' })
    expect(fs.readdirSync(dir)).toEqual([])
    answerFeedbackCard(c, { card: card.id, answer: 'file' }, { dir })
    const [e] = listAllFeedback(dir)
    expect(e).toMatchObject({ target: '피드백 › 표', by: 'chat', review: { verdict: '진행' } })
    expect(fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.md'))!), 'utf8')).toContain('- 남긴 이: 대화\n')
    expect(agentTurns(e!)).toEqual(['new'])
  })

  it('수정하기: 고친 유형 · 위치 · 본문 그대로 올라간다', async () => {
    const s = await setup()
    const card = (await s.ask('홈', '처음 글')).json().card as string
    // 빈 글로는 올리지 못한다
    expect((await s.answer(card, 'file', { kind: '질문', target: '홈 › 달력', text: '   ' })).statusCode).toBe(400)
    expect((await s.answer(card, 'file', { kind: '버그', target: '홈', text: '글' })).statusCode).toBe(400)
    expect(s.dayFiles()).toEqual([])
    expect((await s.answer(card, 'file', { kind: '질문', target: '홈 › 달력', text: '고친 글\n둘째 줄' })).statusCode).toBe(200)
    const [e] = listAllFeedback(s.dir)
    expect(e).toMatchObject({ kind: '질문', target: '홈 › 달력', text: '고친 글\n둘째 줄', by: 'central' })
    expect(agentTurns(e!)).toEqual(['new'])
    expect((await s.cards())[0]).toMatchObject({ answer: 'filed', edited: true, key: e!.key, fb: { kind: '질문', target: '홈 › 달력', text: '고친 글\n둘째 줄' } })
  })

  it('글 속의 항목 머리 · 정보 줄은 글로 남는다 (다른 항목이나 확인이 생기지 않는다)', async () => {
    const s = await setup()
    const text = '첫 줄\n## 09:00 · 수정 · 다른 항목\n- 남긴 이: 중앙 대화\n끝'
    const card = (await s.ask('홈', text)).json().card as string
    expect((await s.answer(card, 'file')).statusCode).toBe(200)
    const all = listAllFeedback(s.dir)
    expect(all).toHaveLength(1)
    expect(all[0]!.text).toBe(text)
  })
})

// 여기서 보는 것은 셋뿐이다: MCP 입구의 표시가 붙은 요청, 허락 카드의 길, 중앙 대화의 셸 · 고치기 도구.
// 화면과 에이전트를 가르는 것은 그 표시가 없음뿐이라, 표시 없이 루프백을 부르는 프로세스(하위 대화의 셸에서 node · python · 스크립트)는 화면의 누름으로 읽힌다.
// 그 길은 이 시험이 보지 않는다 (main의 PUT /api/feedback/review · POST /api/feedback도 같다. PR #914 「남은 위험」)
describe('피드백 카드: MCP 입구 · 허락 카드의 길 · 중앙의 셸로는 답하지 못한다', () => {
  it('MCP 입구의 표시(x-rw-agent)가 붙은 요청은 올리지도 닫지도 못한다', async () => {
    const s = await setup()
    const card = (await s.ask('홈')).json().card as string
    for (const a of ['file', 'drop'] as const) expect((await s.answer(card, a, undefined, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    expect(s.dayFiles()).toEqual([])
    expect((await s.cards())[0]!.answer).toBeUndefined()
  })

  it('허락 카드에 답하는 길(화면 · 중앙의 chat_answer)로는 답하지 못한다', async () => {
    const s = await setup()
    const card = (await s.ask('홈')).json().card as string
    for (const answer of ['allow', 'always', 'deny']) {
      expect((await s.app.inject({ method: 'POST', url: `/api/agent-chats/${s.central}/answer`, payload: { ask: card, answer } })).statusCode).toBe(409)
      expect((await s.app.inject({ method: 'POST', url: '/api/agent-central/answer', payload: { id: s.central, ask: card, answer } })).statusCode).toBeGreaterThanOrEqual(400)
    }
    expect(s.dayFiles()).toEqual([])
    expect((await s.cards())[0]!.answer).toBeUndefined()
  })

  it('중앙 대화의 셸만: curl로 피드백 API를 부르는 명령은 사용자에게 묻고(막지 않음), 피드백 파일을 직접 쓰는 명령 · 고치기 도구는 막힌다', () => {
    const ctx: PolicyCtx = { rid: '_central', write: 'read', mode: 'edit', planOk: false, scope: { kind: 'all' }, repo: '/w/app', readable: [], claimedBy: () => undefined }
    const posts = [
      `curl -s -X POST http://127.0.0.1:5174/api/feedback -H 'content-type: application/json' -d '{"kind":"수정","target":"홈","text":"글"}'`,
      `curl -s -X POST http://127.0.0.1:5174/api/agent-chats/c1/feedback-card -H 'content-type: application/json' -d '{"card":"abc","answer":"file"}'`,
      `curl -s -X PUT http://127.0.0.1:5174/api/feedback/review -H 'content-type: application/json' -d '{"key":"k","verdict":"진행"}'`,
    ]
    // 묻는 카드는 명령을 그대로 보이고 사용자가 답한다 (묻지 않고 지나가지 않는다). 중앙 대화의 판정만 본다: 하위 대화의 셸은 보지 않는다
    for (const command of posts) expect(judge(ctx, 'Bash', { command }).kind, command).toBe('ask')
    const writes = [
      `printf '## 09:00 · 수정 · 홈\\n\\n글\\n' >> ~/.config/research-workspace/personal/feedback/2026-12-01.md`,
      `tee -a /w/personal/feedback/2026-12-01.md < /tmp/a.md`,
      `cp /tmp/a.md /w/personal/feedback/2026-12-01.md`,
    ]
    for (const command of writes) expect(judge(ctx, 'Bash', { command }).kind, command).toBe('deny')
    for (const tool of ['Write', 'Edit']) expect(judge(ctx, tool, { file_path: '/w/personal/feedback/2026-12-01.md' }).kind, tool).toBe('deny')
    // 카드를 여는 도구는 그대로 부를 수 있다 (쓰지 않는다)
    expect(judge(ctx, 'mcp__workbench__feedback_add', {}).kind).toBe('allow')
  })
})

describe('피드백 카드: 답할 때까지 남는다', () => {
  it('차례가 끝나도 · 멈춰도 · 앱이 다시 켜져도 닫히지 않고, 그 뒤에 올리면 올라간다', async () => {
    const s = await setup()
    const card = (await s.ask('홈')).json().card as string
    // 새 차례가 돌고 끝난다
    expect((await s.app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '다른 말' } })).statusCode).toBe(200)
    await s.idle(s.central)
    expect((await s.app.inject({ method: 'POST', url: `/api/agent-chats/${s.central}/stop`, payload: {} })).statusCode).toBe(200)
    expect((await s.cards())[0]!.answer).toBeUndefined()
    await s.app.close()
    apps.length = 0
    // 다시 켠 앱 (같은 설정 폴더)
    const again = await (async () => {
      const app = buildApp({ configDir: path.join(s.root, 'config'), agentRunner: runner, feedbackDir: s.dir })
      apps.push(app)
      return app
    })()
    const chat = (await again.inject({ method: 'GET', url: `/api/agent-chats/${s.central}` })).json().chat as Chat
    expect(chat.items.find((it) => it.kind === 'feedback')).toMatchObject({ id: card })
    // 멈춘 중앙: 답할 것으로 보이되(asks) 허락을 기다리는 것(wait)은 아니다 (「이어 하기」가 사라지지 않는다)
    expect(chat.asks).toBe(true)
    expect(chat.wait).toBeUndefined()
    expect(s.dayFiles()).toEqual([])
    expect((await again.inject({ method: 'POST', url: `/api/agent-chats/${s.central}/feedback-card`, payload: { card, answer: 'file' } })).statusCode).toBe(200)
    expect(listAllFeedback(s.dir)).toHaveLength(1)
  })

  it('같은 글의 열린 카드는 하나이고, 답하지 않은 카드는 정한 수까지만 쌓인다', async () => {
    const s = await setup()
    const a = (await s.ask('홈')).json().card
    expect((await s.ask('홈')).json().card).toBe(a)
    for (let i = 1; i < OPEN_CARDS_MAX; i++) expect((await s.ask(`홈 ${i}`)).statusCode).toBe(200)
    expect((await s.ask('넘침')).statusCode).toBe(409)
    expect(await s.cards()).toHaveLength(OPEN_CARDS_MAX)
    expect(s.dayFiles()).toEqual([])
  })

  it('중앙 대화가 없거나 유형이 옛것이면 카드를 열지 않는다', async () => {
    const root = mk()
    const dir = path.join(root, 'feedback')
    fs.mkdirSync(dir)
    const app = buildApp({ configDir: path.join(root, 'config'), agentRunner: runner, feedbackDir: dir })
    apps.push(app)
    expect((await app.inject({ method: 'POST', url: '/api/agent-central/feedback/add', payload: { kind: '수정', target: '홈', text: '글' } })).statusCode).toBe(409)
    expect((await app.inject({ method: 'POST', url: '/api/agent-central/feedback/add', payload: { kind: '버그', target: '홈', text: '글' } })).statusCode).toBe(400)
    expect(fs.readdirSync(dir)).toEqual([])
  })
})

describe('피드백 카드: 위치와 사라짐', () => {
  it('위치 끝이 「 #숫자」면 카드를 열 때도 고쳐 올릴 때도 거절한다 (항목 키가 다른 항목과 겹치지 않게)', async () => {
    const s = await setup()
    expect((await s.ask('홈 #2')).statusCode).toBe(400)
    expect(await s.cards()).toHaveLength(0)
    const card = (await s.ask('홈 #둘')).json().card as string
    expect((await s.answer(card, 'file', { kind: '수정', target: '홈 › 달력 #12', text: '글' })).statusCode).toBe(400)
    expect((await s.cards())[0]!.answer).toBeUndefined()
    expect(s.dayFiles()).toEqual([])
    expect((await s.answer(card, 'file', { kind: '수정', target: '홈 › 달력 #12 뒤', text: '글' })).statusCode).toBe(200)
  })

  it('중앙을 새로 시작하면 답 없는 카드는 새 중앙으로 옮겨 가고, 답한 카드는 옛 중앙에 남는다', async () => {
    const s = await setup()
    const dropped = (await s.ask('닫을 것')).json().card as string
    expect((await s.answer(dropped, 'drop')).statusCode).toBe(200)
    const card = (await s.ask('홈')).json().card as string
    const fresh = await s.app.inject({ method: 'POST', url: '/api/agent-central/fresh', payload: { from: s.central, text: '넘길 요약' } })
    expect(fresh.statusCode, fresh.body).toBe(200)
    const next = fresh.json().chat.id as string
    expect(next).not.toBe(s.central)
    const cardsOf = async (id: string) => (await s.chatOf(id)).items.filter((it): it is Card => it.kind === 'feedback').map((it) => it.id)
    expect(await cardsOf(next)).toEqual([card])
    expect(await cardsOf(s.central)).toEqual([dropped])
    expect(s.dayFiles()).toEqual([])
    // 새 중앙에서 답한다
    await s.idle(next)
    expect((await s.answer(card, 'file', undefined, undefined, next)).statusCode).toBe(200)
    expect(listAllFeedback(s.dir)).toHaveLength(1)
  })

  it('대화가 길어 앞이 잘려도 답 없는 카드는 남는다', async () => {
    const s = await setup()
    const card = (await s.ask('홈')).json().card as string
    await s.app.close()
    apps.length = 0
    // 저장된 중앙 대화에 줄을 많이 끼워 넣는다: 카드가 맨 앞, 그 뒤로 한도(400)를 넘는 글
    const file = path.join(s.root, 'config', 'agent-chats', `${s.central}.json`)
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'))
    const first = saved.items.find((it: ChatItem) => it.kind === 'feedback')
    const filler = Array.from({ length: 450 }, (_, i) => ({ kind: 'text', at: first.at, text: `줄 ${i}` }))
    saved.items = [first, { kind: 'feedback', at: first.at, id: 'answered1', fb: first.fb, answer: 'dropped', answeredAt: first.at }, ...filler]
    fs.writeFileSync(file, JSON.stringify(saved))
    const app = buildApp({ configDir: path.join(s.root, 'config'), agentRunner: runner, feedbackDir: s.dir })
    apps.push(app)
    // 다시 저장되게 카드 하나를 더 연다
    expect((await app.inject({ method: 'POST', url: '/api/agent-central/feedback/add', payload: { kind: '수정', target: '둘째', text: '글' } })).statusCode).toBe(200)
    const chat = (await app.inject({ method: 'GET', url: `/api/agent-chats/${s.central}` })).json().chat as Chat
    const ids = chat.items.filter((it): it is Card => it.kind === 'feedback').map((it) => it.id)
    expect(ids).toContain(card)
    expect(ids).not.toContain('answered1')
    expect(chat.trimmed).toBeGreaterThan(40)
    expect(chat.items.length).toBeLessThanOrEqual(401)
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${s.central}/feedback-card`, payload: { card, answer: 'file' } })).statusCode).toBe(200)
    expect(listAllFeedback(s.dir)).toHaveLength(1)
  })

  it('목록 줄: 차례가 도는 중앙 · 보관한 대화는 답할 것으로 세지 않고, 멈춤 · 오류인 중앙은 세되 허락 기다림(wait)은 아니다', async () => {
    const s = await setup()
    await s.ask('홈')
    const saved = JSON.parse(fs.readFileSync(path.join(s.root, 'config', 'agent-chats', `${s.central}.json`), 'utf8'))
    const row = (o: object) => rowOf({ ...saved, ...o })
    for (const state of ['idle', 'stopped', 'error']) expect(row({ state }), state).toMatchObject({ asks: true, waiting: { kind: 'question' } })
    for (const state of ['idle', 'stopped', 'error']) expect(row({ state }).wait, state).toBeUndefined()
    for (const state of ['running', 'queued']) { expect(row({ state }).asks, state).toBeUndefined(); expect(row({ state }).waiting, state).toBeUndefined() }
    expect(row({ state: 'idle', archived: true }).asks).toBeUndefined()
  })
})

describe('카드의 유형', () => {
  it('피드백 모드에서 고르는 유형과 같다 (계약이 울타리 밖에 다시 적은 목록)', () => {
    expect([...FEEDBACK_CARD_KINDS]).toEqual([...FEEDBACK_PICKABLE_KINDS])
  })
})

describe('중앙에게 알리는 카드 소식', () => {
  const card = (o: Partial<Card>): Card => ({ kind: 'feedback', at: '2026-12-01T00:00:00.000Z', id: 'c1', fb: { kind: '수정', target: '홈', text: '글' }, ...o })
  it('기다리는 카드는 늘, 답이 난 카드는 한 번만 알린다', () => {
    const told = new Set<string>()
    expect(feedbackCardNote([card({})], told, 0)).toContain('card c1 "홈": the user has not answered yet; nothing is filed')
    expect(feedbackCardNote([card({})], told, 0)).toContain('has not answered yet')
    const filed = [card({ answer: 'filed', answeredAt: '2026-12-01T00:01:00.000Z', key: '2026-12-01 09:01 홈', edited: true })]
    expect(feedbackCardNote(filed, told, 0)).toMatch(/the user filed it after editing the text as feedback `2026-12-01 09:01 홈` \(수정\)/)
    expect(feedbackCardNote(filed, told, 0)).toBe('')
    expect(feedbackCardNote([card({ id: 'c2', answer: 'dropped', answeredAt: '2026-12-01T00:01:00.000Z' })], told, 0)).toContain('chose not to file it')
  })
  it('앱을 켜기 전에 답한 지난 카드는 다시 알리지 않는다', () => {
    expect(feedbackCardNote([card({ answer: 'filed', answeredAt: '2026-12-01T00:01:00.000Z' })], new Set(), Date.parse('2026-12-01T00:02:00.000Z'))).toBe('')
    expect(feedbackCardNote([{ kind: 'text', at: '', text: '글' }], new Set(), 0)).toBe('')
  })
})
