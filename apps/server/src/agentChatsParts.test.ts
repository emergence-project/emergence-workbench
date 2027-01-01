// 대화 목록을 나눠 받는 실제 경로 (12/31): GET /api/agent-chats?part=live · ?part=archive. 이 컴퓨터만 쓸 때와 서버로 정한 컴퓨터가 따로 있을 때
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ChatList, type ChatRow } from '@rw/core/contract/agentChats'
import type { AgentRunner } from './agentChats.js'
import { buildApp } from './app.js'
import { writeServerConfig } from './deviceServer.js'
import { passedPassword } from './testPassword.js'
import { fixture } from './testkit.js'

let tmp = '', app: FastifyInstance, laptop: FastifyInstance
/** 노트북이 서버에 물은 주소 */
const asked: string[] = []
const runner: AgentRunner = async function* () { yield { type: 'result', ok: true } }

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chatparts-'))
  const dir = path.join(tmp, 'sample-research')
  fs.cpSync(fixture, dir, { recursive: true, filter: (src) => !src.includes('.build') })
  fs.mkdirSync(path.join(dir, '.git'))
  app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentCommits: false })
  await app.ready()
  const backup = path.join(tmp, 'backup'), config = path.join(tmp, 'laptop')
  writeServerConfig(backup, { machine: 'studio', label: 'Studio', url: 'https://studio.example.ts.net' })
  // 노트북의 요청은 위의 앱이 답한다
  const toServer: typeof fetch = async (input, init) => {
    const u = new URL(String(input)); asked.push(u.pathname + u.search)
    const r = await app.inject({ method: (init?.method ?? 'GET') as 'GET', url: u.pathname + u.search })
    return new Response(r.body, { status: r.statusCode, headers: { 'content-type': 'application/json' } })
  }
  laptop = buildApp({ configDir: config, appPassword: passedPassword(config), agentRunner: runner, agentCommits: false, backup: { dir: backup, remote: null }, chatPlace: { fetch: toServer, socket: () => ({ on: () => {}, close: () => {} }) } })
  await laptop.ready()
  for (const on of [app, laptop]) expect((await on.inject({ method: 'POST', url: '/api/researches', payload: { path: dir } })).statusCode).toBe(200)
})
afterAll(async () => { await laptop.close(); await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

const open = async (on: FastifyInstance, text: string, more: object = {}) => {
  const r = await on.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: 'sample-research', text, mode: 'edit', ...more } })
  expect(r.statusCode, r.body).toBe(200)
  return r.json().chat.id as string
}
const archive = async (on: FastifyInstance, id: string, archived: boolean) => {
  // 도는 대화는 끝난 뒤에 보관한다
  for (let i = 0; i < 200 && ['running', 'queued'].includes((await on.inject(`/api/agent-chats/${id}`)).json().chat.state); i++) await new Promise((ok) => setTimeout(ok, 20))
  const r = await on.inject({ method: 'POST', url: `/api/agent-chats/${id}/archive`, payload: { archived } })
  expect(r.statusCode, r.body).toBe(200)
}
const list = async (on: FastifyInstance, q = '') => { const r = await on.inject(`/api/agent-chats${q}`); expect(r.statusCode, r.body).toBe(200); return ChatList.parse(r.json()) }
const ids = (l: { chats: ChatRow[] }) => l.chats.map((c) => c.id).sort()

describe('GET /api/agent-chats?part=', () => {
  it('이 컴퓨터의 목록을 둘로 나누고, 보관함이 바뀔 때만 지문이 바뀐다', async () => {
    const a = await open(app, '하나'), b = await open(app, '둘')
    await archive(app, b, true)
    const live = await list(app, '?part=live'), old = await list(app, '?part=archive'), all = await list(app)
    expect(ids(live)).toContain(a); expect(ids(live)).not.toContain(b)
    expect(live.chats.every((c) => !c.archived)).toBe(true)
    expect(ids(old)).toEqual([b]); expect(old.archive).toBeUndefined()
    // 둘을 합치면 나누지 않은 목록이다
    expect([...ids(live), ...ids(old)].sort()).toEqual(ids(all)); expect(all.archive).toBeUndefined()
    expect(live.archive).toBeTruthy()
    // 프로젝트 하나를 물어도 지문은 같고, 보관한 대화는 프로젝트와 상관없이 모두 온다
    expect((await list(app, '?part=live&rid=sample-research&also=1')).archive).toBe(live.archive)
    const other = await list(app, '?part=live&rid=other')
    expect([ids(other), other.archive]).toEqual([[], live.archive])
    expect(ids(await list(app, '?part=archive&rid=other'))).toEqual([b])
    await open(app, '셋')
    expect((await list(app, '?part=live')).archive).toBe(live.archive)
    await archive(app, b, false)
    const back = await list(app, '?part=live')
    expect(back.archive).not.toBe(live.archive); expect(ids(back)).toContain(b)
    await archive(app, b, true)
  })

  it('압축을 받겠다고 하면 압축해 보낸다', async () => {
    // 1 KB보다 작은 답은 압축하지 않는다 (zipReply.ts)
    while ((await app.inject('/api/agent-chats?part=live')).body.length < 1024) await open(app, '목록을 늘리는 대화')
    const r = await app.inject({ url: '/api/agent-chats?part=live', headers: { 'accept-encoding': 'gzip' } })
    expect([r.statusCode, r.headers['content-encoding']]).toEqual([200, 'gzip'])
    expect(ChatList.parse(JSON.parse(zlib.gunzipSync(r.rawPayload).toString())).archive).toBeTruthy()
  })

  it('서버로 정한 컴퓨터가 따로 있으면 나눈 물음을 그대로 넘기고, 이 컴퓨터의 대화를 나눠 더한다', async () => {
    const here = await open(laptop, '노트북', { here: true }), hidden = await open(laptop, '노트북 보관', { here: true })
    await archive(laptop, hidden, true)
    asked.length = 0
    const server = await list(app, '?part=live'), live = await list(laptop, '?part=live'), old = await list(laptop, '?part=archive')
    expect(asked).toEqual(['/api/agent-chats?part=live', '/api/agent-chats?part=archive'])
    expect(ids(live)).toEqual([...ids(server), here].sort())
    expect(ids(old)).toEqual([...ids(await list(app, '?part=archive')), hidden].sort())
    expect(live.chats.find((c) => c.id === here)?.local).toBe(true)
    // 이 컴퓨터의 보관함만 바뀌어도 지문이 바뀐다
    expect(live.archive).not.toBe(server.archive)
    await archive(laptop, hidden, false)
    expect((await list(laptop, '?part=live')).archive).not.toBe(live.archive)
    expect((await list(app, '?part=live')).archive).toBe(server.archive)
  })
})
