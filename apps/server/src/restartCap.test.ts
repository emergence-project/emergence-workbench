// 서버 다시 시작 (11/29 결정 12): 새 버전이 준비되면 새 차례를 줄 세우고, 돌던 차례를 20분까지 기다린 뒤 다시 시작한다.
// 줄 선 지시는 다시 켜진 뒤 시작하고 사라지지 않는다. 기기 알림만 오는 서버는 쉬는 것으로 보고 저절로 다시 시작한다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunEvent, RunInput } from './agentRun.js'
import { buildApp } from './app.js'
import { machineName } from './backup.js'
import { sampleAppWork } from './appWorktree.js'
import { readServerConfig, writeServerConfig } from './deviceServer.js'
import { RESTART_HOLD_MS } from './restartHold.js'

let tmp = ''
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); if (tmp) fs.rmSync(tmp, { recursive: true, force: true }) })

/** 새 버전(서버 코드가 바뀜)을 받아 빌드까지 해 둔 앱 저장소: 다시 시작만 남았다 */
function preparedRepo(): { root: string; running: string } {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-restart-cap-'))
  const origin = path.join(tmp, 'origin.git'), root = path.join(tmp, 'app')
  execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', origin])
  execFileSync('git', ['clone', '--quiet', origin, root], { stdio: 'ignore' })
  const g = (...a: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8' }).trim()
  g('checkout', '--quiet', '-b', 'main')
  g('commit', '--quiet', '--allow-empty', '-m', '첫 업데이트 (#1)')
  const running = g('rev-parse', 'HEAD')
  g('push', '--quiet', '-u', 'origin', 'main')
  fs.mkdirSync(path.join(root, 'apps/server/src'), { recursive: true })
  fs.writeFileSync(path.join(root, 'apps/server/src/x.ts'), 'export const x = 1\n')
  fs.writeFileSync(path.join(root, '.gitignore'), 'apps/web/dist-next/\n')
  g('add', '-A'); g('commit', '--quiet', '-m', '둘째 (#2)'); g('push', '--quiet', 'origin', 'main')
  fs.mkdirSync(path.join(root, 'apps/web/dist-next'), { recursive: true })
  fs.writeFileSync(path.join(root, 'apps/web/dist-next/.commit'), `${g('rev-parse', 'HEAD')}\n`)
  return { root, running }
}
const stepsOf = (calls: string[], restarts = true) => ({ install: async () => {}, build: async () => {}, restart: () => { calls.push('restart'); return restarts }, canRestart: () => true })

/**
 * 받은 지시를 적는 실행기. 「오래」가 든 지시의 차례는 release를 부를 때까지 돈다. 에이전트는 열어 둔다 (다음 지시를 줄로 받는다)
 */
function runnerOf(seen: string[], gate: Promise<void>): AgentRunner {
  return async function* (input: RunInput): AsyncGenerator<RunEvent> {
    seen.push(input.prompt)
    yield { type: 'session', id: `s-${seen.length}` }
    if (input.prompt.includes('오래')) await gate
    yield { type: 'result', ok: true }
    if (input.inbox) for await (const t of input.inbox) { seen.push(t.prompt); yield { type: 'result', ok: true } }
  }
}
type App = ReturnType<typeof buildApp>
const chatOf = async (a: App, id: string) => (await a.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
const newChat = async (a: App, text: string) => { const r = await a.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: '_app', text } }); expect(r.statusCode, r.body).toBe(200); return r.json().chat.id as string }

describe('서버 다시 시작: 20분 상한과 줄 세우기', () => {
  it('기다리는 동안 새 대화와 쉬던 대화에 보낸 지시는 줄을 서고, 20분이 지나면 도는 차례를 더 기다리지 않고 다시 시작한다. 다시 켜진 뒤 줄 선 지시가 그대로 시작한다', async () => {
    const repo = preparedRepo()
    const calls: string[] = [], seen: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const configDir = path.join(tmp, 'config')
    const opts = () => ({ configDir, appRepo: { ...repo, steps: stepsOf(calls) }, agentApp: sampleAppWork(path.join(tmp, 'wt')) })
    const app = buildApp({ ...opts(), agentRunner: runnerOf(seen, gate) })
    // 쉬는 대화 하나(에이전트는 열려 있다)와 오래 도는 대화 하나
    const idle = await newChat(app, '먼저 끝나는 일')
    await vi.waitFor(async () => expect((await chatOf(app, idle)).state).toBe('idle'))
    const long = await newChat(app, '오래 걸리는 일')
    await vi.waitFor(async () => expect((await chatOf(app, long)).state).toBe('running'))

    vi.useFakeTimers({ toFake: ['setInterval'] })
    const asked = await app.inject({ method: 'POST', url: '/api/app/restart' })
    expect(asked.statusCode).toBe(409)
    const status = (await app.inject({ method: 'GET', url: '/api/app/status' })).json().status
    expect(status.waitingAgents).toBe(1)
    const now = Date.now()
    expect(Date.parse(status.waitingUntil) - now).toBeLessThanOrEqual(RESTART_HOLD_MS)

    // 기다리는 동안: 새 대화도, 쉬던 대화에 보낸 지시도 시작하지 않고 줄을 선다
    const fresh = await newChat(app, '기다리는 중에 연 대화')
    expect((await chatOf(app, fresh)).state).toBe('queued')
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${idle}/messages`, payload: { text: '쉬던 대화에 보낸 글' } })).statusCode).toBe(200)
    await vi.waitFor(async () => expect((await chatOf(app, idle)).state).toBe('queued'))
    expect((await app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '중앙에게 한 말' } })).statusCode).toBe(200)
    expect(seen.some((p) => p.includes('기다리는 중에 연 대화') || p.includes('쉬던 대화에 보낸 글') || p.includes('중앙에게 한 말'))).toBe(false)
    // 줄 선 대화는 다시 시작이 기다리는 대화로 세지 않는다
    expect((await app.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingAgents).toBe(1)

    // 상한 전: 도는 차례가 있어 다시 시작하지 않는다
    await vi.advanceTimersByTimeAsync(30_000)
    expect(calls).toEqual([])
    // 20분 뒤: 차례가 아직 돌아도 다시 시작한다 (「지금 다시 시작」과 같은 길)
    vi.spyOn(Date, 'now').mockReturnValue(now + RESTART_HOLD_MS + 1000)
    await vi.advanceTimersByTimeAsync(10_000)
    await vi.waitFor(() => expect(calls).toEqual(['restart']))
    vi.restoreAllMocks()
    vi.useRealTimers()
    await app.close()
    release()

    // 다시 켜진 뒤 (같은 설정 폴더): 줄 선 지시가 사라지지 않고 시작하고, 돌던 대화는 이어 간다
    const again: string[] = []
    const app2 = buildApp({ ...opts(), agentRunner: runnerOf(again, Promise.resolve()) })
    try {
      await vi.waitFor(() => {
        for (const text of ['기다리는 중에 연 대화', '쉬던 대화에 보낸 글', '중앙에게 한 말']) expect(again.some((p) => p.includes(text)), text).toBe(true)
        expect(again.some((p) => p.includes('오래 걸리는 일')), '돌던 대화 이어 가기').toBe(true)
      }, { timeout: 15_000, interval: 200 })
    } finally { await app2.close() }
  }, 40_000)

  it('새 버전이 없어져 기다림이 풀리면(다시 시작하지 못함 포함) 줄 선 지시를 바로 시작한다', async () => {
    const repo = preparedRepo()
    const calls: string[] = [], seen: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    // 서비스로 돌지 않아 다시 시작하지 못하는 앱
    const app = buildApp({ configDir: path.join(tmp, 'config'), appRepo: { ...repo, steps: stepsOf(calls, false) }, agentApp: sampleAppWork(path.join(tmp, 'wt')), agentRunner: runnerOf(seen, gate) })
    try {
      const long = await newChat(app, '오래 걸리는 일')
      await vi.waitFor(async () => expect((await chatOf(app, long)).state).toBe('running'))
      vi.useFakeTimers({ toFake: ['setInterval'] })
      expect((await app.inject({ method: 'POST', url: '/api/app/restart' })).statusCode).toBe(409)
      const fresh = await newChat(app, '기다리는 중에 연 대화')
      expect((await chatOf(app, fresh)).state).toBe('queued')
      release()
      await vi.waitFor(async () => expect((await chatOf(app, long)).state).toBe('idle'))
      await vi.advanceTimersByTimeAsync(10_000)
      await vi.advanceTimersByTimeAsync(10_000)
      await vi.waitFor(() => expect(calls).toEqual(['restart']))
      await vi.waitFor(() => expect(seen.some((p) => p.includes('기다리는 중에 연 대화'))).toBe(true))
      expect((await app.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingAgents).toBeUndefined()
    } finally { vi.useRealTimers(); await app.close() }
  }, 30_000)

  it('기기 알림만 오는 서버는 쉬는 것으로 보고 저절로 다시 시작한다 (알림은 「쓰는 중」이 아니다)', async () => {
    const repo = preparedRepo()
    const calls: string[] = []
    const backup = path.join(tmp, 'backup')
    writeServerConfig(backup, { machine: machineName(), url: 'https://me.example.ts.net' })
    const secret = readServerConfig([backup])!.secret
    const app = buildApp({ configDir: path.join(tmp, 'config'), backup: { dir: backup, remote: null }, appRepo: { ...repo, steps: stepsOf(calls) }, appAutoUpdate: { everyMs: 400, idleMs: 600 }, chatPlace: { socket: () => ({ on: () => {}, close: () => {} }) } })
    await app.ready()
    // 다른 컴퓨터의 앱 서버가 붙인 알림 연결과, 자주 오는 기기 알림
    const ws = await app.injectWS('/api/events', { headers: { host: '127.0.0.1:5174', 'x-rw-device-key': secret } })
    const beat = () => app.inject({ method: 'POST', url: '/api/devices/beat', headers: { 'x-rw-device-key': secret }, payload: { name: 'laptop', seen: new Date().toISOString(), accounts: [] } })
    const timer = setInterval(() => void beat(), 100)
    try {
      expect((await beat()).statusCode).toBe(200)
      await vi.waitFor(() => expect(calls).toContain('restart'), { timeout: 10_000, interval: 100 })
    } finally { clearInterval(timer); ws.terminate(); await app.close() }
  }, 20_000)
})
