// 서버를 쓰는 맥의 MCP 서버 목록 (명세 138): 버전이 다른 서버와 섞여도, 그 서버가 실제로 붙이는 것을 보이고 다른 환경까지 바꾸지 않는다
import Fastify from 'fastify'
import { describe, expect, it } from 'vitest'
import type { ChatEnv } from '@rw/core'
import { sampleMcpStore } from './agentMcp.js'
import { registerAgentMcp } from './routes/agentMcp.js'

function mac(answer: unknown) {
  const sent: { method: string; body?: unknown }[] = [], changed: ChatEnv[][] = [], app = Fastify()
  app.setErrorHandler((e: Error & { status?: number }, _q, r) => r.status(e.status ?? 500).send({ error: e.message }))
  const fetchStub: typeof fetch = async (_url, init) => {
    sent.push({ method: init?.method ?? 'GET', ...(typeof init?.body === 'string' && { body: JSON.parse(init.body) }) })
    return new Response(JSON.stringify(answer), { status: 200 })
  }
  registerAgentMcp(app, sampleMcpStore(), (e) => changed.push([...e]), { remote: () => ({ machine: 'srv', url: 'http://srv.test', secret: 'k', at: '' }), fetch: fetchStub })
  return { app, sent, changed }
}
const row = (name: string, use: string, more = {}) => ({ name, type: 'stdio', where: 'npx', keys: [], use, ...more })
const turnOff = { method: 'PUT' as const, url: '/api/mcp-servers/a', payload: { env: 'app', on: false } }

describe('서버를 쓰는 맥의 MCP 서버', () => {
  it('앞 버전의 서버: 그 서버가 붙이는 환경을 보이고(중앙 포함), 환경마다 고르기는 까닭을 알리고 보내지 않는다', async () => {
    const m = mac({ servers: [row('a', 'all'), row('b', 'feedback'), row('c', 'off')], canEdit: true })
    expect((await m.app.inject({ url: '/api/mcp-servers' })).json()).toMatchObject({ place: { server: 'srv' }, servers: [{ envs: ['central', 'project', 'app'] }, { envs: ['app'] }, { envs: [] }] })
    const r = await m.app.inject(turnOff)
    expect([r.statusCode, m.sent.filter((x) => x.method === 'PUT')]).toEqual([409, []])
    expect(r.json().error).toMatch(/업데이트|Update/)
  })
  it('같은 버전의 서버: 고른 환경을 그대로 보내고, 이 맥의 대화는 건드리지 않는다. 더 새 서버의 모르는 칸은 버린다', async () => {
    const m = mac({ servers: [row('a', 'project', { envs: ['project'], later: 1 })], canEdit: true })
    const r = await m.app.inject(turnOff)
    expect(r.json().servers).toEqual([row('a', 'project', { envs: ['project'] })])
    expect(m.sent.at(-1)).toEqual({ method: 'PUT', body: { env: 'app', on: false } })
    expect(m.changed).toEqual([])
    expect((await m.app.inject({ ...turnOff, headers: { 'x-rw-agent': '1' } })).statusCode).toBe(403)
  })
})
