// 시작하기를 마친 뒤 중앙의 첫 안내 (명세 171 C10)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CENTRAL_RID } from '@rw/core/contract/agentChats'
import type { ChatRow } from '@rw/core/contract/agentChats'
import { LIBRARY_RID } from '@rw/core'
import type { AgentRunner } from './agentChats.js'
import { buildApp } from './app.js'
import { centralStartTask } from './centralStart.js'

const place = { id: 'c1', title: '은과 무역', opens: 'interview' as const }

describe('centralStartTask', () => {
  it('있는 것만 고르게 하고, 답은 앱의 언어로, 인터뷰는 주 대화에 맡긴다', () => {
    const both = centralStartTask('ko', { project: place, library: { ...place, id: 'lib', title: '라이브러리' } })
    for (const x of ['in Korean', '#/agent/c1', '#/agent/lib', 'Do not interview the user', 'hearing what the app can do']) expect(both).toContain(x)
    const one = centralStartTask('en', { project: { ...place, opens: undefined } })
    expect(one).toContain('in English'); expect(one).toContain('already open')
    expect(one).not.toContain('library for'); expect(one).not.toContain('Korean')
    expect(centralStartTask('ko', { project: { ...place, opens: 'check' } })).toContain('basic check')
    expect(centralStartTask('ko', {}).split('\n').map((l) => l.slice(0, 2)).filter((x) => /\d\./.test(x))).toEqual(['1.', '2.'])
  })
})

describe('POST /api/tutorial/central', () => {
  let tmp: string, lib: string, app: ReturnType<typeof buildApp>, rid: string
  const prompts: string[] = []
  const runner: AgentRunner = async function* (o) {
    prompts.push(JSON.stringify(o))
    yield { type: 'session', id: 's1' }
    yield { type: 'text', text: 'ok' }
    yield { type: 'result', ok: true }
  }
  const post = (url: string, payload: object = {}, headers?: Record<string, string>) => app.inject({ method: 'POST', url, payload, ...(headers && { headers }) })
  const rows = async (): Promise<ChatRow[]> => (await app.inject({ url: '/api/agent-chats' })).json().chats
  const idle = (id: string) => vi.waitFor(async () => expect((await app.inject({ url: `/api/agent-chats/${id}` })).json().chat.state).toBe('idle'))

  beforeEach(async () => {
    prompts.length = 0
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-central-start-'))
    lib = path.join(tmp, 'library')
    for (const d of [lib, path.join(tmp, 'config'), path.join(tmp, 'silver')]) fs.mkdirSync(d)
    fs.writeFileSync(path.join(tmp, 'config/config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner })
    rid = (await post('/api/researches', { path: path.join(tmp, 'silver'), createWorkbench: true, title: '은과 무역' })).json().id
    await post('/api/tutorial/folder', { rid })
  })
  afterEach(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('누르기 전에는 중앙이 없고, 누르면 고른 프로젝트의 이름이 든 첫 지시가 한 번만 간다. 주 대화는 열지 않는다', async () => {
    await app.inject({ method: 'PUT', url: '/api/tutorial', payload: { state: 'done' } })
    expect((await rows()).filter((c) => c.rid === CENTRAL_RID)).toEqual([])
    expect(prompts).toEqual([])
    expect((await post('/api/tutorial/central', {}, { 'x-rw-agent': 'claude' })).statusCode).toBe(403)
    const r = await post('/api/tutorial/central')
    expect(r.statusCode, r.body).toBe(200)
    const id = r.json().chat.id as string
    expect(r.json().chat).toMatchObject({ rid: CENTRAL_RID })
    expect(r.json().chat.items[0]).toMatchObject({ kind: 'user', text: expect.stringContaining('「은과 무역」') })
    await idle(id)
    expect(prompts).toHaveLength(1)
    const mains = (await rows()).filter((c) => c.main)
    expect(mains.map((c) => c.rid).sort()).toEqual([LIBRARY_RID, rid].sort())
    for (const m of mains) { expect(m.unopened).toBe(true); expect(prompts[0]).toContain(`#/agent/${m.id}`) }
    expect(prompts[0]).toContain('opening it starts a short interview')
    // 다시 눌러도 보내지 않는다
    expect((await post('/api/tutorial/central')).json().chat.id).toBe(id)
    expect(prompts).toHaveLength(1)
  })

  it('쓰던 중앙이 있으면 그 대화에 이어 보내고, 라이브러리가 비어 있지 않으면 빼고 말한다', async () => {
    fs.mkdirSync(path.join(lib, 'concepts')); fs.writeFileSync(path.join(lib, 'concepts/A.md'), '# A\n')
    const id = (await post('/api/agent-central/messages', { text: '안녕' })).json().chat.id as string
    await idle(id)
    expect((await post('/api/tutorial/central')).json().chat.id).toBe(id)
    await vi.waitFor(() => expect(prompts).toHaveLength(2)); await idle(id)
    expect(prompts[1]).toContain('First steps')
    expect(prompts[1]).not.toContain('arranging the library')
  })
})
