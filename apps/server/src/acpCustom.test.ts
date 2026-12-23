import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Fastify from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mentionsOf, routeOf } from '@rw/core'
import { AcpAgentAddBody, AgentId } from '@rw/core/contract/agentChats'
import { TaskStart } from '@rw/core/contract/tasks'
import { addCustomAcp, readCustomAcp, removeCustomAcp } from './acpCustom.js'
import { acpAgentRunner, acpProbe } from './agentAcp.js'
import { acpSpecOf, agentsHere, customSpec, isAcp } from './agentKinds.js'
import { otherRunnerOf } from './agentOthers.js'
import type { RunEvent, RunInput } from './agentChats.js'
import { registerAcpAgents } from './routes/acpAgents.js'

// 가짜 ACP 에이전트: AUTH가 켜져 있으면 session/new에 인증을 요구한다 (ACP auth_required)
const FAKE = `#!/usr/bin/env node
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line)
  if (!m.method) return
  if (m.method === 'initialize') return send({ id: m.id, result: { protocolVersion: 1, agentCapabilities: {} } })
  if (m.method === 'session/new') return process.env.FAKE_AUTH ? send({ id: m.id, error: { code: -32000, message: 'Authentication required' } }) : send({ id: m.id, result: { sessionId: 's1' } })
  if (m.method === 'session/prompt') {
    send({ method: 'session/update', params: { sessionId: 's1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'hi from custom' } } } })
    return send({ id: m.id, result: { stopReason: 'end_turn' } })
  }
  send({ id: m.id, result: {} })
})
`

describe('사용자가 더한 ACP 에이전트 (12/14)', () => {
  let dir = '', bin = ''
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-custom-'))
    bin = path.join(dir, 'fake-agent')
    fs.writeFileSync(bin, FAKE, { mode: 0o755 })
  })
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('id는 x-이름이고, 앱이 아는 목록에 있는 것만 명령 · 인자를 목록에서 정해 한 번 더한다', () => {
    expect(AgentId.safeParse('x-Antigravity').success).toBe(true)
    expect(AgentId.safeParse('x-a b').success).toBe(false)
    expect(AgentId.safeParse('agy').success).toBe(false)
    // 「작업을 새 대화에 맡기기」도 대화 입력란과 같은 고르기를 쓴다
    expect(TaskStart.safeParse({ agent: 'x-Antigravity' }).success).toBe(true)
    expect(AcpAgentAddBody.safeParse({ name: 'Antigravity', command: 'rm', args: ['-rf'] }).success).toBe(false)
    const cfg = path.join(dir, 'names')
    expect(() => addCustomAcp(cfg, { name: 'Mytool' })).toThrow(/아는 에이전트가 아닙니다|not an agent the app knows/)
    expect(() => addCustomAcp(cfg, { name: 'Codex' })).toThrow(/아는 에이전트가 아닙니다|not an agent the app knows/)
    addCustomAcp(cfg, { name: 'antigravity' })
    expect(() => addCustomAcp(cfg, { name: 'Antigravity' })).toThrow(/이미|already/)
    expect(readCustomAcp(cfg)).toEqual([{ id: 'x-Antigravity', name: 'Antigravity', command: 'agy', args: ['acp'] }])
    expect(isAcp('x-Antigravity')).toBe(true)
    expect(acpSpecOf('x-Antigravity', cfg)).toMatchObject({ bin: 'agy', args: ['acp'], custom: true })
    removeCustomAcp(cfg, 'x-Antigravity')
    expect(readCustomAcp(cfg)).toEqual([])
    expect(acpSpecOf('x-Antigravity', cfg)).toBeUndefined()
  })

  it('설정 › 에이전트 목록: 전체 경로의 명령을 찾으면 설치됨, 로그인은 연결 확인 전에는 모름', () => {
    const cfg = path.join(dir, 'list')
    // 목록 파일은 화면이 아는 것만 쓰지만, 읽기는 파일에 적힌 명령을 그대로 쓴다 (시험용 가짜 에이전트)
    fs.mkdirSync(cfg, { recursive: true })
    fs.writeFileSync(path.join(cfg, 'acp-agents.json'), JSON.stringify({ agents: [{ name: 'Fake', command: bin, args: ['acp'] }, { name: 'Gone', command: path.join(dir, 'nope'), args: [] }] }))
    const rows = agentsHere(dir, cfg).filter((a) => a.custom)
    expect(rows.map((a) => [a.id, a.installed, a.login, a.command])).toEqual([['x-Fake', true, undefined, `${bin} acp`], ['x-Gone', false, undefined, path.join(dir, 'nope')]])
  })

  it('연결 확인: 세션이 열리면 ok, 인증을 요구하면 login, 명령이 없으면 error', async () => {
    const spec = customSpec({ id: 'x-Fake', name: 'Fake', command: bin, args: [] })
    expect(await acpProbe(spec)).toEqual({ state: 'ok' })
    process.env.FAKE_AUTH = '1'
    try { expect((await acpProbe(spec)).state).toBe('login') } finally { delete process.env.FAKE_AUTH }
    const gone = await acpProbe(customSpec({ id: 'x-Gone', name: 'Gone', command: path.join(dir, 'nope'), args: [] }))
    expect(gone.state).toBe('error')
    expect(gone.error).toMatch(/맡길 에이전트|Agents to hand work to/)
  })

  it('대화: Codex · Gemini와 같은 ACP 실행기로 돌고, 지운 에이전트는 Claude로 몰래 돌리지 않는다', async () => {
    const run = acpAgentRunner(customSpec({ id: 'x-Fake', name: 'Fake', command: bin, args: [] }), () => undefined)
    const input: RunInput = { prompt: 'hi', mode: 'ask', model: 'default', effort: 'medium', cwd: dir, extraDirs: [], brief: 'B', write: 'read', canUseTool: async () => ({ allow: true }), signal: new AbortController().signal }
    const out: RunEvent[] = []
    for await (const e of run(input)) out.push(e)
    expect(JSON.stringify(out)).toContain('hi from custom')
    expect(otherRunnerOf({ otherFor: () => run }, 'x-Fake')).toBe(run)
    expect(otherRunnerOf({}, 'claude-code')).toBeUndefined()
    expect(() => otherRunnerOf({ otherFor: () => undefined }, 'x-Gone')).toThrow(/맡길 에이전트|Agents to hand work to/)
  })

  it('방: @이름은 방에 있는 더한 에이전트만 부른다 (대소문자 없이)', () => {
    expect(mentionsOf('@antigravity 봐 줘', ['x-Antigravity'])).toEqual(['x-Antigravity'])
    expect(mentionsOf('@antigravity 봐 줘')).toEqual([])
    const room = { host: 'claude-code' as const, members: [{ agent: 'claude-code' as const, perm: 'edit' as const, by: 'user' as const, at: '' }, { agent: 'x-Antigravity' as const, perm: 'talk' as const, by: 'user' as const, at: '' }] }
    expect(routeOf('@Antigravity 어때?', room)).toEqual({ others: ['x-Antigravity'], host: false, all: false })
    expect(routeOf('@모두 어때?', room).others).toEqual(['x-Antigravity'])
  })

  it('더하기 · 지우기 · 연결 확인은 사람만: 에이전트 입구(x-rw-agent)는 403', async () => {
    const cfg = path.join(dir, 'routes')
    const app = Fastify()
    registerAcpAgents(app, cfg, true)
    const agent = await app.inject({ method: 'POST', url: '/api/acp-agents', headers: { 'x-rw-agent': 'c1' }, payload: { name: 'Antigravity' } })
    expect(agent.statusCode).toBe(403)
    expect(readCustomAcp(cfg)).toEqual([])
    const found = await app.inject({ method: 'GET', url: '/api/acp-agents/found' })
    expect(found.json()).toEqual({ found: [{ name: 'Antigravity', command: 'agy', args: ['acp'] }] })
    expect((await app.inject({ method: 'POST', url: '/api/acp-agents', payload: { name: 'Antigravity', command: 'sh', args: [] } })).statusCode).toBe(400)
    const user = await app.inject({ method: 'POST', url: '/api/acp-agents', payload: { name: 'Antigravity' } })
    expect(user.statusCode).toBe(200)
    expect((await app.inject({ method: 'GET', url: '/api/acp-agents/found' })).json()).toEqual({ found: [] })
    expect((await app.inject({ method: 'DELETE', url: '/api/acp-agents/x-Antigravity', headers: { 'x-rw-agent': 'c1' } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'DELETE', url: '/api/acp-agents/x-Antigravity' })).statusCode).toBe(200)
    await app.close()
  })
})
