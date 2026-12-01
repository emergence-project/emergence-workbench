// 중앙 대화가 남긴 피드백의 확인 문지기 (#839 독립 검토의 후속): 사용자가 피드백 화면에서 진행으로 확인하기 전에는
// 에이전트 도구가 그 확인을 대신 적지 못하고, 논의 뒤에도 묻는 답만 적히고, 사용자는 늘 중단으로 닫을 수 있다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { agentTurns, centralUnconfirmed, feedbackBucket, userTurn } from '@rw/core'
import type { AgentRunner, RunEvent } from './agentChats.js'
import { buildApp } from './app.js'
import { sampleAppWork } from './appWorktree.js'
import { addFeedbackComment, appendFeedback, listAllFeedback, setFeedbackReview, writeFeedbackAnswer } from './feedback.js'
import { shareableDays } from './feedbackHeld.js'

const tmp: string[] = []
const mk = () => { const d = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'fbguard-')); tmp.push(d); return d }
const apps: ReturnType<typeof buildApp>[] = []
afterEach(async () => {
  vi.useRealTimers()
  for (const a of apps.splice(0)) await a.close()
  for (const d of tmp.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})

const cwds: string[] = []
const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
  cwds.push(input.cwd)
  yield { type: 'session', id: 's1' }
  yield { type: 'text', text: 'ok' }
  yield { type: 'result', ok: true }
}

/** 피드백 폴더와 앱 고치기 대화를 갖춘 앱. 판정 · 처리의 시각은 분까지만 적히므로(다시 처리했는지는 그 시각으로 가린다) 걸음마다 시계를 1분씩 민다 */
function setup(duringShot?: () => Promise<unknown>) {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 1, 9, 0) })
  const tick = () => vi.setSystemTime(Date.now() + 60_000)
  const root = mk()
  const dir = path.join(root, 'feedback')
  fs.mkdirSync(dir)
  const shots = path.join(root, 'shots')
  fs.mkdirSync(shots)
  const app = buildApp({ configDir: path.join(root, 'config'), agentRunner: runner, agentApp: { ...sampleAppWork(path.join(root, 'wt'), shots), shot: async () => { await duringShot?.(); return Buffer.from('PNG') } }, feedbackDir: dir })
  apps.push(app)
  const item = (target: string) => listAllFeedback(dir).find((e) => e.target === target)!
  // 확인 전인 옛 항목 (12/1부터 중앙의 feedback_add는 카드를 열 뿐 쓰지 않는다: agentFeedbackCard.test.ts). 서버의 쓰는 함수로 만든다
  const central = async (target: string, kind: '수정' | '질문' | '제안' = '수정') => { appendFeedback(dir, { kind, target, text: `${target} 글` }, new Date(), 'central') }
  const mine = async (target: string) => { expect((await app.inject({ method: 'POST', url: '/api/feedback', payload: { kind: '수정', target, text: `${target} 글` } })).statusCode).toBe(200) }
  /** 피드백 화면의 판정 */
  const screen = (target: string, verdict: string | null, note?: string, headers?: Record<string, string>) => {
    tick()
    return app.inject({ method: 'PUT', url: '/api/feedback/review', payload: { key: item(target).key, verdict, ...(note && { note }) }, ...(headers && { headers }) })
  }
  /** 그 항목을 앱 고치기 대화에 맡긴다 (에이전트 차례여야 한다) */
  const handOff = async (target: string): Promise<string> => {
    const r = await app.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key: item(target).key } })
    expect(r.statusCode, r.body).toBe(200)
    const id = r.json().chat.id as string
    await vi.waitFor(async () => expect((await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat.state).toBe('idle'))
    return id
  }
  /** 에이전트 도구 feedback_answer */
  const answer = (id: string, payload: Record<string, unknown>) => {
    tick()
    return app.inject({ method: 'POST', url: `/api/agent-chats/${id}/feedback/answer`, payload })
  }
  const shared = () => Object.values(shareableDays(dir)).join('\n')
  const files = () => ({ reviews: fs.existsSync(path.join(dir, 'reviews.yaml')) ? fs.readFileSync(path.join(dir, 'reviews.yaml'), 'utf8') : '', status: fs.existsSync(path.join(dir, 'status.yaml')) ? fs.readFileSync(path.join(dir, 'status.yaml'), 'utf8') : '' })
  return { app, dir, item, central, mine, screen, handOff, answer, shared, files, tick }
}

describe('발견 1: 확인 전 중앙 항목의 진행(확인)은 피드백 화면에서만', () => {
  it('논의 뒤 맡은 대화가 feedback_answer의 verdict로 진행을 적지 못하고, 보내기에도 들지 않는다', async () => {
    const s = setup()
    await s.central('홈')
    expect((await s.screen('홈', '논의', '두 안으로')).statusCode).toBe(200)
    expect(agentTurns(s.item('홈'))).toEqual(['discuss'])
    const id = await s.handOff('홈')
    const before = s.files()
    const r = await s.answer(id, { verdict: '진행', verdictNote: '그대로 해 주세요' })
    expect(r.statusCode, r.body).toBe(400)
    expect(r.json().error).toMatch(/피드백 화면/)
    // 처리와 함께 보내도 마찬가지고, 아무것도 적히지 않는다
    const both = await s.answer(id, { verdict: '진행', state: '반영', note: '수정 완료 (#1)' })
    expect(both.statusCode, both.body).toBe(400)
    expect(s.files()).toEqual(before)
    expect(centralUnconfirmed(s.item('홈'))).toBe(true)
    expect(s.shared()).not.toContain('홈 글')
    // 사용자가 피드백 화면에서 진행하면 확인된다
    expect((await s.screen('홈', '진행')).statusCode).toBe(200)
    expect(centralUnconfirmed(s.item('홈'))).toBe(false)
    expect(s.shared()).toContain('홈 글')
  })

  it('중단 뒤 코멘트로 에이전트 차례가 된 항목도 에이전트가 진행을 적지 못한다 (코멘트 답은 된다)', async () => {
    const s = setup()
    await s.central('노트')
    expect((await s.screen('노트', '중단')).statusCode).toBe(200)
    const c = addFeedbackComment(s.dir, s.item('노트').key, '이건 왜 남겼나요?')
    expect(agentTurns(s.item('노트'))).toEqual(['comment'])
    const id = await s.handOff('노트')
    expect((await s.answer(id, { verdict: '진행' })).statusCode).toBe(400)
    expect((await s.answer(id, { verdict: '진행', replies: [{ to: c.at, note: '사용자의 말을 옮겼습니다.' }] })).statusCode).toBe(400)
    expect(s.item('노트').status?.replies).toBeUndefined()
    expect(centralUnconfirmed(s.item('노트'))).toBe(true)
    expect(s.shared()).not.toContain('노트 글')
    const ok = await s.answer(id, { replies: [{ to: c.at, note: '사용자의 말을 옮겼습니다.' }] })
    expect(ok.statusCode, ok.body).toBe(200)
    expect(centralUnconfirmed(s.item('노트'))).toBe(true)
    expect(s.shared()).not.toContain('노트 글')
  })

  it('피드백 화면의 길에 MCP 입구의 표시(x-rw-agent)가 붙어 오면 확인 전 진행을 받지 않는다', async () => {
    const s = setup()
    await s.central('홈')
    expect((await s.screen('홈', '진행', undefined, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(400)
    expect(centralUnconfirmed(s.item('홈'))).toBe(true)
    expect((await s.screen('홈', '진행')).statusCode).toBe(200)
  })

  it('고친 뒤 그림을 기다리는 동안 사용자가 확인을 되돌리면, 함께 온 에이전트의 진행은 적히지 않는다', async () => {
    let undo: (() => Promise<unknown>) | undefined
    const s = setup(() => undo?.() ?? Promise.resolve())
    await s.central('홈')
    expect((await s.screen('홈', '진행')).statusCode).toBe(200)
    const id = await s.handOff('홈')
    expect((await s.app.inject({ method: 'POST', url: `/api/agent-chats/${id}/app/submit`, payload: { title: '홈 제목', body: '' } })).statusCode).toBe(200)
    expect((await s.answer(id, { state: '반영', note: '수정 완료 (#234)' })).statusCode).toBe(200)
    // 확인된 항목이라 부를 때는 에이전트 도구의 진행이 통과한다. 그림을 받는 사이 사용자가 화면에서 확인을 되돌린다
    undo = async () => { undo = undefined; expect((await s.screen('홈', null)).statusCode).toBe(200) }
    const before = () => s.files()
    const r = await s.answer(id, { verdict: '진행', verdictNote: '좁은 폭도', state: '반영', note: '수정 완료 (#234)', after: 'home' })
    expect(centralUnconfirmed(s.item('홈'))).toBe(true)
    expect(s.item('홈').review).toBeUndefined()
    expect(r.statusCode, r.body).toBe(400)
    expect(s.shared()).not.toContain('홈 글')
    expect(before().reviews).not.toContain('진행')
  })

  it('한 호출은 전부 되거나 전부 안 된다: 처리가 문지기에 막히면 판정도 남지 않는다', async () => {
    const s = setup()
    await s.central('홈')
    await s.screen('홈', '논의', '두 안으로')
    const id = await s.handOff('홈')
    const before = s.files()
    // 중단을 적으면 논의 차례가 아니게 되어 처리가 막힌다: 전에는 중단만 반쪽으로 남았다
    const r = await s.answer(id, { verdict: '중단', state: '반영', note: '수정 완료 (#1)' })
    expect(s.item('홈').review).toMatchObject({ verdict: '논의' })
    expect(s.files()).toEqual(before)
    expect(r.statusCode, r.body).toBe(400)
    // 미리 보는 문지기를 지난 뒤에 처리 쓰기가 실패해도(붙일 처리가 없는데 시안만 보냄) 방금 적은 판정을 되돌린다
    fs.mkdirSync(path.join(cwds.at(-1)!, 'mockups'), { recursive: true })
    fs.writeFileSync(path.join(cwds.at(-1)!, 'mockups', 'two-ways.png'), 'png')
    const half = await s.answer(id, { verdict: '중단', mockups: ['two-ways'] })
    expect(half.statusCode, half.body).toBeGreaterThanOrEqual(400)
    expect(half.json().error).toMatch(/시안을 붙일 처리/)
    expect(s.item('홈').review).toEqual(YAML.parse(before.reviews)[s.item('홈').key])
    expect(s.files().status).toBe(before.status)
  })
})

describe('발견 2: 논의 뒤에도 확인 전에는 묻는 답만, 사용자는 늘 중단으로 닫는다', () => {
  it('확인 전 중앙 항목에는 논의에 답하는 묻는 답(확인 필요 · 동의)만 적힌다', async () => {
    const s = setup()
    await s.central('홈')
    await s.central('계정', '제안')
    await s.screen('홈', '논의', '두 안으로')
    await s.screen('계정', '논의', '크기는?')
    const key = s.item('홈').key
    for (const state of ['반영', '답변', '거절', '나중에', '보류'] as const) {
      expect(() => writeFeedbackAnswer(s.dir, key, { state, note: `${state}`, ask: '물음을 붙여도' }), state).toThrow(/묻는 답/)
    }
    expect(fs.existsSync(path.join(s.dir, 'status.yaml'))).toBe(false)
    // 에이전트 도구로 오면 까닭이 적힌 400
    const id = await s.handOff('홈')
    const bad = await s.answer(id, { state: '반영', note: '수정 완료 (#1)' })
    expect(bad.statusCode, bad.body).toBe(400)
    expect(bad.json().error).toMatch(/묻는 답/)
    // 묻는 답은 된다 (제안은 동의)
    const ok = await s.answer(id, { state: '확인 필요', note: '확인 필요\n안 A · 안 B', ask: '안 A로 할까요?' })
    expect(ok.statusCode, ok.body).toBe(200)
    s.tick()
    expect(() => writeFeedbackAnswer(s.dir, s.item('계정').key, { state: '동의', note: '의견에 동의 (작음)', ask: '작게 만들까요?' })).not.toThrow()
    expect(userTurn(s.item('홈'))).toBe('answer')
    expect(userTurn(s.item('계정'))).toBe('answer')
    // 사용자는 진행 · 논의 · 중단으로 답한다 (반려 · 승인은 확인 뒤에)
    expect((await s.screen('홈', '반려', '다시')).statusCode).toBe(400)
    expect((await s.screen('홈', '승인')).statusCode).toBe(400)
    expect((await s.screen('계정', '중단')).statusCode).toBe(200)
    expect(feedbackBucket(s.item('계정'))).toBe('완료')
    expect((await s.screen('홈', '진행')).statusCode).toBe(200)
    expect(agentTurns(s.item('홈'))).toEqual(['proceed'])
    // 확인한 뒤에는 유형대로 처리한다
    s.tick()
    expect(() => writeFeedbackAnswer(s.dir, key, { state: '반영', note: '수정 완료 (#1)' })).not.toThrow()
    expect(userTurn(s.item('홈'))).toBe('confirm')
  })

  it('이미 막다른 상태가 된 항목(논의 뒤 반영이 적힌 확인 전 항목)도 중단으로 닫힌다', async () => {
    const s = setup()
    await s.central('홈')
    await s.screen('홈', '논의', '두 안으로')
    const e = s.item('홈')
    // 이 PR 전의 앱이 적은 모양을 그대로 만든다
    fs.writeFileSync(path.join(s.dir, 'status.yaml'), YAML.stringify({ [e.key]: { state: '반영', note: '수정 완료 (#1)', handled_at: '2026-11-30T20:00', by: 'claude', rework: e.review!.at } }))
    expect(userTurn(s.item('홈'))).toBe('confirm')
    expect((await s.screen('홈', '승인')).statusCode).toBe(400)
    expect((await s.screen('홈', '반려', '다시')).statusCode).toBe(400)
    const stop = await s.screen('홈', '중단')
    expect(stop.statusCode, stop.body).toBe(200)
    expect(feedbackBucket(s.item('홈'))).toBe('완료')
    expect(centralUnconfirmed(s.item('홈'))).toBe(true)
    expect(s.shared()).not.toContain('홈 글')
  })
})

describe('그대로인 것: 사용자가 직접 남긴 항목과 이미 확인된 중앙 항목', () => {
  it('사용자가 직접 남긴 항목: 논의 뒤 어떤 상태든 적히고, 결과 답에 중단은 받지 않고, 에이전트 도구의 진행은 적힌다', async () => {
    const s = setup()
    await s.mine('홈')
    writeFeedbackAnswer(s.dir, s.item('홈').key, { state: '반영', note: '수정 완료 (#1)' })
    expect((await s.screen('홈', '중단')).statusCode).toBe(400)
    expect((await s.screen('홈', '논의', '다른 안은?')).statusCode).toBe(200)
    const id = await s.handOff('홈')
    const r = await s.answer(id, { state: '답변', note: '답변: 있음' })
    expect(r.statusCode, r.body).toBe(200)
    const again = await s.answer(id, { verdict: '진행', verdictNote: '그대로', state: '반영', note: '수정 완료 (#2)' })
    expect(again.statusCode, again.body).toBe(200)
    expect(s.item('홈').review).toMatchObject({ verdict: '진행', note: '그대로' })
    expect(s.item('홈').status).toMatchObject({ state: '반영', rework: s.item('홈').review!.at })
    expect((await s.screen('홈', '승인', undefined, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(200)
  })

  it('이미 확인된 중앙 항목: 유형대로 처리하고, 에이전트 도구의 진행 · 반려도, 결과 답의 중단 거절도 전과 같다', async () => {
    const s = setup()
    await s.central('홈')
    expect((await s.screen('홈', '진행', '홈 제목만')).statusCode).toBe(200)
    expect(agentTurns(s.item('홈'))).toEqual(['new'])
    const id = await s.handOff('홈')
    expect((await s.answer(id, { state: '반영', note: '수정 완료 (#1)' })).statusCode).toBe(200)
    expect((await s.screen('홈', '중단')).statusCode).toBe(400)
    const more = await s.answer(id, { verdict: '진행', verdictNote: '좁은 폭도', state: '반영', note: '수정 완료 (#2)' })
    expect(more.statusCode, more.body).toBe(200)
    expect(s.item('홈').review).toMatchObject({ verdict: '진행', note: '좁은 폭도' })
    const back = await s.answer(id, { verdict: '반려', verdictNote: '아직 안 됨' })
    expect(back.statusCode, back.body).toBe(200)
    // 확인을 되돌리지 않은 채 판정을 이어 가도 확인은 남는다
    expect(centralUnconfirmed(s.item('홈'))).toBe(false)
    setFeedbackReview(s.dir, s.item('홈').key, '승인')
    expect(feedbackBucket(s.item('홈'))).toBe('완료')
  })
})
