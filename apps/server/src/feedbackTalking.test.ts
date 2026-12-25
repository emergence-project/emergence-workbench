// 자동 처리에서 맡은 대화에 답하면, 그 대화가 일하는 동안 그 피드백은 「내 차례」가 아니다
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { userTurn } from '@rw/core'
import type { ChatItem } from '@rw/core/contract/agentChats'
import type { FeedbackItem } from '@rw/core/contract/feedback'
import type { AgentRunner } from './agentChats.js'
import { buildApp } from './app.js'
import { sampleAppWork } from './appWorktree.js'
import { talkingNow } from './feedbackTalking.js'
import { tmp, useSampleApp } from './testkit.js'

useSampleApp()
const KEY = '2026-12-25 10:00 · 수정 · 목차'

describe('talkingNow', () => {
  const at = (hm: string) => new Date(`2026-12-25T${hm}:00`).toISOString()
  const said = (hm: string, more: object = {}): ChatItem => ({ kind: 'user', at: at(hm), text: '이대로', ...more })
  const e = { key: KEY, status: { state: '동의' as const, handled_at: '2026-12-25T11:00' } }
  it.each([
    ['처리 뒤에 말했고 일하는 중', 'running', [said('11:05')], true],
    ['줄 서 있음', 'queued', [said('11:05')], true],
    ['차례를 마침', 'idle', [said('11:05')], false],
    ['허락을 기다림', 'waiting', [said('11:05')], false],
    ['처리 앞에 한 말뿐', 'running', [said('10:30')], false],
    ['앱이 저절로 보낸 말뿐', 'running', [said('11:05', { auto: true })], false],
  ])('%s', (_name, state, items, want) => {
    expect(talkingNow(e, [{ feedback: KEY, state, items }])).toBe(want)
    expect(talkingNow(e, [{ feedback: '다른 항목', state, items }])).toBe(false)
  })
  it('처리 기록이 없으면 세지 않는다', () => expect(talkingNow({ key: KEY }, [{ feedback: KEY, state: 'running', items: [said('11:05')] }])).toBe(false))
})

it('대화에 답하면 목록이 에이전트 차례가 되고, 새 처리 없이 마치면 다시 내 차례다', async () => {
  const dir = path.join(tmp, 'feedback-talking')
  fs.mkdirSync(dir, { recursive: true })
  let go = () => {}
  let hold = false
  const runner: AgentRunner = async function* () {
    yield { type: 'session', id: 's1' }
    if (hold) await new Promise<void>((r) => { go = r })
    yield { type: 'text', text: 'ok' }; yield { type: 'result', ok: true }
  }
  const app = buildApp({ configDir: path.join(tmp, 'config-talking'), feedbackDir: dir, agentRunner: runner, agentApp: sampleAppWork(path.join(tmp, 'wt-talking')) })
  const item = async () => (await app.inject({ method: 'GET', url: '/api/feedback/all' })).json().entries[0] as FeedbackItem
  try {
    await app.inject({ method: 'POST', url: '/api/feedback', payload: { kind: '제안', target: '목차', text: '접기' } })
    const { key } = await item()
    const made = await app.inject({ method: 'POST', url: '/api/feedback/hand-off', payload: { keys: [key] } })
    expect(made.statusCode, made.body).toBe(200)
    const id = (made.json() as { chat: { id: string } }).chat.id
    const state = async () => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat.state as string
    await vi.waitFor(async () => expect(await state()).toBe('idle'))
    fs.writeFileSync(path.join(dir, 'status.yaml'), `${JSON.stringify(key)}: { state: 동의, handled_at: '2026-01-01T00:00', ask: '접을까요?' }\n`)
    expect(userTurn(await item())).toBe('answer')
    hold = true
    await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/messages`, payload: { text: '이대로 해 줘' } })
    await vi.waitFor(async () => expect((await item()).talking).toBe(true))
    expect(userTurn(await item())).toBeNull()
    await vi.waitFor(async () => { go(); expect(await state()).toBe('idle') })
    expect((await item()).talking).toBeUndefined()
    expect(userTurn(await item())).toBe('answer')
  } finally { await app.close() }
})
