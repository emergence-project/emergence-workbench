// 돈이 들 수 있는 계정은 사용자만 고르고 바꾼다 (12/25 사용자 「돈 드는 계정은 사용자만 바꾸게하자」): 에이전트의 요청은 어느 길로도 거절한다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentRunner } from './agentRun.js'
import { buildApp } from './app.js'
import { machineName } from './backup.js'
import { readServerConfig, writeServerConfig } from './deviceServer.js'
import { contractHeader } from './sharedContract.js'
import { fixture } from './testkit.js'
import { passedPassword } from './testPassword.js'

const USER = { 'x-rw-screen': '1' }, AGENTS: Record<string, string>[] = [{}, { 'x-rw-agent': 'claude-code' }, { ...USER, 'x-rw-agent': 'claude-code' }]
const runner: AgentRunner = async function* () { yield { type: 'result', ok: true } }
const noSocket = () => ({ on: () => {}, close: () => {} })

describe('계정은 사용자만 바꾼다', () => {
  let dir: string, backup: string, app: FastifyInstance
  const call = (method: 'GET' | 'POST' | 'DELETE', url: string, headers: Record<string, string>, payload?: object) => app.inject({ method, url, headers, ...(payload && { payload }) })
  const open = (o: object = {}) => { app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), agentRunner: runner, backup: { dir: backup, remote: null }, ...o }) }
  // Codex 계정을 더하면 기본 Codex 폴더의 config.toml을 복사한다: 진짜 홈의 것을 읽지 않게 가짜 폴더를 준다 (격리된 대화는 홈을 읽지 못한다)
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-guard-')); backup = path.join(dir, 'backup'); fs.mkdirSync(backup); vi.stubEnv('CODEX_HOME', path.join(dir, 'codex-home')) })
  afterEach(async () => { await app.close(); vi.unstubAllEnvs(); fs.rmSync(dir, { recursive: true, force: true }) })

  it.each(['claude', 'codex'])('%s: 더하기 · 한도 · 로그인 · 코드 · 고르기 · 빼기는 화면에서만', async (kind) => {
    open()
    const base = `/api/${kind}-accounts`
    const id: string = (await call('POST', base, USER, { name: '둘' })).json().accounts[1].id
    for (const h of AGENTS) {
      const got = [
        await call('POST', base, h, { name: '셋' }), await call('POST', `${base}/${id}/limit`, h, { limit: 1 }), await call('POST', `${base}/${id}/login`, h),
        await call('POST', `${base}/${id}/code`, h, { code: 'x' }), await call('POST', `${base}/roles`, h, { role: 'central', id }), await call('DELETE', `${base}/${id}`, h),
      ]
      expect(got.map((r) => r.statusCode)).toEqual([403, 403, 403, 403, 403, 403])
    }
    const s = (await call('GET', base, {})).json()
    expect(s.accounts).toHaveLength(2)
    expect(s.roles.central).toBe('default')
    expect((await call('POST', `${base}/roles`, USER, { role: 'central', id })).json().roles.central).toBe(id)
  })

  it('새 설치의 시작 권한 표식과 바뀐 설정의 안내도 에이전트 도구로는 바꾸지 못한다', async () => {
    open()
    const put = (payload: object, headers = {}) => app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { ...USER, ...headers }, payload })
    for (const body of [{ start: 'isolation' }, { start: null }, { mergeSeen: true }]) expect((await put(body, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    expect((await put({ mergeSeen: true })).json().mergeSeen).toBe(true)
  })

  it('대화를 열거나 계정을 바꿀 때: 콘솔 계정은 사용자만 지정한다', async () => {
    open()
    const id: string = (await call('POST', '/api/claude-accounts', USER, { name: '콘솔', type: 'console' })).json().accounts[1].id
    const say = (h: Record<string, string>) => call('POST', '/api/agent-central/messages', h, { text: '안녕', start: { account: id } })
    for (const h of AGENTS) {
      expect((await say(h)).statusCode).toBe(403)
      expect((await call('POST', '/api/agent-chats', h, { rid: '_app', text: 'x', account: id })).statusCode).toBe(403)
    }
    const made = await say(USER)
    expect(made.json().chat).toMatchObject({ account: id, accountBy: 'pick' })
    const at = `/api/agent-chats/${made.json().chat.id}/settings`
    // 중앙의 종류를 콘솔로 고르면 「따름」도 콘솔이다
    await call('POST', '/api/claude-accounts/roles', USER, { role: 'central', id })
    for (const h of AGENTS) for (const account of [id, 'kind']) expect((await call('POST', at, h, { account })).statusCode).toBe(403)
    expect((await call('POST', at, AGENTS[1]!, { effort: 'low' })).statusCode).toBe(200)
  })

  it('작업을 새 대화에 맡길 때도 콘솔 계정은 사용자만 지정하고, 이어서 할 계정은 화면에서만 정한다', async () => {
    open()
    const id: string = (await call('POST', '/api/claude-accounts', USER, { name: '콘솔', type: 'console' })).json().accounts[1].id
    const repo = path.join(dir, 'sample-research'); fs.cpSync(fixture, repo, { recursive: true }); fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
    expect((await call('POST', '/api/researches', USER, { path: repo })).statusCode).toBe(200)
    const R = '/api/researches/sample-research', start = { account: id }
    const urls: [string, object][] = [['tasks', { title: '일', task: '계산', start }], ['tasks/x/next', { i: 1, action: 'start', edit: { start }, baseHash: 'h' }], ['task-converts', { tasks: ['x'], start }]]
    for (const h of AGENTS) {
      for (const [u, body] of urls) expect((await call('POST', `${R}/${u}`, h, body)).statusCode, u).toBe(403)
      expect((await app.inject({ method: 'PUT', url: '/api/next-accounts', headers: h, payload: { list: [] } })).statusCode).toBe(403)
    }
    for (const [u, body] of urls) expect((await call('POST', `${R}/${u}`, USER, body)).statusCode, u).not.toBe(403)
    expect((await app.inject({ method: 'PUT', url: '/api/next-accounts', headers: USER, payload: { list: [] } })).statusCode).toBe(200)
    // 계정을 지정하지 않은 에이전트의 작업은 막지 않는다
    expect((await call('POST', `${R}/tasks`, AGENTS[1]!, { title: '에이전트의 일', task: '계산' })).statusCode).toBe(200)
  })

  it('서버: 다른 컴퓨터의 앱이 맞는 기기 열쇠로 넘긴 것은 받고, 틀린 열쇠는 거절한다', async () => {
    writeServerConfig(backup, { machine: machineName(), url: 'https://studio.example.ts.net' })
    open()
    const id: string = (await call('POST', '/api/claude-accounts', USER, { name: '둘' })).json().accounts[1].id
    const pick = (key: string) => call('POST', '/api/claude-accounts/roles', { 'x-rw-device-key': key, ...contractHeader() }, { role: 'base', id }).then((r) => r.statusCode)
    expect(await pick('wrong')).toBe(403)
    expect(await pick(readServerConfig([backup])!.secret)).toBe(200)
  })

  it('서버를 쓰는 맥: 사용자인지 넘기기 전에 본다', async () => {
    writeServerConfig(backup, { machine: 'studio', url: 'https://studio.example.ts.net' })
    const sent: string[] = []
    const list = { kind: 'claude', accounts: [], base: 'default', roles: {}, cli: true }
    const fake: typeof fetch = async (input, init) => { if (init?.method === 'POST') sent.push(new URL(String(input)).pathname); return new Response(JSON.stringify(list), { status: 200, headers: { 'content-type': 'application/json' } }) }
    open({ chatPlace: { fetch: fake, socket: noSocket } })
    const all = async (h: Record<string, string>) => (await Promise.all([
      call('POST', '/api/claude-accounts/roles', h, { role: 'base', id: 'a1b2c3' }), call('POST', '/api/agent-chats', h, { rid: 'p', text: 'x', account: 'a1b2c3' }),
      call('POST', '/api/agent-chats/c1/settings', h, { account: 'a1b2c3' }), call('POST', '/api/agent-central/messages', h, { text: 'x', start: { account: 'a1b2c3' } }),
      call('POST', '/api/agent-work/specs/take', h, { spec: '.agents/specs/1-s.md', account: 'a1b2c3' }),
    ])).map((r) => r.statusCode)
    for (const h of AGENTS) expect(await all(h)).toEqual([403, 403, 403, 403, 403])
    expect(sent).toEqual([])
    expect(await all(USER)).toEqual([200, 200, 200, 200, 200])
    // 계정을 지정하지 않은 것은 그대로 넘긴다
    expect((await call('POST', '/api/agent-chats/c1/settings', AGENTS[1]!, { effort: 'low' })).statusCode).toBe(200)
  })
})
