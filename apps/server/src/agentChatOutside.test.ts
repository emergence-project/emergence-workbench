// 앱 밖에서 이어 보기 (11/30 「이 대화」 기본정보의 Finder · 터미널 단추): routes/agentChatOutside.ts
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Fastify from 'fastify'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunEvent } from './agentChats.js'
import { buildApp } from './app.js'
import { registerChatOutside, resumeLine, shellQuote } from './routes/agentChatOutside.js'
import { fixture } from './testkit.js'

describe('터미널에 칠 명령', () => {
  it('폴더 · 계정 폴더를 셸 따옴표로 감싸고 세션 id는 글자만 받는다', () => {
    expect(shellQuote(`it's`)).toBe(`'it'\\''s'`)
    expect(resumeLine({ dir: '/a b/c', session: 'abc-123', env: {} })).toBe(`cd '/a b/c' && claude --resume abc-123`)
    expect(resumeLine({ dir: '/x', session: 's1', env: { CLAUDE_CONFIG_DIR: `/cfg/o'k`, 'bad key': 'x' } })).toBe(`cd '/x' && CLAUDE_CONFIG_DIR='/cfg/o'\\''k' claude --resume s1`)
    expect(resumeLine({ dir: '/x', session: 's1', env: { CLAUDE_CONFIG_DIR: '' } })).toBe(`cd '/x' && claude --resume s1`)
    // -로 시작하는 세션, 제어 글자가 든 폴더 · 환경 값은 받지 않는다 (11/30 검토)
    expect(() => resumeLine({ dir: '/x', session: '-p', env: {} })).toThrow()
    expect(() => resumeLine({ dir: '/x\u0003y', session: 's1', env: {} })).toThrow()
    expect(() => resumeLine({ dir: '/x', session: 's1', env: { CLAUDE_CONFIG_DIR: '/a\nb' } })).toThrow()
    expect(() => resumeLine({ dir: '/x', session: 's1; rm -rf /', env: {} })).toThrow()
  })
})

describe('Finder · 터미널 API', () => {
  let tmp: string
  let app: ReturnType<typeof buildApp>
  const rid = 'sample-research'
  const fake: AgentRunner = async function* (): AsyncIterable<RunEvent> {
    yield { type: 'session', id: 'sess-1' }
    yield { type: 'text', text: '끝' }
  }
  const post = (id: string, what: 'reveal' | 'terminal', headers: Record<string, string> = {}) => app.inject({ method: 'POST', url: `/api/agent-chats/${id}/${what}`, payload: {}, headers })

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-outside-'))
    const dir = path.join(tmp, rid)
    fs.cpSync(fixture, dir, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(dir, '.git'))
    app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: fake })
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: dir } })).statusCode).toBe(200)
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('이 컴퓨터의 화면이면 받고(시험은 띄우지 않음), 다른 기기 · 없는 대화는 거절한다', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid, text: '요약해 줘' } })
    expect(res.statusCode, res.body).toBe(200)
    const id: string = res.json().chat.id
    await vi.waitFor(async () => expect((await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat.state).toBe('idle'))
    expect((await post(id, 'reveal')).json()).toEqual({ ok: true })
    expect((await post(id, 'terminal')).json()).toEqual({ ok: true })
    // 폰 · Tailscale로 온 화면은 Finder · 터미널을 띄우지 못한다
    expect((await post(id, 'reveal', { host: 'mac.tailnet.ts.net' })).statusCode).toBe(403)
    expect((await post(id, 'terminal', { 'x-forwarded-for': '100.64.0.2' })).statusCode).toBe(403)
    expect((await post('nope', 'reveal')).statusCode).toBe(404)
  })

  it('터미널에서 이어 하기는 Claude Code 대화만: Codex · Gemini · 더한 에이전트의 세션을 claude에 넘기지 않는다', async () => {
    const one = Fastify()
    registerChatOutside(one, { outsideOf: (agent) => ({ dir: tmp, session: 's1', agent, running: false, env: {} }) }, {})
    const code = async (agent: string) => (await one.inject({ method: 'POST', url: `/api/agent-chats/${agent}/terminal`, payload: {} })).statusCode
    expect(await code('claude-code')).toBe(200)
    for (const a of ['codex', 'gemini', 'x-Antigravity']) expect(await code(a), a).toBe(400)
    await one.close()
  })
})
