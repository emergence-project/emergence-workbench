// 피드백 카드 (12/1 사용자 결정 「중앙이 피드백을 올리기 전에 그 대화에서 카드로 묻기」): 중앙의 feedback_add는 카드를 열 뿐이고,
// 사용자가 카드에서 「올리기」를 누른 때에만 피드백 파일에 적힌다. 올린 항목은 다시 확인하지 않고 에이전트 차례가 된다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { agentTurns, centralUnconfirmed, feedbackBucket } from '@rw/core'
import { FEEDBACK_CARD_KINDS, type Chat, type ChatItem } from '@rw/core/contract/agentChats'
import { FEEDBACK_PICKABLE_KINDS } from '@rw/core/contract/feedback'
import { judge, type AgentRunner, type PolicyCtx, type RunEvent } from './agentChats.js'
import { feedbackCardNote, OPEN_CARDS_MAX } from './agentFeedbackCard.js'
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
    expect(row).toMatchObject({ state: 'idle', wait: 'feedback', waiting: { kind: 'feedback', text: '설정 › 에이전트 › 계정 · 열린 대화는 옛 계정으로 돈다' } })
  })

  it('올리지 않기: 파일에 아무것도 없고 카드는 닫힌다', async () => {
    const s = await setup()
    const card = (await s.ask('홈')).json().card as string
    expect((await s.answer(card, 'drop')).statusCode).toBe(200)
    expect((await s.cards())[0]).toMatchObject({ answer: 'dropped' })
    expect(s.dayFiles()).toEqual([])
    expect((await s.chatOf(s.central)).wait).toBeUndefined()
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

describe('피드백 카드: 답하는 것은 사용자의 누름뿐', () => {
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

  it('중앙의 셸: 피드백 API를 부르는 명령은 사용자에게 묻고, 피드백 파일을 직접 쓰는 명령 · 고치기 도구는 막힌다', () => {
    const ctx: PolicyCtx = { rid: '_central', write: 'read', mode: 'edit', planOk: false, scope: { kind: 'all' }, repo: '/w/app', readable: [], claimedBy: () => undefined }
    const posts = [
      `curl -s -X POST http://127.0.0.1:5174/api/feedback -H 'content-type: application/json' -d '{"kind":"수정","target":"홈","text":"글"}'`,
      `curl -s -X POST http://127.0.0.1:5174/api/agent-chats/c1/feedback-card -H 'content-type: application/json' -d '{"card":"abc","answer":"file"}'`,
      `curl -s -X PUT http://127.0.0.1:5174/api/feedback/review -H 'content-type: application/json' -d '{"key":"k","verdict":"진행"}'`,
    ]
    // 묻는 카드는 명령을 그대로 보이고 사용자가 답한다 (묻지 않고 지나가지 않는다)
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
    expect(chat.wait).toBe('feedback')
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
