// 중앙이 앱 고치기를 열 때 같은 파일을 고치는 다른 일을 알린다 (12/27): 막지 않고, 읽지 못해도 연다
import Fastify from 'fastify'
import { describe, expect, it } from 'vitest'
import { registerAgentCentral } from './agentCentral.js'

const TASK = { role: 'app', title: '고치기', task: 'apps/server/src/a.ts를 고쳐', files: ['lib/b.ts'] }
/** works = 개발 현황의 답 흉내 */
async function open(works: { status: number; body?: unknown }, payload: Record<string, unknown> = TASK) {
  const app = Fastify(), asked: Record<string, string>[] = []
  app.get('/api/app-docs/works', async (req, reply) => { asked.push(req.query as Record<string, string>); return reply.status(works.status).send(works.body ?? {}) })
  registerAgentCentral(app, { openOrHold: async () => ({ held: 1 }) } as never, { opts: {} } as never)
  const r = await app.inject({ method: 'POST', url: '/api/agent-central/open', payload })
  await app.close()
  expect(r.statusCode, r.body).toBe(200)
  return { reply: r.json() as { held: number; near?: string }, asked }
}

describe('새 대화를 열 때의 알림', () => {
  it('겹치는 일이 있으면 다섯 줄까지 청해 함께 돌려주고, 대화는 그대로 연다', async () => {
    const r = await open({ status: 200, body: { count: 1, quiet: false, text: '- PR #7 다른 일: lib/b.ts' } })
    expect(r.reply).toEqual({ held: 1, near: '- PR #7 다른 일: lib/b.ts' })
    expect(r.asked).toEqual([{ max: '5', files: 'lib/b.ts\napps/server/src/a.ts' }])
  })
  it('겹치는 일이 없거나 개발 현황이 없는 앱이면 아무 말도 붙이지 않는다', async () => {
    expect((await open({ status: 200, body: { count: 0, quiet: true, text: '없음' } })).reply).toEqual({ held: 1 })
    expect((await open({ status: 404 })).reply).toEqual({ held: 1 })
  })
  it('읽지 못해도 열고, 보지 못했다고 알린다', async () => {
    expect((await open({ status: 500 })).reply).toMatchObject({ held: 1, near: expect.stringContaining('보지 못했습니다') })
  })
  it('고칠 파일을 모르거나 다른 앱이면 묻지 않는다', async () => {
    expect((await open({ status: 200 }, { role: 'app', title: '고치기', task: '그림이 안 보여' })).asked).toEqual([])
    expect((await open({ status: 200 }, { ...TASK, app: 'other' })).asked).toEqual([])
  })
})
