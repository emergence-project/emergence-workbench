// 피드백 맡기기 (2단계 나, 10/21 "앱 안 대화 + CI가 시험"): 피드백 하나를 앱 고치기 대화에 맡기고, 그 대화가 처리 기록을 앱을 거쳐 적는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { appBriefFor, feedbackPrompt, pictureImage, type AgentRunner, type RunEvent, type RunInput } from './agentChats.js'
import { CentralChats } from './agentCentral.js'
import { buildApp } from './app.js'
import { FeedbackChats } from './agentFeedbackTick.js'
import { ChatUploads } from './chatUploads.js'
import { DeviceHub } from './deviceServer.js'
import { DEFAULT_AGENT_SETTINGS, agentTurns, type AgentSettings } from '@rw/core'
import { FeedbackAnswerBody } from '@rw/core/contract/agentChats'
import { sampleAppWork, type AppWork } from './appWorktree.js'
import { addFeedbackComment, appendFeedback, listAllFeedback, writeFeedbackAnswer } from './feedback.js'
import { AppHistory, setAppHistory } from './appHistory.js'
import { WorkbenchError } from './workbench.js'
import { readClaims } from './feedbackClaims.js'
import type { PrOnGithub } from './commitsInApp.js'
import { feedbackCloudTimezone } from './feedbackCloud.js'

const FIX = path.resolve(import.meta.dirname, '../../../fixtures/sandbox-feedback')
const REWORK = '2026-10-04 10:15 사이드바 › 목차'
const NEW = '2026-10-04 13:05 노트 화면 › 본문'
const statusOf = (dir: string) => YAML.parse(fs.readFileSync(path.join(dir, 'status.yaml'), 'utf8')) as Record<string, Record<string, unknown>>

describe('처리 기록 쓰기 (writeFeedbackAnswer)', () => {
  let dir: string
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-fbanswer-'))
    fs.cpSync(FIX, dir, { recursive: true })
  })
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('새 항목은 처리를 적고 handled_at은 시간대 없이', () => {
    writeFeedbackAnswer(dir, NEW, { state: '동의', note: '의견에 동의 (중간)\n카드 끌기는 따로 만든다.', understood: '카드 순서를 끌어서 바꾼다.' }, 'claude', new Date(2026, 9, 21, 15, 2))
    const st = statusOf(dir)[NEW]!
    expect(st).toMatchObject({ state: '동의', understood: '카드 순서를 끌어서 바꾼다.', handled_at: '2026-10-21T15:02', by: 'claude' })
    expect(listAllFeedback(dir).find((e) => e.key === NEW)!.status!.state).toBe('동의')
  })

  it('수정 요청을 다시 처리하면 그 전 처리를 revised로 옮기고 rework를 적는다', () => {
    const before = statusOf(dir)[REWORK]!
    const at = listAllFeedback(dir).find((e) => e.key === REWORK)!.review!.at
    writeFeedbackAnswer(dir, REWORK, { state: '반영', note: '수정 완료 (#300)\n경계를 끌어 너비를 바꾼다.', miss: '덜 고침', lesson: '좁은 폭도 본다.', commit: '#300', pictures: ['pictures/a.png', 'pictures/b.png'] }, 'claude', new Date(2026, 9, 21, 15, 10))
    const st = statusOf(dir)[REWORK]!
    expect(st).toMatchObject({ state: '반영', commit: '#300', rework: at, handled_at: '2026-10-21T15:10', pictures: ['pictures/a.png', 'pictures/b.png'] })
    const last = (st.revised as Record<string, unknown>[]).at(-1)!
    expect(last).toMatchObject({ at, note: before.note, miss: '덜 고침', lesson: '좁은 폭도 본다.' })
    // 다른 항목은 그대로
    expect(statusOf(dir)['2026-10-04 09:30 홈 › 할 일']).toEqual(YAML.parse(fs.readFileSync(path.join(FIX, 'status.yaml'), 'utf8'))['2026-10-04 09:30 홈 › 할 일'])
    // 다시 처리했으니 에이전트 차례가 아니다
    const e = listAllFeedback(dir).find((x) => x.key === REWORK)!
    expect(e.status!.rework).toBe(at)
  })

  it('replies만 보내면 처리는 그대로 두고 코멘트 답만 더한다', () => {
    const r = writeFeedbackAnswer(dir, NEW, { replies: [{ to: '2026-10-04T13:30', note: '네, 그렇게 합니다.' }] }, 'claude', new Date(2026, 9, 21, 15, 20))
    expect(r).toEqual({ replies: 1 })
    const st = statusOf(dir)[NEW]!
    expect(st.state).toBe('동의')
    expect(st.replies).toEqual([{ at: '2026-10-21T15:20', to: '2026-10-04T13:30', note: '네, 그렇게 합니다.', by: 'claude' }])
  })

  it('그림만 보내면 지금 처리에 붙이고 다른 칸은 그대로 둔다. 처리가 없으면 거절한다 (12/28 피드백)', () => {
    const before = statusOf(dir)[NEW]!
    writeFeedbackAnswer(dir, NEW, { pictures: ['pictures/after.png'] })
    expect(statusOf(dir)[NEW]).toEqual({ ...before, pictures: ['pictures/after.png'] })
    const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-fbpic-'))
    try {
      fs.cpSync(FIX, fresh, { recursive: true })
      expect(() => writeFeedbackAnswer(fresh, NEW, { pictures: ['pictures/after.png'] })).toThrow(/처리가 아직 없습니다/)
      expect(statusOf(fresh)[NEW]).toBeUndefined()
    } finally { fs.rmSync(fresh, { recursive: true, force: true }) }
  })
})

describe('피드백 맡기기 API', () => {
  let tmp: string
  let fb: string
  let app: ReturnType<typeof buildApp>
  const seen: RunInput[] = []
  let gate: (() => void) | null = null
  const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    seen.push(input)
    yield { type: 'session', id: 's1' }
    if (input.prompt.includes('hold')) await new Promise<void>((r) => { gate = r })
    yield { type: 'text', text: 'ok' }
    yield { type: 'result', ok: true }
  }
  const get = async (id: string) => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat

  beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-fbhand-'))
    fb = path.join(tmp, 'feedback')
    fs.cpSync(FIX, fb, { recursive: true })
    const shots = path.join(tmp, 'shots')
    fs.mkdirSync(shots)
    fs.writeFileSync(path.join(shots, 'sidebar.png'), 'PNG')
    const work: AppWork = { ...sampleAppWork(path.join(tmp, 'wt'), shots) }
    app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentApp: work, feedbackDir: fb })
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('에이전트 차례인 항목을 앱 고치기 대화에 맡기고, 그 대화가 PR · 그림과 함께 처리 기록을 적는다', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key: REWORK } })
    expect(res.statusCode, res.body).toBe(200)
    const id = res.json().chat.id as string
    expect(res.json().chat).toMatchObject({ rid: '_app', feedback: REWORK, scope: { kind: 'app' } })
    await vi.waitFor(async () => expect((await get(id)).state).toBe('idle'))
    const input = seen.at(-1)!
    expect(input.prompt).toContain(`- key: ${REWORK}`)
    expect(input.prompt).toContain('수정 요청')
    expect(input.brief).toContain('feedback_answer')
    // 시작한 곳이 첫 말과 작업 설명의 링크에 붙는다 (명세 133 「대화와 잇기」)
    expect(input.prompt).toContain(`This work started from: feedback ${REWORK}`)
    expect((await app.inject({ method: 'GET', url: `/api/agent-chats/${id}/board` })).json()).toMatchObject({ work: { rows: [{ id: 'w1', feedback: REWORK, sourced: true }] } })
    // 목록에서 대화와 피드백이 이어진다
    const list = (await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats as { id: string; feedback?: string }[]
    expect(list.find((c) => c.id === id)?.feedback).toBe(REWORK)
    // 그림은 PR을 연 뒤에만 (after만 보낸 것도 계약은 지난다: 400이 아니라 409)
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/feedback/answer`, payload: { after: 'sidebar' } })).statusCode).toBe(409)
    const early = await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/feedback/answer`, payload: { state: '반영', note: '수정 완료', after: 'sidebar' } })
    expect(early.statusCode).toBe(409)
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/app/submit`, payload: { title: '목차 너비', body: '' } })).statusCode).toBe(200)
    const r = await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/feedback/answer`, payload: { state: '반영', note: '수정 완료 (#234)\n끌어서 바꾼다.', miss: '덜 고침', lesson: '좁은 폭도 본다.', after: 'sidebar' } })
    expect(r.statusCode, r.body).toBe(200)
    const st = statusOf(fb)[REWORK]!
    expect(st).toMatchObject({ state: '반영', commit: '#234', by: 'claude' })
    // 이 항목은 남길 때 그림이 없어 후 한 장만 붙는다 (12/28 피드백)
    expect(st.pictures).toEqual([expect.stringMatching(/^pictures\/.*-sidebar-after\.png$/)])
    expect(fs.existsSync(path.join(fb, (st.pictures as string[])[0]!))).toBe(true)
    // 다시 처리했으니 더는 에이전트 차례가 아니다
    expect((await app.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key: REWORK } })).statusCode).toBe(400)
  })

  it('새 코멘트가 오면 같은 항목의 앞 대화를 이어서 맡긴다 (새 대화를 열지 않는다, 11/20)', async () => {
    const before = (await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats.length as number
    const first = (await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats.find((c: { feedback?: string }) => c.feedback === REWORK) as { id: string }
    expect((await app.inject({ method: 'POST', url: '/api/feedback/comment', payload: { key: REWORK, note: '좁은 창에서는?' } })).statusCode).toBe(200)
    const res = await app.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key: REWORK } })
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json().chat.id).toBe(first.id)
    expect(res.json().chat.handed).toBeTruthy()
    await vi.waitFor(async () => expect((await get(first.id)).state).toBe('idle'))
    expect(seen.at(-1)!.prompt).toContain('좁은 창에서는?')
    expect((await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats.length).toBe(before)
  })

  it('사용자가 대화에서 말한 판정을 verdict로 적는다: 화면과 같은 규칙, 새 처리보다 먼저', async () => {
    const id = ((await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats.find((c: { feedback?: string }) => c.feedback === REWORK) as { id: string }).id
    // 결과를 알린 답에는 중단을 쓰지 않고, 논의는 말이 있어야 한다
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/feedback/answer`, payload: { verdict: '중단' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/feedback/answer`, payload: { verdict: '논의' } })).statusCode).toBe(400)
    // 처리를 적지 못하면(없는 시안을 빼라고 함) 판정도 적지 않는다: 전에는 판정만 적히고 처리는 빠져, 다시 부르면 판정이 두 번이 됐다
    const was = listAllFeedback(fb).find((x) => x.key === REWORK)!.review
    const half = await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/feedback/answer`, payload: { verdict: '진행', verdictNote: '좁은 폭도 맞춰 줘', state: '반영', note: '수정 완료', dropMockups: ["no-such-mockup"] } })
    expect(half.statusCode, half.body).toBe(400)
    expect(listAllFeedback(fb).find((x) => x.key === REWORK)!.review).toEqual(was)
    const r = await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/feedback/answer`, payload: { verdict: '진행', verdictNote: '좁은 폭도 맞춰 줘', state: '반영', note: '수정 완료 (#234)\n좁은 폭도 맞춘다.' } })
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json()).toMatchObject({ verdict: '진행', state: '반영' })
    const item = listAllFeedback(fb).find((x) => x.key === REWORK)!
    expect(item.review).toMatchObject({ verdict: '진행', note: '좁은 폭도 맞춰 줘' })
    // 판정을 먼저 적었으니 새 처리는 그 진행에 답한 것: 앞 처리는 revised로
    expect(statusOf(fb)[REWORK]!.rework).toBe(item.review!.at)
  })

  it('같은 피드백을 맡은 대화가 도는 동안 그 항목은 다시 맡기지 않는다. 모르는 키 · 맡지 않은 대화도 거절', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key: NEW } })
    expect(res.statusCode, res.body).toBe(200)
    const id = res.json().chat.id as string
    // 첫 차례가 끝나기 전에 같은 대화에 이어서 지시해 붙잡아 둔다
    await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/messages`, payload: { text: 'hold' } })
    await vi.waitFor(() => expect(gate).not.toBeNull())
    expect((await app.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key: NEW } })).statusCode).toBe(409)
    gate!()
    await vi.waitFor(async () => expect((await get(id)).state).toBe('idle'))
    expect((await app.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { key: 'nope' } })).statusCode).toBe(404)
    const plain = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: '_app', text: '그냥 고침' } })
    const pid = plain.json().chat.id as string
    await vi.waitFor(async () => expect((await get(pid)).state).toBe('idle'))
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${pid}/feedback/answer`, payload: { state: '답변', note: '답변: 있음' } })).statusCode).toBe(400)
    // state 없이 note만은 받지 않는다
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/feedback/answer`, payload: { note: 'x' } })).statusCode).toBe(400)
  })

  it('맡길 때 그림은 첫 지시에 붙이고, 너무 크거나 그림이 아니면 붙이지 않는다', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-pic-'))
    fs.writeFileSync(path.join(d, 'a.png'), Buffer.from([1, 2, 3]))
    fs.writeFileSync(path.join(d, 'big.png'), Buffer.alloc(3_600_000))
    fs.writeFileSync(path.join(d, 'a.txt'), 'x')
    expect(pictureImage(path.join(d, 'a.png'))).toEqual([{ type: 'image/png', data: 'AQID' }])
    expect(pictureImage(path.join(d, 'big.png'))).toBeUndefined()
    expect(pictureImage(path.join(d, 'a.txt'))).toBeUndefined()
    fs.rmSync(d, { recursive: true, force: true })
  })

  it('첫 지시와 안내', () => {
    const e = listAllFeedback(FIX).find((x) => x.key === REWORK)!
    const p = feedbackPrompt(e, ['수정 요청'], '/fb/pictures/x.png')
    expect(p).toContain('- key: 2026-10-04 10:15 사이드바 › 목차')
    expect(p).toContain('/fb/pictures/x.png')
    expect(p).toContain(e.review!.verdict)
    expect(appBriefFor({ branch: 'b', write: 'notes' })).not.toContain('feedback_answer')
    expect(appBriefFor({ branch: 'b', write: 'notes' })).toContain('never name real research projects, people, personal emails or local paths')
    expect(appBriefFor({ branch: 'b', write: 'notes', feedback: true })).toContain('feedback_answer')
  })
})

describe('피드백 대화 돌보기 (설정 › 에이전트 "앱 피드백")', () => {
  let tmp: string
  let fb: string
  let chats: CentralChats
  const prompts: string[] = []
  let ci: { done: boolean; ok: boolean; log?: string; link: string; conflict?: true } = { done: false, ok: false, link: 'r1' }
  const merged: string[] = []
  let inApp: boolean | undefined
  let prInApp: boolean | undefined
  let prOnMain: boolean | undefined
  let onGithub: PrOnGithub | undefined
  let conflicted = false
  let onConflicted: (() => void) | undefined
  let userMerged: string | undefined
  let settings: AgentSettings = { ...DEFAULT_AGENT_SETTINGS }
  const runner: AgentRunner = async function* (input): AsyncIterable<RunEvent> {
    prompts.push(input.prompt)
    yield { type: 'result', ok: true } as RunEvent
  }
  const idle = (id: string) => vi.waitFor(() => expect(chats.get(id).state).not.toBe('running'))
  /** 작업 현황이 「내 말」로 세는 글 (작업 현황은 CentralChats가 센다) */
  const mineOf = (id: string) => chats.board(id).work!.loose.map((x) => x.text)

  beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-fbtick-'))
    fb = path.join(tmp, 'feedback')
    fs.cpSync(FIX, fb, { recursive: true })
    const base = sampleAppWork(path.join(tmp, 'wt'))
    const work: AppWork = {
      ...base,
      async checks(dir, branch) {
        const r = await base.checks(dir, branch)
        return { ...r, done: ci.done, ok: ci.ok, checks: [{ name: 'check', state: ci.done ? (ci.ok ? 'SUCCESS' : 'FAILURE') : 'IN_PROGRESS', link: ci.link }], ...(ci.log ? { log: ci.log } : {}), ...(ci.conflict && { conflict: true as const }) }
      },
      async merge(_dir, branch) { merged.push(branch); return { number: 234, sha: 'abc1234def' } },
      async conflicted() { onConflicted?.(); return conflicted },
      async prMerged() { return userMerged ? { number: 77, sha: userMerged } : undefined },
    }
    chats = new CentralChats({
      dir: path.join(tmp, 'chats'), runner, limit: 2,
      project: () => ({ repo: tmp, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {},
      app: work, feedback: { dir: fb }, settings: () => settings, inApp: async () => inApp, prInApp: async () => prInApp, prOnMain: async () => prOnMain,
      prOnGithub: async () => { if (!onGithub) throw new Error('gh down'); return onGithub },
    })
  })
  afterAll(() => {
    chats.stopAll()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('끄면 맡기지 못한다', () => {
    settings = { ...settings, feedback: 'off' }
    expect(chats.handOffOk).toBe(false)
    expect(() => chats.handOff(NEW)).toThrow()
    settings = { ...settings, feedback: 'manual' }
    expect(chats.handOffOk).toBe(true)
  })

  /** 사용자가 멈춘 · 「모두 멈추기」로 끝난 · 클라우드로 올리려고 정리하는 대화에는 PR의 알림을 보내지 않고, 보냈다고 적지도 않는다. 끝나면 쉬는 대화로 되돌린다 */
  const letBe = async (id: string) => {
    const c = chats['chats'].get(id)!, marks = () => [prompts.length, c.ciSeen, c.ciRetries, c.clashTold], was = marks()
    const states: [string, () => void, () => void][] = [
      ['멈춤', () => { c.state = 'stopped'; c.stoppedBy = 'user' }, () => { c.state = 'idle'; delete c.stoppedBy }],
      ['모두 멈춤', () => { c.entrust = { spec: 's', unit: 'PR 1', run: 'r', over: true } }, () => { delete c.entrust }],
      ['정리 중', () => { c.cloud = { kind: 'claude', state: 'tidy', since: '2027-01-01T00:00:00Z' } }, () => { delete c.cloud }],
    ]
    for (const [name, on, off] of states) { on(); chats['ghAsked'].clear(); await chats.tickFeedback(); off(); expect(marks(), name).toEqual(was) }
    chats['ghAsked'].clear()
  }

  it('CI 빨강은 실패 기록을 대화에 다시 보내고(같은 실패는 한 번), 초록이면 설정대로 합치고(main과 부딪히면 풀라고 한 번), 앱에 들어오면 반영됨', async () => {
    const id = chats.handOff(REWORK).id
    await idle(id)
    await chats.appSubmit(id, { title: '목차', body: '' })
    await chats.tickFeedback()
    expect(merged).toEqual([])
    const mine = mineOf(id)
    ci = { done: true, ok: false, log: 'test failed: a.test.ts', link: 'r1' }
    await letBe(id)
    await chats.tickFeedback()
    await idle(id)
    expect(prompts.at(-1)).toContain('test failed: a.test.ts')
    expect(mineOf(id)).toEqual(mine) // 앱이 보낸 글은 작업 현황의 「내 말」이 아니다 (명세 132 C7)
    const n = prompts.length
    await chats.tickFeedback()
    await idle(id)
    expect(prompts.length).toBe(n)
    ci = { done: true, ok: true, link: 'r2' }
    settings = { ...settings, merge: 'never' }
    await chats.tickFeedback()
    expect(merged).toEqual([])
    settings = { ...settings, merge: 'approved' }
    await chats.tickFeedback()
    expect(merged).toEqual([])
    // 승인을 기다리는 PR도 main과 부딪히게 되면 알린다 (명세 135 C7). 합칠 때가 되어도 같은 올림에 두 번 보내지 않는다
    conflicted = true
    chats['ghAsked'].clear()
    await chats.tickFeedback()
    await idle(id)
    expect(prompts.length).toBe(n + 1)
    settings = { ...settings, merge: 'green' }
    // main과 부딪히면 합치지 않고, 풀라고 한 번만 보낸다
    await chats.tickFeedback()
    await idle(id)
    expect(merged).toEqual([])
    expect(prompts.at(-1)).toContain('`app_sync`로 main을 병합')
    expect(prompts.length).toBe(n + 1)
    expect(mineOf(id)).toEqual(mine)
    const m = prompts.length
    await chats.tickFeedback()
    await idle(id)
    expect(prompts.length).toBe(m)
    conflicted = false
    await chats.tickFeedback()
    expect(merged).toHaveLength(1)
    const row = chats.list().find((c) => c.id === id)!
    expect(row.merged).toBe('abc1234def')
    expect(row.shipped).toBeFalsy()
    await chats.tickFeedback()
    expect(merged).toHaveLength(1)
    inApp = true
    await chats.tickFeedback()
    expect(chats.list().find((c) => c.id === id)!.shipped).toBe(true)
    // 사용자가 그 답을 승인하지 않았으면 보관하지 않는다
    expect(chats.list().find((c) => c.id === id)!.archived).toBeFalsy()
  })

  it('피드백을 맡지 않은 앱 고치기 대화도 PR이 main과 부딪히게 되면 한 번 알림을 받고, 다시 올린 뒤 또 부딪히면 다시 받는다 (명세 135 C7)', async () => {
    const before = prompts.length
    const told = () => prompts.slice(before).filter((p) => p.includes('main과 부딪힙니다'))
    const { id } = chats.create({ rid: '_app', text: '목차를 고쳐 줘', scope: { kind: 'app' } })
    const tick = async () => { chats['ghAsked'].clear(); await chats.tickFeedback(); await idle(id) }
    await idle(id)
    conflicted = true
    await tick()
    expect(told()).toEqual([]) // 올린 PR이 없다
    conflicted = false
    await chats.appSubmit(id, { title: '목차', body: '' })
    await tick()
    expect(told()).toEqual([])
    const mine = mineOf(id)
    conflicted = true
    await tick(); await tick()
    expect(told()).toHaveLength(1)
    expect(told()[0]).toMatch(/PR #\d+.*app_sync/s)
    expect(mineOf(id)).toEqual(mine)
    await new Promise((r) => setTimeout(r, 5))
    await chats.appSubmit(id, { title: '목차', body: '' })
    await tick()
    expect(told()).toHaveLength(2)
    // PR마다 세 번까지
    for (const n of [3, 3]) {
      await new Promise((r) => setTimeout(r, 5))
      await chats.appSubmit(id, { title: '목차', body: '' })
      await tick()
      expect(told()).toHaveLength(n)
    }
    conflicted = false
    chats.remove(id)
  })

  it('같은 명세 단위의 PR이 둘 열려 있으면 먼저 연 쪽에는 풀라고 하지 않고 남길 PR을 물으라고 한다 (12/31 피드백)', async () => {
    const SPEC = '.agents/specs/139-x.md'
    const { id } = chats.create({ rid: '_app', text: '카드를 고쳐 줘', scope: { kind: 'app' } })
    await idle(id)
    await chats.appSubmit(id, { title: '카드', body: '' })
    const pr = chats.get(id).pr!.number
    const open = (number: number, unit?: string, spec = SPEC) => ({ number, title: '', url: '', branch: `b${number}`, draft: false, created: '', updated: '', files: [], link: { spec, ...(unit && { unit }) } })
    let prs: ReturnType<typeof open>[] | undefined
    const list = vi.spyOn(chats as unknown as { openPrList: () => Promise<typeof prs> }, 'openPrList').mockImplementation(async () => prs)
    /** 한 번 돌보고 그 사이 온 알림 */
    const tick = async () => {
      const from = prompts.length
      chats['ghAsked'].clear(); await chats.tickFeedback(); await idle(id)
      return prompts.slice(from).filter((p) => p.includes('main과 부딪힙니다'))
    }
    const again = async () => { await new Promise((r) => setTimeout(r, 5)); await chats.appSubmit(id, { title: '카드', body: '' }) }
    conflicted = true
    // 나중에 연 PR이 있다: 번호를 알리고 묻게 한다. 같은 올림에는 되풀이하지 않는다
    prs = [open(pr, 'PR 1'), open(pr + 5, 'PR 1')]
    const [ask, ...rest] = await tick()
    expect(rest).toEqual([])
    expect(ask).toContain(`#${pr + 5}`)
    expect(ask).toContain('아직 충돌을 풀지 마세요')
    expect(ask).toContain('사용자에게 물어')
    expect(await tick()).toEqual([])
    // 물은 뒤 다시 올린 것이 또 부딪히면 남기기로 정한 때의 길도 알린다. 목록을 읽지 못하면 되풀이하지 않는다
    await again()
    const [more, ...none] = await tick()
    expect(none).toEqual([])
    expect(more).toContain(`#${pr + 5}`)
    expect(more).toContain('남기기로 했으면 `app_sync`')
    expect(await tick()).toEqual([])
    prs = undefined
    expect(await tick()).toEqual([])
    // 상대가 닫혔는데 아직 부딪힌다: 풀라고 한 번 알린다
    prs = [open(pr, 'PR 1')]
    const [solve] = await tick()
    expect(solve).toContain('`app_sync`로 main을 병합')
    expect(solve).not.toContain('같은 명세')
    expect(await tick()).toEqual([])
    // 나중에 연 쪽: 풀라고 하고 상대 번호를 더한다
    await again()
    prs = [open(pr, 'PR 1'), open(pr - 5, 'PR 1')]
    const [later] = await tick()
    expect(later).toContain('`app_sync`로 main을 병합')
    expect(later).toContain(`#${pr - 5}`)
    chats.remove(id)
    // 단위 · 명세가 다르거나, 단위가 없거나, 목록을 읽지 못하면 전과 같다
    for (const [mine, other] of [[open(pr, 'PR 1'), open(pr + 5, 'PR 2')], [open(pr, 'PR 1'), open(pr + 5, 'PR 1', '.agents/specs/140-y.md')], [open(pr), open(pr + 5)], []]) {
      const c = chats.create({ rid: '_app', text: '표를 고쳐 줘', scope: { kind: 'app' } })
      await idle(c.id)
      await chats.appSubmit(c.id, { title: '표', body: '' })
      prs = mine && other ? [mine, other] : undefined
      const from = prompts.length
      chats['ghAsked'].clear(); await chats.tickFeedback(); await idle(c.id)
      const got = prompts.slice(from).filter((p) => p.includes('main과 부딪힙니다'))
      expect(got).toHaveLength(1)
      expect(got[0]).toContain('`app_sync`로 main을 병합')
      expect(got[0]).not.toContain('같은 명세')
      chats.remove(c.id)
    }
    list.mockRestore()
    conflicted = false
  })

  it('GitHub에 묻는 사이 사용자가 보관하거나 멈추면 부딪혔다는 알림으로 깨우지 않는다 (명세 135 C7)', async () => {
    const told = () => prompts.filter((p) => p.includes('main과 부딪힙니다')).length
    const before = told()
    const { id } = chats.create({ rid: '_app', text: '색인을 고쳐 줘', scope: { kind: 'app' } })
    await idle(id)
    await chats.appSubmit(id, { title: '색인', body: '' })
    conflicted = true
    onConflicted = () => chats.archive(id, true)
    chats['ghAsked'].clear()
    await chats.tickFeedback()
    onConflicted = undefined
    expect(told()).toBe(before)
    expect(chats.list().find((c) => c.id === id)!.archived).toBeTruthy()
    chats.archive(id, false)
    const held = vi.spyOn(chats as unknown as { stoppedByUser: (id: string) => boolean }, 'stoppedByUser').mockReturnValue(true)
    chats['ghAsked'].clear()
    await chats.tickFeedback()
    held.mockRestore()
    expect(told()).toBe(before)
    conflicted = false
    chats.remove(id)
  })

  it('「모두 멈추기」로 끝난 실행의 대화와 클라우드로 올리려고 정리하는 대화는 부딪혀도 깨우지 않고, 풀리면 한 번 알린다', async () => {
    const before = prompts.length, told = () => prompts.slice(before).filter((p) => p.includes('main과 부딪힙니다')).length
    const { id } = chats.create({ rid: '_app', text: '색인을 고쳐 줘', scope: { kind: 'app' } })
    await idle(id)
    await chats.appSubmit(id, { title: '색인', body: '' })
    const c = chats['chats'].get(id)!, tick = async () => { chats['ghAsked'].clear(); await chats.tickFeedback(); await idle(id) }
    conflicted = true
    c.entrust = { spec: 's', unit: 'PR 1', run: 'r', over: true }
    await tick()
    expect([told(), c.clashTold]).toEqual([0, undefined])
    delete c.entrust
    c.cloud = { kind: 'claude', state: 'tidy', since: '2027-01-01T00:00:00Z' }
    await tick()
    expect([told(), c.clashTold]).toEqual([0, undefined])
    delete c.cloud
    await tick(); await tick()
    expect(told()).toBe(1)
    conflicted = false
    chats.remove(id)
  })

  it('완료 조건의 app(✓)은 명세만 보낼 때, 이 대화의 PR이 합쳐져 지금 도는 앱에 들어 있을 때만 받는다 (12/2 검토)', async () => {
    const c = chats.list().find((x) => x.feedback === REWORK && x.merged)!
    const pr = chats.get(c.id).pr!.number
    await chats.feedbackAnswer(c.id, { state: '반영', note: `수정 완료 (#${pr})`, done_when: [{ text: '목차가 보인다.', pr: true }] })
    // state와 함께 온 app은 판정 · 시안 같은 부작용을 쓰기 전에 거절한다
    const before = listAllFeedback(fb).find((e) => e.key === REWORK)!.review
    await expect(chats.feedbackAnswer(c.id, { verdict: '반려', verdictNote: '다시', state: '반영', note: '수정 완료', done_when: [{ text: '목차가 보인다.', app: true }] })).rejects.toThrow(/app/)
    expect(listAllFeedback(fb).find((e) => e.key === REWORK)!.review).toEqual(before)
    // 앱 밖 길도 맡기(handoff.yaml) 전에 거절한다
    await expect(chats.agentFeedbackAnswer({ key: REWORK, me: 'outside', state: '반영', note: '수정 완료', done_when: [{ text: '목차가 보인다.', app: true }] })).rejects.toThrow(/app/)
    expect(readClaims(fb)[REWORK]?.machine).not.toBe('outside')
    inApp = false
    await expect(chats.feedbackAnswer(c.id, { done_when: [{ text: '목차가 보인다.', pr: true, app: true }] })).rejects.toThrow(new RegExp(`#${pr}`))
    inApp = undefined
    await expect(chats.feedbackAnswer(c.id, { done_when: [{ text: '목차가 보인다.', pr: true, app: true }] })).rejects.toThrow(/app/)
    inApp = true
    await chats.feedbackAnswer(c.id, { done_when: [{ text: '목차가 보인다.', pr: true, app: true }] })
    expect(listAllFeedback(fb).find((e) => e.key === REWORK)!.status!.done_when).toEqual([{ text: '목차가 보인다.', pr: true, app: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/) }])
  })

  it('다른 대화의 PR이 이미 고쳤으면 그 번호를 결과로 적고, 그 PR이 지금 도는 앱에 있을 때만 app(✓)을 받는다 (12/26 피드백 「완료 조건」)', async () => {
    const c = chats.list().find((x) => x.feedback === REWORK && x.merged)!
    const tick = () => chats.feedbackAnswer(c.id, { done_when: [{ text: '목차가 보인다.', pr: true, app: true }] })
    // 제 PR이 아직 합쳐지지 않았으면 거절하고 아무것도 적지 않는다: 그 답의 승인이 기록에 없는 PR을 합치지 않게
    const stored = (chats as unknown as { chats: Map<string, { merged?: string }> }).chats.get(c.id)!
    const sha = stored.merged, before = statusOf(fb)[REWORK]
    delete stored.merged
    await expect(chats.feedbackAnswer(c.id, { state: '반영', note: '수정 완료 (#1704)', pr: 1704 })).rejects.toThrow(/#234/)
    expect(statusOf(fb)[REWORK]).toEqual(before)
    stored.merged = sha
    // 제 PR이 합쳐졌으면 보낸 번호가 앞선다
    const say = () => chats.feedbackAnswer(c.id, { state: '반영', note: '수정 완료 (#1704)', pr: 1704, done_when: [{ text: '목차가 보인다.', pr: true }] })
    prInApp = false
    // 합쳐지지 않은 PR · 없는 번호 · 읽지 못한 것은 적지 않는다: 적으면 ✓를 끝내 달 수 없다
    for (const v of ['none', { state: 'OPEN', base: 'main' }, { state: 'CLOSED', base: 'main' }, undefined] as const) {
      onGithub = v
      await expect(say()).rejects.toThrow(/#1704/)
      expect(statusOf(fb)[REWORK]).toEqual(before)
    }
    onGithub = { state: 'MERGED', base: 'main', sha: 'abc1234' }
    // main에서 이미 되돌렸거나(도는 앱은 아직 모른다) main을 읽지 못해도 적지 않는다
    for (const v of [false, undefined]) {
      prOnMain = v
      await expect(say()).rejects.toThrow(/#1704/)
      expect(statusOf(fb)[REWORK]).toEqual(before)
    }
    // 합쳐졌지만 도는 앱에 없으면 적고, 앱에 들어온 뒤 확인하라고 알린다 (later)
    prOnMain = true
    expect(await say()).toMatchObject({ state: '반영', later: 1704 })
    expect(statusOf(fb)[REWORK]).toMatchObject({ state: '반영', commit: '#1704' })
    // 도는 앱에 있으면 GitHub을 읽지 못해도 적고, 기다릴 것이 없다
    onGithub = undefined
    prInApp = true
    expect(await say()).not.toHaveProperty('later')
    // 이 대화의 PR이 앱에 있는 것(inApp)으로는 받지 않는다
    expect(inApp).toBe(true)
    prInApp = false
    await expect(tick()).rejects.toThrow(/#1704/)
    prInApp = undefined
    await expect(tick()).rejects.toThrow(/app/)
    prInApp = true
    await tick()
    expect(statusOf(fb)[REWORK]!.done_when).toEqual([{ text: '목차가 보인다.', pr: true, app: expect.any(String) }])
    // 고친 PR이 적히지 않은 처리는 받지 않고, 무엇을 보낼지 말한다
    await chats.feedbackAnswer(c.id, { state: '답변', note: '답변: 있음', done_when: [{ text: '목차가 보인다.' }] })
    await expect(tick()).rejects.toThrow(/pr/)
    // pr은 반영과 함께만
    expect(FeedbackAnswerBody.safeParse({ pr: 1704, done_when: [{ text: 'a' }] }).success).toBe(false)
    expect(FeedbackAnswerBody.safeParse({ state: '답변', note: 'x', pr: 1704 }).success).toBe(false)
    expect(FeedbackAnswerBody.safeParse({ state: '반영', note: 'x', pr: 1704, after: 'sidebar' }).success).toBe(false)
    expect(FeedbackAnswerBody.safeParse({ state: '반영', note: 'x', pr: 1704 }).success).toBe(true)
  })

  it('앱 고치기 대화는 사용자가 PR을 합치고 앱에 들어오면 저절로 보관하고, 꺼내면 다시 넣지 않는다', async () => {
    const id = chats.create({ rid: '_app', text: '메뉴가 잘린다' }).id
    await idle(id)
    await chats.appSubmit(id, { title: '메뉴', body: '' })
    inApp = false
    await chats.tickFeedback()
    expect(chats.get(id).archived).toBeFalsy()
    userMerged = 'fff0001'
    await chats.tickFeedback()
    expect(chats.get(id)).toMatchObject({ merged: 'fff0001', archived: false })
    expect(merged).toHaveLength(1)
    inApp = true
    await chats.tickFeedback()
    expect(chats.get(id)).toMatchObject({ shipped: true, archived: true })
    expect(chats.get(id).items.at(-1)).toMatchObject({ kind: 'text', text: expect.stringContaining('보관') })
    chats.archive(id, false)
    await chats.tickFeedback()
    expect(chats.get(id).archived).toBe(false)
    userMerged = undefined
  })

  // 전에는 합친 대화가 이어서 새 PR을 올려도 「합침」이 남았다: 열린 PR이 있는 대화를 끝난 것으로 보아
  // app_merge가 "이미 합쳤습니다"로 거절하고, 그 PR이 고친 파일을 다른 대화가 고칠 수 있었다
  it('합친 대화가 이어서 새 PR을 올리면 합친 것이 아니다: 새 PR이 합쳐지고 앱에 들어온 뒤에 다시 보관한다', async () => {
    const id = chats.list().find((c) => !c.feedback && c.merged === 'fff0001')!.id
    expect(chats.get(id)).toMatchObject({ merged: 'fff0001', shipped: true, archived: false })
    await chats.appSubmit(id, { title: '메뉴 2', body: '' })
    expect(chats.get(id).merged).toBeUndefined()
    expect(chats.get(id).shipped).toBeFalsy()
    await chats.tickFeedback()
    expect(chats.get(id)).toMatchObject({ archived: false })
    expect(chats.get(id).merged).toBeUndefined()
    userMerged = 'fff0009'
    await chats.tickFeedback()
    expect(chats.get(id)).toMatchObject({ merged: 'fff0009', shipped: true, archived: true })
    userMerged = undefined
  })

  it('예전에 적힌 cloud.yaml의 시간대를 읽는다', () => {
    fs.writeFileSync(path.join(fb, 'cloud.yaml'), 'enabled: true\ntimezone: Asia/Seoul\n')
    expect(feedbackCloudTimezone(fb)).toBe('Asia/Seoul')
    fs.rmSync(path.join(fb, 'cloud.yaml'))
    expect(feedbackCloudTimezone(fb)).toBeUndefined()
  })

  it('바로 맡기기는 쉬는 동안 에이전트 차례 하나를 맡고, 맡은 뒤 바뀐 것이 없으면 다시 맡지 않는다', async () => {
    settings = { ...settings, feedback: 'instant' }
    const before = chats.list().length
    await chats.tickFeedback()
    // 예제의 에이전트 차례 가운데 아직 맡지 않은 것: 13:05 새 항목과 15:00(진행 · 고친 보고서, 12/2 PR1b)
    expect(chats.list().length).toBe(before + 2)
    const made = chats.list().find((c) => c.feedback && c.feedback !== REWORK)!
    expect(made).toBeTruthy()
    await idle(made.id)
    const keys = new Set(chats.list().map((c) => c.feedback))
    await chats.tickFeedback()
    for (const c of chats.list()) expect(keys.has(c.feedback)).toBe(true)
    settings = { ...settings, feedback: 'manual' }
  })

  it('바로 맡기기에서 코멘트를 저장하면(pickFeedback) 그 항목의 앞 대화를 이어 맡기고, 합쳐진 PR은 새로 시작한다', async () => {
    settings = { ...settings, feedback: 'instant' }
    const made = chats.list().find((c) => c.feedback && c.feedback !== REWORK)!
    const stored = (chats as unknown as { chats: Map<string, { merged?: string; pr?: unknown }> }).chats.get(made.id)!
    stored.merged = 'abc'; stored.pr = { number: 91, url: 'u' }
    const before = chats.list().length, mine = mineOf(made.id)
    addFeedbackComment(fb, made.feedback!, '하나 더') // 맡은 분과 같은 분의 코멘트
    await chats.pickFeedback()
    expect(chats.list().length).toBe(before)
    await idle(made.id)
    expect(prompts.at(-1)).toContain('하나 더')
    expect(mineOf(made.id)).toEqual(mine) // 피드백 다시 처리 글도 「내 말」이 아니다 (명세 132 C7)
    // 자동 처리에는 종류 고르기가 없다 (12/23): 답만 하라고 하지 않고 말뜻을 읽게 한다
    // 수는 고정하지 않는다: 두 대화가 거의 함께 만들어져 어느 항목이 잡히는지 다르고, 15:00 항목에는 답 없는 코멘트가 이미 하나 있다
    expect(prompts.at(-1)).toMatch(/종류를 고르지 않은 말 [12]개/)
    expect(prompts.at(-1)).not.toContain('답만 한다')
    // main에서 새로 시작하는 일은 앱이 한다: 격리 안의 git checkout은 보호 파일의 옛 글을 남긴다 (12/28 피드백 「app_sync」)
    expect(prompts.at(-1)).toMatch(/app_sync[\s\S]*main에서 시작/)
    expect(prompts.at(-1)).not.toContain('git checkout')
    expect(stored.merged).toBeUndefined()
    // 12/25 피드백 「처리 기록」: 합친 PR은 지우지 않고 남겨, 새 PR 없이 적는 처리 기록이 그 PR을 쓴다
    expect(stored).toMatchObject({ lastMerged: { pr: { number: 91 }, sha: 'abc' } })
    expect(stored.pr).toBeUndefined()
    // after는 PR이 없다고 거절하지 않고 그 PR의 CI 그림을 찾는다 (예제에는 그림이 없어 그림을 받지 못했다고 거절)
    await expect(chats.feedbackAnswer(made.id, { state: '반영', note: '수정 완료 (#91)', after: 'sidebar' })).rejects.toThrow(/sidebar/)
    // 반영의 commit과 app(✓)도 그 PR로 (합친 커밋이 도는 앱에 있을 때)
    await chats.feedbackAnswer(made.id, { state: '반영', note: '수정 완료 (#91)', done_when: [{ text: '보인다.', pr: true }] })
    expect(statusOf(fb)[made.feedback!]).toMatchObject({ state: '반영', commit: '#91' })
    const was = inApp
    inApp = true
    await chats.feedbackAnswer(made.id, { done_when: [{ text: '보인다.', pr: true, app: true }] })
    expect(statusOf(fb)[made.feedback!]!.done_when).toEqual([{ text: '보인다.', pr: true, app: expect.any(String) }])
    inApp = was
    settings = { ...settings, feedback: 'manual' }
  })

  it('서버가 이 맥에 맡긴 피드백의 말은 이 맥의 맡기기 설정과 상관없이 종류 없는 말로 알린다 (12/23 독립 검토)', async () => {
    const key = chats.list().find((c) => c.feedback && c.feedback !== REWORK)!.feedback!
    const id = chats.list().find((c) => c.feedback === key)!.id
    addFeedbackComment(fb, key, '이건 넓게 해 줘')
    for (const mode of ['off', 'manual'] as const) {
      settings = { ...settings, feedback: mode }
      // 앞서 맡은 대화에 이어 맡길 때
      chats.handOff(key, undefined, true)
      await idle(id)
      expect(prompts.at(-1)).toContain('종류를 고르지 않은 말')
      expect(prompts.at(-1)).not.toContain('답만 한다')
      // 처음 맡아 새 대화를 열 때
      const fresh = new FeedbackChats({
        dir: path.join(tmp, `chats-assigned-${mode}`), runner, limit: 1,
        project: () => ({ repo: tmp, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {},
        app: sampleAppWork(path.join(tmp, `wt-assigned-${mode}`)), feedback: { dir: fb }, settings: () => ({ ...DEFAULT_AGENT_SETTINGS, feedback: mode }),
      })
      const said = JSON.stringify(fresh.get(fresh.handOff(key, undefined, true).id))
      expect(said).toContain('종류를 고르지 않은 말')
      expect(said).not.toContain('답만 한다')
    }
    // 이 맥에서 손으로 맡기면 이 맥의 설정을 따른다: 종류를 골라 보낸 코멘트다
    chats.handOff(key)
    await idle(id)
    expect(prompts.at(-1)).toContain('답만 한다')
  })

  it('피드백 그림 창에서 붙인 그림은 에이전트가 읽을 수 있는 경로로 간다 (12/23)', async () => {
    const id = chats.list().find((c) => c.feedback && c.feedback !== REWORK)!.id
    chats.send(id, { text: '제목이 작다', attach: [{ kind: 'file', ref: 'pictures/2026-10-04-1440-mockup-card-keep.png', label: 'card-keep' }] })
    await idle(id)
    expect(prompts.at(-1)).toContain(path.join(fb, 'pictures/2026-10-04-1440-mockup-card-keep.png'))
    chats.send(id, { text: '이 파일도', attach: [{ kind: 'file', ref: 'apps/web/src/pictures/a.png', label: 'a' }] })
    await idle(id)
    expect(prompts.at(-1)).toContain('file (Read): apps/web/src/pictures/a.png')
  })

  // 피드백 폴더는 앱 설정 폴더 안이라, 격리된 대화에서는 Claude Code의 읽기 거절 규칙이 그 경로를 막았다
  it('피드백 그림은 첫 지시의 것도 붙인 것도 그 대화가 읽는 사본의 경로로 간다 (12/28 피드백 「붙인 그림」)', async () => {
    const box = path.join(tmp, 'pics'), dir = path.join(box, 'feedback'), at = (c: string) => path.join(box, 'temp', c)
    fs.cpSync(FIX, dir, { recursive: true })
    const { picture } = appendFeedback(dir, { kind: '수정', target: '홈 › 할 일', text: '글자가 작아요', image: `data:image/png;base64,${Buffer.from('LEFT').toString('base64')}` })
    const key = listAllFeedback(dir).find((e) => e.picture === picture)!.key
    fs.writeFileSync(path.join(dir, 'pictures/marked.png'), 'MARKED')
    fs.writeFileSync(path.join(box, 'secret.png'), 'SECRET')
    fs.symlinkSync(path.join(box, 'secret.png'), path.join(dir, 'pictures/link.png'))
    const uploads = new ChatUploads(path.join(box, 'up'), { make: (c) => { fs.mkdirSync(at(c), { recursive: true }); return at(c) }, at })
    const own = new FeedbackChats({
      dir: path.join(box, 'chats'), runner, limit: 2, uploads,
      project: () => ({ repo: tmp, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {},
      app: sampleAppWork(path.join(box, 'wt')), feedback: { dir }, settings: () => ({ ...DEFAULT_AGENT_SETTINGS, feedback: 'manual' }),
    })
    const id = own.handOff(key).id, rested = () => vi.waitFor(() => expect(own.get(id).state).toBe('idle'))
    await rested()
    const copyOf = (prompt: string) => prompt.match(new RegExp(`${at(id)}/[0-9a-f]{16}/[^\\s)]+`))?.[0] ?? ''
    expect(fs.readFileSync(copyOf(prompts.at(-1)!), 'utf8')).toBe('LEFT')
    expect(prompts.at(-1)).not.toContain(path.join(dir, 'pictures'))
    const send = async (ref: string) => { own.send(id, { text: '여기를 봐', attach: [{ kind: 'file', ref, label: '시안' }] }); await rested(); return prompts.at(-1)! }
    const first = await send('pictures/marked.png')
    expect(fs.readFileSync(copyOf(first), 'utf8')).toBe('MARKED')
    expect(first).not.toContain(path.join(dir, 'pictures'))
    // 다시 보내도 사본은 한 벌
    expect(copyOf(await send('pictures/marked.png'))).toBe(copyOf(first))
    expect(fs.readdirSync(at(id))).toHaveLength(2)
    // 폴더 밖을 가리키는 링크는 복사하지 않는다
    expect(copyOf(await send('pictures/link.png'))).toBe('')
    expect(fs.readdirSync(at(id))).toHaveLength(2)
    own.stopAll()
  })

  // 전에는 대화가 피드백을 맡았는지 보지 않아, 맨 위에 pictures/ 폴더가 있는 프로젝트의 그림을 붙이면 피드백 폴더의 경로로 바뀌었다 (12/23 검토 FB-3)
  it('피드백을 맡지 않은 대화에서 붙인 pictures/ 파일의 경로는 바꾸지 않는다 (명세 131)', async () => {
    const attach = [{ kind: 'file' as const, ref: 'pictures/fig1.png', label: 'fig1' }]
    for (const rid of ['p1', '_app']) {
      const id = chats.create({ rid, text: '시작' }).id
      await idle(id)
      chats.send(id, { text: '이 그림을 봐 줘', attach })
      await idle(id)
      expect(prompts.at(-1)).toContain('file (Read): pictures/fig1.png')
      expect(prompts.at(-1)).not.toContain(path.join(fb, 'pictures'))
    }
  })

  // 전에는 피드백 대화의 PR은 앱이 합친 것만 알았다: 설정이 「합치지 않음」 · 「승인 뒤」여서 사용자가 손으로 합치면
  // 그 대화는 끝내 합쳐지지 않은 것으로 남아, 고친 파일을 다른 앱 고치기 대화가 못 고치고 반영됨 · 보관 · 작업 폴더 치우기도 오지 않았다
  it('피드백 대화의 PR을 사용자가 손으로 합쳐도 알아챈다: 합친 것으로 적고, 앱에 들어오면 반영됨', async () => {
    settings = { ...settings, merge: 'never' }
    const id = chats.list().find((c) => c.feedback && c.feedback !== REWORK)!.id
    await idle(id)
    await chats.appSubmit(id, { title: '본문', body: '' })
    ci = { done: true, ok: true, link: 'r3' }
    inApp = false
    const byApp = merged.length
    await chats.tickFeedback()
    expect(chats.get(id).merged).toBeFalsy()
    userMerged = 'fff0002'
    await chats.tickFeedback()
    expect(chats.get(id).merged).toBe('fff0002')
    expect(merged).toHaveLength(byApp)
    expect(chats.get(id).shipped).toBeFalsy()
    inApp = true
    await chats.tickFeedback()
    expect(chats.get(id).shipped).toBe(true)
    userMerged = undefined

    // 다시 맡아 새 PR을 올린 뒤 보관한 대화: 손으로 합친 것은 알아채되 바뀐 때는 그대로 둔다 (같은 항목의 새 대화보다 앞서지 않게)
    addFeedbackComment(fb, chats.get(id).feedback!, '한 번 더')
    chats.handOff(chats.get(id).feedback!)
    await idle(id)
    await chats.appSubmit(id, { title: '본문 2', body: '' })
    inApp = false
    await chats.tickFeedback()
    expect(chats.get(id).merged).toBeFalsy()
    chats.archive(id, true)
    const at = chats.get(id).updated
    userMerged = 'fff0003'
    await chats.tickFeedback()
    inApp = true
    await chats.tickFeedback()
    expect(chats.get(id)).toMatchObject({ merged: 'fff0003', shipped: true, archived: true, updated: at })
    userMerged = undefined
  })
  // 12/25 피드백 「파일 잠금」: 일하는 중인 대화는 합침을 보지 않아, 합친 뒤에도 그 PR이 고친 파일을 계속 잡았다
  it('일하는 중인 앱 고치기 대화도 사용자가 합친 PR을 알아채 merged를 적고, 반영됨 · 보관은 차례가 끝난 뒤에 한다', async () => {
    const id = chats.create({ rid: '_app', text: '단추가 잘린다' }).id
    await idle(id)
    await chats.appSubmit(id, { title: '단추', body: '' })
    const stored = (chats as unknown as { chats: Map<string, { state: string }> }).chats.get(id)!
    stored.state = 'running'
    inApp = true
    userMerged = 'fff0010'
    await chats.tickFeedback()
    expect(chats.get(id)).toMatchObject({ merged: 'fff0010', archived: false })
    expect(chats.get(id).shipped).toBeFalsy()
    stored.state = 'idle'
    await chats.tickFeedback()
    expect(chats.get(id)).toMatchObject({ merged: 'fff0010', shipped: true, archived: true })
    userMerged = undefined
  })

  // 12/25 피드백 「app_checks」: main과 부딪혀 시험 CI가 시작하지 않은 PR은 CI 실패로 세지 않고 main을 받아 풀라고 보낸다
  it('app_checks가 main과 부딪힘(conflict)을 알리면 CI 실패 글이 아니라 main을 받아 풀라는 글을 한 번 보낸다', async () => {
    settings = { ...settings, merge: 'green' }
    addFeedbackComment(fb, REWORK, '부딪힘 확인')
    const id = chats.handOff(REWORK).id
    await idle(id)
    await chats.appSubmit(id, { title: '목차 3', body: '' })
    ci = { done: true, ok: false, link: 'r9', conflict: true, log: 'conflicts with main' }
    const before = merged.length
    await letBe(id)
    await chats.tickFeedback()
    await idle(id)
    expect(prompts.at(-1)).toContain('`app_sync`로 main을 병합')
    expect(prompts.at(-1)).not.toContain('CI가 실패')
    expect((chats as unknown as { chats: Map<string, { ciRetries?: number }> }).chats.get(id)!.ciRetries ?? 0).toBe(0)
    const n = prompts.length
    await chats.tickFeedback()
    await idle(id)
    expect(prompts.length).toBe(n)
    expect(merged).toHaveLength(before)
    ci = { done: false, ok: false, link: 'r1' }
    settings = { ...settings, merge: 'never' }
  })
})

describe('자동 처리: 쌓인 대기를 한 번에 맡기기 (11/20 22:37 제안)', () => {
  let tmp: string
  let fb: string
  const hold: (() => void)[] = []
  const runner: AgentRunner = async function* (): AsyncIterable<RunEvent> {
    yield { type: 'session', id: 's' }
    await new Promise<void>((r) => hold.push(r))
    yield { type: 'result', ok: true } as RunEvent
  }
  const make = (limit: number, elsewhere?: () => boolean) => new FeedbackChats({
    dir: path.join(tmp, `chats-${limit}${elsewhere ? '-away' : ''}`), runner, limit,
    project: () => ({ repo: tmp, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {},
    app: sampleAppWork(path.join(tmp, `wt-${limit}`)), feedback: { dir: fb, ...(elsewhere && { elsewhere }) }, settings: () => ({ ...DEFAULT_AGENT_SETTINGS, feedback: 'instant' }),
  })
  const keysIn = (c: FeedbackChats) => c.list().flatMap((x) => x.bundle ?? (x.feedback ? [x.feedback] : []))

  beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-fbsweep-'))
    fb = path.join(tmp, 'feedback')
    fs.cpSync(FIX, fb, { recursive: true })
    // 다른 화면의 수정 둘: 묶음이 셋 이상 되게
    appendFeedback(fb, { kind: '수정', target: '홈 › 할 일', text: '글자가 작아요' })
    appendFeedback(fb, { kind: '수정', target: '설정 › 계정', text: '단추가 겹쳐요' })
  })
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

  it('자리가 남으면 한 차례에 대기 항목을 모두 맡기고, 겹쳐 불러도 같은 항목을 두 번 맡지 않는다', async () => {
    const waiting = listAllFeedback(fb).filter((e) => agentTurns(e).length).map((e) => e.key)
    const chats = make(8)
    await Promise.all([chats.pickFeedback(), chats.pickFeedback()])
    const keys = keysIn(chats)
    expect(chats.list().length).toBeGreaterThanOrEqual(3)
    expect(new Set(keys).size).toBe(keys.length)
    // 남은 대기는 없다: 한 번 더 불러도 새 대화가 생기지 않는다
    const n = chats.list().length
    await chats.pickFeedback()
    expect(chats.list().length).toBe(n)
    expect([...keys].sort()).toEqual([...waiting].sort())
  })

  it('저절로 맡기다 난 오류는 앱 이력에 남기고, 거절은 남기지 않는다', async () => {
    const h = new AppHistory(path.join(tmp, 'history'))
    setAppHistory(h)
    const chats = make(7)
    vi.spyOn(chats, 'handOff').mockImplementationOnce(() => { throw new WorkbenchError(409, '일하는 중') }).mockImplementation(() => { throw new Error('ENOSPC: no space left on device') })
    await chats.pickFeedback()
    const refused = vi.mocked(chats.handOff).mock.calls.length
    expect(refused).toBeGreaterThan(1)
    expect(h.errors()).toMatchObject([{ kind: 'job', title: '피드백 맡기기: ENOSPC: no space left on device', count: refused - 1 }])
  })

  it('한도만큼만 맡긴다', async () => {
    const chats = make(1)
    await chats.pickFeedback()
    expect(chats.list().length).toBe(1)
  })

  it('자리가 차면 피드백 돕기를 켠 맥에 그 맥의 자리만큼 맡긴다 (11/23 안 A)', async () => {
    const hub = new DeviceHub()
    hub.beat({ name: 'laptop', seen: '', accounts: [], helper: { slots: 1, busy: 0, keys: [] } })
    const chats = new FeedbackChats({
      dir: path.join(tmp, 'chats-help'), runner, limit: 1,
      project: () => ({ repo: tmp, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {},
      app: sampleAppWork(path.join(tmp, 'wt-help')), feedback: { dir: fb, helpers: hub }, settings: () => ({ ...DEFAULT_AGENT_SETTINGS, feedback: 'instant' }),
    })
    await chats.pickFeedback()
    expect(chats.list()).toHaveLength(1)
    const sent = hub.beat({ name: 'laptop', seen: '', accounts: [], helper: { slots: 1, busy: 0, keys: [] } }).feedback
    expect(sent.length).toBeGreaterThan(0)
    expect(sent.some((k) => keysIn(chats).includes(k))).toBe(false)
    expect(hub.free()).toBeUndefined()
  })

  it('이 서버의 대화가 맡은 항목은 돕는 맥에 넘기지 않고, 다음 항목을 넘긴다 (12/27)', async () => {
    const sentWith = async (name: string, held?: string, by: 'server' | 'laptop' = 'server') => {
      const hub = new DeviceHub()
      const beat = () => hub.beat({ name: 'laptop', seen: '', accounts: [], helper: { slots: 1, busy: 0, keys: [] } }).feedback
      beat()
      // held = by가 맡고 있는 항목: 다른 이름에는 다른 곳이 맡은 것이다
      const taken = (k: string, _s: number, m = 'server') => k === held && m !== by
      const claims = { taken, claim: async (k: string, s: number, m?: string) => !taken(k, s, m) }
      const chats = new FeedbackChats({
        dir: path.join(tmp, name), runner, limit: 1,
        project: () => ({ repo: tmp, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {},
        app: sampleAppWork(path.join(tmp, `wt-${name}`)), feedback: { dir: fb, helpers: hub, claims }, settings: () => ({ ...DEFAULT_AGENT_SETTINGS, feedback: 'instant' }),
      })
      await chats.pickFeedback()
      return beat()
    }
    const held = (await sentWith('chats-free'))[0]!
    expect(held).toBeTruthy()
    // 그 돕는 맥이 이미 맡아 일하는 항목도 다시 보내지 않는다
    for (const by of ['server', 'laptop'] as const) {
      const sent = await sentWith(`chats-held-${by}`, held, by)
      expect(sent.length).toBeGreaterThan(0)
      expect(sent).not.toContain(held)
    }
  })

  it('돕는 맥이 받은 항목을 시작하지 못하면 다시 맡긴다 (11/26)', async () => {
    const hub = new DeviceHub()
    const beat = () => hub.beat({ name: 'laptop', seen: '', accounts: [], helper: { slots: 1, busy: 0, keys: [] } }).feedback
    beat()
    const chats = new FeedbackChats({
      dir: path.join(tmp, 'chats-retry'), runner, limit: 1,
      project: () => ({ repo: tmp, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {},
      app: sampleAppWork(path.join(tmp, 'wt-retry')), feedback: { dir: fb, helpers: hub }, settings: () => ({ ...DEFAULT_AGENT_SETTINGS, feedback: 'instant' }),
    })
    await chats.pickFeedback()
    const sent = beat()
    expect(sent.length).toBeGreaterThan(0)
    // 그 맥이 시작하지 못했다: 다음 알림들에 그 항목을 맡아 도는 대화가 없다. 서버는 맡긴 것으로만 기억하지 않고 다시 맡긴다
    // (실제로는 그 맥이 맡음을 풀어 올린 뒤에: 맡음이 살아 있으면 claims.taken이 막는다)
    const later: string[] = []
    for (let i = 0; i < 12; i++) { await chats.pickFeedback(); later.push(...beat()) }
    for (const k of sent) expect(later).toContain(k)
  })

  it('서버로 정한 컴퓨터가 따로 있으면 이 컴퓨터는 저절로 맡지 않는다 (11/20)', async () => {
    const chats = make(8, () => true)
    await chats.pickFeedback()
    expect(chats.list()).toHaveLength(0)
  })
})

describe('앱 밖 처리의 완료 조건 app(✓) (12/2 사용자 결정 「바깥에서도 ✓」)', () => {
  let tmp: string
  let fb: string
  let chats: FeedbackChats
  const inApp = new Set<number>()
  let unknown = false
  const runner: AgentRunner = async function* (): AsyncIterable<RunEvent> { yield { type: 'result', ok: true } as RunEvent }
  const lines = () => listAllFeedback(fb).find((e) => e.key === NEW)!.status!.done_when

  beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-fbout-'))
    fb = path.join(tmp, 'feedback')
    fs.cpSync(FIX, fb, { recursive: true })
    chats = new FeedbackChats({
      dir: path.join(tmp, 'chats'), runner, limit: 2,
      project: () => ({ repo: tmp, title: 'x' }), readable: () => [], extraDirs: () => [], notify: () => {},
      feedback: { dir: fb }, settings: () => ({ ...DEFAULT_AGENT_SETTINGS }),
      prInApp: async (n) => (unknown ? undefined : inApp.has(n)),
    })
    writeFeedbackAnswer(fb, NEW, { state: '반영', note: '수정 완료 (#500)', commit: '#500', done_when: [{ text: '본문이 보인다.', pr: true }, { text: '좁은 폭에서도 보인다.' }] }, 'outside')
  })
  afterAll(() => {
    chats.stopAll()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('반영 뒤(사용자 차례)에도 그 PR이 지금 도는 앱에 들어 있으면 맡지 않고 ✓만 단다', async () => {
    expect(agentTurns(listAllFeedback(fb).find((e) => e.key === NEW)!)).toEqual([])
    const marked = [{ text: '본문이 보인다.', pr: true, app: true as const }, { text: '좁은 폭에서도 보인다.' }]
    await expect(chats.agentFeedbackAnswer({ key: NEW, me: 'outside', done_when: marked })).rejects.toThrow(/#500/)
    unknown = true
    await expect(chats.agentFeedbackAnswer({ key: NEW, me: 'outside', done_when: marked })).rejects.toThrow(/app/)
    unknown = false
    inApp.add(500)
    // 글 · pr 표시를 바꾸거나 다른 칸을 함께 보내면 받지 않는다
    await expect(chats.agentFeedbackAnswer({ key: NEW, me: 'outside', done_when: [{ text: '본문이 보인다!', pr: true, app: true }, { text: '좁은 폭에서도 보인다.' }] })).rejects.toThrow(/app/)
    await expect(chats.agentFeedbackAnswer({ key: NEW, me: 'outside', done_when: [{ text: '본문이 보인다.', pr: true, app: true }] })).rejects.toThrow(/app/)
    // 남은 조건을 「내가 확인」으로 바꿔 닫히게 하는 것도 받지 않는다 (12/28)
    await expect(chats.agentFeedbackAnswer({ key: NEW, me: 'outside', done_when: [{ text: '본문이 보인다.', pr: true, app: true }, { text: '좁은 폭에서도 보인다.', user: true }] })).rejects.toThrow(/app/)
    await expect(chats.agentFeedbackAnswer({ key: NEW, me: 'outside', done_when: [{ text: '본문이 보인다.', pr: true, app: true }, { text: '좁은 폭에서도 보인다.', pr: true }] })).rejects.toThrow(/app/)
    await expect(chats.agentFeedbackAnswer({ key: NEW, me: 'outside', target: '본문', done_when: marked })).rejects.toThrow(/app/)
    expect(lines()).toEqual([{ text: '본문이 보인다.', pr: true }, { text: '좁은 폭에서도 보인다.' }])
    await chats.agentFeedbackAnswer({ key: NEW, me: 'outside', done_when: marked })
    const at = lines()![0]!.app!
    expect(at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    expect(readClaims(fb)[NEW]).toBeUndefined()
    expect(listAllFeedback(fb).find((e) => e.key === NEW)!.status!.state).toBe('반영')
    // 새 ✓의 시각은 앱이 적는다: 시각 글을 보내면 받지 않는다
    await expect(chats.agentFeedbackAnswer({ key: NEW, me: 'outside', done_when: [{ text: '본문이 보인다.', pr: true, app: at }, { text: '좁은 폭에서도 보인다.', app: '2026-01-01T00:00' }] })).rejects.toThrow(/true/)
    // 있던 ✓는 그 시각 그대로 보내야 하고, 두 번째 줄에 새 ✓를 더한다
    await expect(chats.agentFeedbackAnswer({ key: NEW, me: 'outside', done_when: [{ text: '본문이 보인다.', pr: true }, { text: '좁은 폭에서도 보인다.', app: true }] })).rejects.toThrow(/app/)
    await chats.agentFeedbackAnswer({ key: NEW, me: 'outside', done_when: [{ text: '본문이 보인다.', pr: true, app: at }, { text: '좁은 폭에서도 보인다.', app: true }] })
    expect(lines()).toEqual([{ text: '본문이 보인다.', pr: true, app: at }, { text: '좁은 폭에서도 보인다.', app: expect.stringMatching(/T\d{2}:\d{2}$/) }])
  })

  it('처리 결과가 PR 번호가 아니면 ✓를 받지 않는다', async () => {
    writeFeedbackAnswer(fb, NEW, { state: '반영', note: '수정 완료', commit: 'abc1234', done_when: [{ text: '본문이 보인다.' }] }, 'outside')
    await expect(chats.agentFeedbackAnswer({ key: NEW, me: 'outside', done_when: [{ text: '본문이 보인다.', app: true }] })).rejects.toThrow(/abc1234/)
  })
})
