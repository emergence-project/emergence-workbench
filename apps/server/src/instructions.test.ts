import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import type { AskRunner } from './ask.js'
import { DEFAULT_AGENT_PREFS, DEFAULT_AGENT_SETTINGS, normalizeAgentSettings } from '@rw/core'
import { ClaudeQueue, dailyDue } from './instructions.js'
import { isolationHere } from './agentIsolation.js'
import { makeRepo, tmp, useSampleApp } from './testkit.js'
import { SCREEN } from './testPassword.js'

useSampleApp()
// 대화 종류별 설정 (12/1): 처음 값과 이 컴퓨터의 격리 칸 (보기만)
const SCREENING = { screenEvery: 6, sleepFrom: '00:00', sleepTo: '11:00' }
const REST = { ...SCREENING, chatCap: expect.any(Number), per: DEFAULT_AGENT_PREFS, review: 'off', kinds: DEFAULT_AGENT_SETTINGS.kinds, isolation: isolationHere() }

/** 지시 처리 설정을 고른 앱과 그 연구의 기록 경로 */
async function setup(name: string, mode: 'manual' | 'instant' | 'daily', ask: AskRunner) {
  const a = buildApp({ configDir: path.join(tmp, `config-instr-${name}`), ask })
  const rid = (await a.inject({ method: 'POST', url: '/api/researches', payload: { path: makeRepo(`instr-${name}`) } })).json().id as string
  expect((await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { instructions: mode, questions: mode } })).json().instructions).toBe(mode)
  const R = `/api/researches/${rid}/comments/project`
  const queue = (a as unknown as { instructionQueue: ClaudeQueue }).instructionQueue
  const add = async (text: string, kind = '지시') => (await a.inject({ method: 'POST', url: R, payload: { kind, title: '프로젝트', text } })).json().entry.id as string
  const record = async (id: string) => (await a.inject({ method: 'GET', url: R })).json().comments.find((c: { id: string }) => c.id === id)
  return { a, R, queue, add, record }
}

describe('설정 › 에이전트: 지시 처리', () => {
  it('처음은 직접 부탁이고, 고를 수 없는 값은 무시하며, 설정 파일에 남는다', async () => {
    const dir = path.join(tmp, 'config-instr-settings')
    const a = buildApp({ configDir: dir })
    expect((await a.inject({ method: 'GET', url: '/api/settings/agents' })).json()).toEqual({ instructions: 'manual', questions: 'manual', at: '09:00', feedback: 'manual', merge: 'green', minutes: 30, helper: 0, ...REST })
    expect((await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { instructions: 'daily', at: '21:00' } })).json()).toEqual({ instructions: 'daily', questions: 'manual', at: '21:00', feedback: 'manual', merge: 'green', minutes: 30, helper: 0, ...REST })
    expect((await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { instructions: 'always', at: '21:30' } })).json()).toEqual({ instructions: 'daily', questions: 'manual', at: '21:00', feedback: 'manual', merge: 'green', minutes: 30, helper: 0, ...REST })
    expect((await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { per: { codex: { role: 'review' } }, review: 'edits' } })).json()).toMatchObject({ per: { codex: { trust: 'ask', role: 'review' } }, review: 'edits' })
    // 제안 검수의 반복주기와 수면시간 (12/28): 0(끔)도 값이고, 고를 수 없는 값은 무시한다
    const put = async (payload: object) => (await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload })).json()
    const every = async (n: unknown) => (await put({ screenEvery: n })).screenEvery
    expect([await every(0), await every(5), await every(12), await every('3'), await every(6)]).toEqual([0, 0, 12, 12, 6])
    expect(await put({ sleepFrom: '02:00', sleepTo: '10:30' })).toMatchObject({ sleepFrom: '02:00', sleepTo: '11:00' })
    expect(await put({ sleepFrom: '00:00' })).toMatchObject(SCREENING)
    await a.close()
    // 12/28 전의 하루 검수 횟수는 끔만 이어받는다. 새 주기가 있으면 옛 값은 보지 않는다
    expect([{ screens: 0 }, { screens: 5 }, { screens: 0, screenEvery: 8 }].map((v) => normalizeAgentSettings(v).screenEvery)).toEqual([0, 6, 8])
    const b = buildApp({ configDir: dir })
    expect((await b.inject({ method: 'GET', url: '/api/settings/agents' })).json()).toEqual({ instructions: 'daily', questions: 'manual', at: '21:00', feedback: 'manual', merge: 'green', minutes: 30, ...SCREENING, helper: 0, per: { ...DEFAULT_AGENT_PREFS, codex: { trust: 'ask', role: 'review' } }, review: 'edits', kinds: DEFAULT_AGENT_SETTINGS.kinds, isolation: isolationHere(), chatCap: expect.any(Number) })
    await b.close()
  })

  it('에이전트(x-rw-agent)는 시작 권한 · 에이전트 권한(kinds · per)을 바꾸지 못한다: 403, 사용자 화면은 바꾼다 (12/1 검토)', async () => {
    const a = buildApp({ configDir: path.join(tmp, 'config-agent-perm') })
    const agent = { 'x-rw-agent': 'claude-code' }
    // 「묻지 않게 바꾸기」(free, 명세 138 PR 3)도 시작 권한을 넓히는 칸이다
    for (const payload of [{ kinds: { project: { trust: 'auto' } } }, { per: { codex: { trust: 'auto' } } }, { free: { project: true } }]) {
      const r = await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: agent, payload })
      expect(r.statusCode).toBe(403)
    }
    expect((await a.inject({ method: 'GET', url: '/api/settings/agents' })).json().kinds.project).toEqual({})
    // 권한이 아닌 칸도 카드로 제안만 한다 (명세 139)
    expect((await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: agent, payload: { review: 'edits' } })).statusCode).toBe(403)
    expect((await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { kinds: { project: { trust: 'ask' } } } })).json().kinds.project).toEqual({ trust: 'ask' })
    // 사용자가 누른 「묻지 않게 바꾸기」: 그 환경이 적히고 옛 값(kinds)은 그대로 남는다
    const freed = (await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { free: { project: true } } })).json()
    expect(freed.free).toEqual(['project'])
    expect(freed.kinds.project).toEqual({ trust: 'ask' })
    await a.close()
  })

  it('개발 기간 보고 규칙(12/12)은 처음에 켜져 있고, 사용자 화면만 끄고 켠다: 에이전트(x-rw-agent)는 403', async () => {
    const dir = path.join(tmp, 'config-dev-report')
    const a = buildApp({ configDir: dir })
    expect((await a.inject({ method: 'GET', url: '/api/settings/agents' })).json().devReport).toBeUndefined()
    expect((await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-agent': 'claude-code' }, payload: { devReport: 'off' } })).statusCode).toBe(403)
    // 누가 검토할지도 사용자가 정한다 (명세 168)
    expect((await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-agent': 'claude-code' }, payload: { reviewBy: [] } })).statusCode).toBe(403)
    expect((await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { devReport: 'off' } })).json().devReport).toBe('off')
    await a.close()
    const b = buildApp({ configDir: dir })
    expect((await b.inject({ method: 'GET', url: '/api/settings/agents' })).json().devReport).toBe('off')
    expect((await b.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { devReport: 'on' } })).json().devReport).toBeUndefined()
    await b.close()
  })

  it('질문과 지시는 따로 고르고, 질문 값이 없던 설정은 지시 값을 이어받는다', async () => {
    const ask = vi.fn<AskRunner>().mockResolvedValue('답입니다.')
    const { a, queue, add, record } = await setup('split', 'manual', ask)
    expect((await a.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { questions: 'instant' } })).json()).toMatchObject({ instructions: 'manual', questions: 'instant' })
    const id = await add('그림을 다시 그려 줘')
    const q = await add('이 정의가 맞나?', '질문')
    await queue.idle()
    expect(ask).toHaveBeenCalledTimes(1)
    expect((await record(id)).state).toBe('대기')
    expect((await record(q)).state).not.toBe('대기')
    await a.close()
    expect(normalizeAgentSettings({ instructions: 'daily' })).toMatchObject({ instructions: 'daily', questions: 'daily' })
  })

  it('직접 부탁이면 맥의 Claude를 부르지 않는다', async () => {
    const ask = vi.fn<AskRunner>().mockResolvedValue('했습니다.')
    const { a, queue, add, record } = await setup('manual', 'manual', ask)
    const id = await add('그림을 다시 그려 줘')
    const q = await add('이 정의가 맞나?', '질문')
    await queue.idle()
    expect(ask).not.toHaveBeenCalled()
    expect((await record(id)).state).toBe('대기')
    expect((await record(q)).state).toBe('대기')
    await a.close()
  })

  it('바로면 지시마다 한 번씩, 하나씩 차례로 하고 답함으로 둔다', async () => {
    let running = 0
    let most = 0
    // 첫 답을 지시 둘을 다 남길 때까지 붙잡는다: 차례가 없으면 그 사이 둘째가 함께 돌아 most가 2가 된다
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const ask = vi.fn<AskRunner>(async () => {
      most = Math.max(most, ++running)
      await gate
      running--
      return '고쳤습니다.'
    })
    const { a, queue, add, record } = await setup('instant', 'instant', ask)
    const one = await add('첫 지시')
    const two = await add('둘째 지시')
    const three = await add('질문도 바로 답한다', '질문')
    await add('메모는 두고', '메모')
    release()
    await queue.idle()
    expect(ask).toHaveBeenCalledTimes(3)
    expect(most).toBe(1)
    expect(ask.mock.calls[0]![0].prompt).toContain('지시 (연구자가 해 달라고 남긴 일):\n첫 지시')
    for (const id of [one, two, three]) {
      const r = await record(id)
      expect(r.state).toBe('답함')
      expect(r.answers.at(-1)).toMatchObject({ by: 'claude', body: '고쳤습니다.' })
    }
    await a.close()
  })

  it('바로일 때 사용자가 이어 쓰면 다시 한다', async () => {
    const ask = vi.fn<AskRunner>().mockResolvedValue('했습니다.')
    const { a, R, queue, add, record } = await setup('reply', 'instant', ask)
    const id = await add('표를 정리해 줘')
    await queue.idle()
    expect((await a.inject({ method: 'POST', url: `${R}/${id}/reply`, headers: SCREEN, payload: { text: '열 하나 더' } })).statusCode).toBe(200)
    await queue.idle()
    expect(ask).toHaveBeenCalledTimes(2)
    expect((await record(id)).state).toBe('답함')
    await a.close()
  })

  it('하루 한 번은 고른 시각의 그 시간에 하루 한 번만', () => {
    const at = (h: number, d = 16) => new Date(2026, 9, d, h, 30)
    expect(dailyDue('09:00', at(8), null)).toBeNull()
    expect(dailyDue('09:00', at(9), null)).toBe('2026-10-16')
    expect(dailyDue('09:00', at(9), '2026-10-16')).toBeNull()
    expect(dailyDue('09:00', at(9, 17), '2026-10-16')).toBe('2026-10-17')
  })
})

describe('에이전트가 물은 질문에 사용자가 답하면 에이전트 차례, 반영해 답하면 끝냄', () => {
  it('agentAnswer와 STATUS 절', async () => {
    const { agentAnswer, replyToRecord } = await import('./ask.js')
    const { addComment, readComments, userReplies } = await import('./comments.js')
    const root = path.join(makeRepo('instr-replied'), 'workbench')
    const { entry } = addComment(root, 'project', { kind: '질문', title: '프로젝트', text: '이 정의로 갈까요?', by: 'claude' } as never)
    expect(agentAnswer(root, 'project', entry.id, 'claude', '덧붙임').comments[0]!.state).toBe('대기')
    replyToRecord(root, 'project', entry.id, '네, 그렇게 해 주세요')
    expect(userReplies(root).map((q) => q.body)).toEqual(['네, 그렇게 해 주세요'])
    expect(agentAnswer(root, 'project', entry.id, 'claude', '반영했습니다.').comments[0]!.state).toBe('끝냄')
    expect(userReplies(root)).toHaveLength(0)
    expect(readComments(root, 'project').comments[0]!.answers.at(-1)!.by).toBe('claude')
  })
})
