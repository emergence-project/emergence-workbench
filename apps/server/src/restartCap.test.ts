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

// 이 컴퓨터의 남은 메모리를 읽지 않는다: 모자라거나 읽지 못하면 하위 대화가 「기다림」이 되어 엉뚱하게 실패한다
vi.mock('./appMemory.js', async (original) => ({ ...await original<typeof import('./appMemory.js')>(), readMemory: async () => ({ free: 0.9, total: 32 * 1024 ** 3 }) }))

// 바쁜 컴퓨터(에이전트 여럿이 함께 시험할 때)에서 기본 1초에 걸려 실패하지 않게 넉넉히 기다린다
const until = <T>(check: () => T | Promise<T>, o: { timeout?: number; interval?: number } = {}): Promise<T> => vi.waitFor(check, { timeout: 10_000, ...o })

/** 앱 터미널에서 명령이 도는 셸의 수 */
const shells = vi.hoisted(() => ({ busy: 0 }))
vi.mock('./routes/terminal.js', async (original) => {
  const real = await original<typeof import('./routes/terminal.js')>()
  return { ...real, registerTerminal: (...[app, ctx]: Parameters<typeof real.registerTerminal>) => { real.registerTerminal(app, ctx); ctx.terminalsBusy = () => shells.busy } }
})

let tmp = ''
// 임시 폴더는 여기서 지우지 않는다: 앱을 닫으면 돌던 차례가 끊기며 대화 파일을 한 번 더 쓰는데(늦게 끝나는 차례도 있다) 그 전에 지우면 쓰기가 실패한다.
// 테스트 실행의 전용 임시 폴더가 끝날 때 통째로 지워진다 (scripts/ci/test-tmp.mjs)
afterEach(() => { shells.busy = 0; vi.useRealTimers(); vi.restoreAllMocks() })

/** 새 버전(서버 코드가 바뀜)을 받아 빌드까지 해 둔 앱 저장소: 다시 시작만 남았다 */
function preparedRepo(): { root: string; running: string; more: () => void } {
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
  // origin에 커밋이 하나 더 오고 받아 보기만 했다 (fetch): 빌드해 둔 것은 이제 최신이 아니라 「준비됨」이 풀린다
  const more = () => {
    const other = path.join(tmp, 'other')
    execFileSync('git', ['clone', '--quiet', origin, other], { stdio: 'ignore' })
    execFileSync('git', ['-C', other, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '--quiet', '--allow-empty', '-m', '셋째 (#3)'])
    execFileSync('git', ['-C', other, 'push', '--quiet', 'origin', 'main'])
    g('fetch', '--quiet', 'origin')
  }
  return { root, running, more }
}
const stepsOf = (calls: string[], restarts = true) => ({ install: async () => {}, build: async () => {}, restart: () => { calls.push('restart'); return restarts }, canRestart: () => true })

/**
 * 받은 지시를 적는 실행기. 「오래」가 든 지시의 차례는 release를 부를 때까지 돈다. 에이전트는 열어 둔다 (다음 지시를 줄로 받는다)
 */
function runnerOf(seen: string[], gate: Promise<void>): AgentRunner {
  return async function* (input: RunInput): AsyncGenerator<RunEvent> {
    seen.push(input.prompt)
    yield { type: 'session', id: `s-${seen.length}` }
    // 「계산」이 든 지시는 뒤에서 명령을 돌려 둔다
    if (input.prompt.includes('계산')) yield { type: 'tasks', count: 1 }
    // 「허락」이 든 지시는 명령을 돌려도 되는지 묻는다
    if (input.prompt.includes('허락')) await input.canUseTool('Bash', { command: 'python x.py' })
    // 「시험」이 든 지시는 차례 안에서 명령을 돌리고 결과를 기다린다. 결과가 온 뒤에도 차례는 이어진다
    if (input.prompt.includes('시험')) { yield { type: 'tool', tool: 'Bash', input: { command: 'pnpm test' }, id: 'test' }; await gate; yield { type: 'toolDone', id: 'test' }; await new Promise((r) => input.signal.addEventListener('abort', r)) }
    if (input.prompt.includes('오래')) await gate
    if (input.prompt.includes('계산')) yield { type: 'tasks', count: 0 }
    yield { type: 'result', ok: true }
    if (input.inbox) for await (const t of input.inbox) { seen.push(t.prompt); yield { type: 'result', ok: true } }
  }
}
type App = ReturnType<typeof buildApp>
const chatOf = async (a: App, id: string) => (await a.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
/** 사용자가 입력란에서 연 대화 (다시 시작 기다림에 줄 서지 않는다, 12/1) */
const newChat = async (a: App, text: string, more: Record<string, unknown> = {}) => { const r = await a.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: '_app', text, ...more } }); expect(r.statusCode, r.body).toBe(200); return r.json().chat.id as string }
/** 중앙이 쉬는 중이 되도록 연다 (기다림을 걸기 전에) */
const openCentral = async (a: App) => {
  const r = await a.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '중앙 시작' } })
  expect(r.statusCode, r.body).toBe(200)
  const id = r.json().chat.id as string
  await until(async () => expect((await chatOf(a, id)).state).toBe('idle'))
  return id
}
/** 앱이 저절로 여는 차례: 중앙이 연 하위 대화 (기다리는 동안 줄을 선다). 중앙은 openCentral로 먼저 연다 */
const autoChat = async (a: App, text: string) => { const r = await a.inject({ method: 'POST', url: '/api/agent-central/open', payload: { role: 'app', title: text, task: text } }); expect(r.statusCode, r.body).toBe(200); return r.json().kid.id as string }

describe('서버 다시 시작: 20분 상한과 줄 세우기', () => {
  // 12/1 피드백 「중앙 대화가 막힌다」: 전에는 사용자가 보낸 말과 중앙도 줄을 서서, PR이 잇달아 합쳐진 날 중앙이 내내 막혔다
  it('기다리는 동안 앱이 저절로 여는 차례는 줄을 서고, 사용자가 입력란에서 보낸 말과 중앙은 바로 시작한다. 20분이 지나면 도는 차례를 더 기다리지 않고 다시 시작하고, 다시 켜진 뒤 줄 선 지시가 그대로 시작한다', async () => {
    const repo = preparedRepo()
    const calls: string[] = [], seen: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const configDir = path.join(tmp, 'config')
    const opts = () => ({ configDir, appRepo: { ...repo, steps: stepsOf(calls) }, agentApp: sampleAppWork(path.join(tmp, 'wt')) })
    const app = buildApp({ ...opts(), agentRunner: runnerOf(seen, gate) })
    // 쉬는 대화 하나(에이전트는 열려 있다)와 오래 도는 대화 하나
    const idle = await newChat(app, '먼저 끝나는 일')
    await until(async () => expect((await chatOf(app, idle)).state).toBe('idle'))
    const central = await openCentral(app)
    const long = await newChat(app, '오래 걸리는 일')
    await until(async () => expect((await chatOf(app, long)).state).toBe('running'))

    vi.useFakeTimers({ toFake: ['setInterval'] })
    const asked = await app.inject({ method: 'POST', url: '/api/app/restart' })
    expect(asked.statusCode).toBe(409)
    const status = (await app.inject({ method: 'GET', url: '/api/app/status' })).json().status
    expect(status.waitingAgents).toBe(1)
    const now = Date.now()
    expect(Date.parse(status.waitingUntil) - now).toBeLessThanOrEqual(RESTART_HOLD_MS)

    // 기다리는 동안: 앱이 저절로 여는 차례(중앙이 연 하위 대화)는 시작하지 않고 줄을 선다
    const auto = await autoChat(app, '기다리는 중에 중앙이 연 대화')
    expect((await chatOf(app, auto)).state).toBe('queued')
    // 사용자가 입력란에서 연 새 대화 · 쉬던 대화에 보낸 지시 · 중앙에게 한 말은 바로 시작한다
    const fresh = await newChat(app, '기다리는 중에 연 대화')
    expect((await chatOf(app, fresh)).state).not.toBe('queued')
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${idle}/messages`, payload: { text: '쉬던 대화에 보낸 글' } })).statusCode).toBe(200)
    expect((await app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '중앙에게 한 말' } })).statusCode).toBe(200)
    await until(() => { for (const text of ['기다리는 중에 연 대화', '쉬던 대화에 보낸 글', '중앙에게 한 말']) expect(seen.some((p) => p.includes(text)), text).toBe(true) })
    for (const id of [fresh, idle, central]) await until(async () => expect((await chatOf(app, id)).state).toBe('idle'))
    expect((await chatOf(app, auto)).state).toBe('queued')
    // 줄 선 대화는 다시 시작이 기다리는 대화로 세지 않는다. 바로 시작한 차례는 끝났다
    expect((await app.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingAgents).toBe(1)

    // 상한 전: 도는 차례가 있어 다시 시작하지 않는다
    await vi.advanceTimersByTimeAsync(30_000)
    expect(calls).toEqual([])
    // 20분 뒤: 차례가 아직 돌아도 다시 시작한다 (「지금 다시 시작」과 같은 길)
    vi.spyOn(Date, 'now').mockReturnValue(now + RESTART_HOLD_MS + 1000)
    await vi.advanceTimersByTimeAsync(10_000)
    await until(() => expect(calls).toEqual(['restart']))
    vi.restoreAllMocks()
    vi.useRealTimers()
    await app.close()
    release()

    // 다시 켜진 뒤 (같은 설정 폴더): 줄 선 지시가 사라지지 않고 시작하고, 돌던 대화는 이어 간다
    const again: string[] = []
    const app2 = buildApp({ ...opts(), agentRunner: runnerOf(again, Promise.resolve()) })
    try {
      await until(async () => {
        expect((await chatOf(app2, auto)).state, '줄 선 차례').toBe('idle')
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
      await openCentral(app)
      const long = await newChat(app, '오래 걸리는 일')
      await until(async () => expect((await chatOf(app, long)).state).toBe('running'))
      vi.useFakeTimers({ toFake: ['setInterval'] })
      expect((await app.inject({ method: 'POST', url: '/api/app/restart' })).statusCode).toBe(409)
      const fresh = await autoChat(app, '기다리는 중에 연 대화')
      expect((await chatOf(app, fresh)).state).toBe('queued')
      release()
      await until(async () => expect((await chatOf(app, long)).state).toBe('idle'))
      await vi.advanceTimersByTimeAsync(10_000)
      await vi.advanceTimersByTimeAsync(10_000)
      await until(() => expect(calls).toEqual(['restart']))
      await until(() => expect(seen.some((p) => p.includes('기다리는 중에 연 대화'))).toBe(true))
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
      await until(() => expect(calls).toContain('restart'), { timeout: 10_000, interval: 100 })
    } finally { clearInterval(timer); ws.terminate(); await app.close() }
  }, 20_000)

  // 11/29 검토: 기다리는 중에 「준비됨」이 풀리면(새 커밋이 더 옴 등) 기다림이 끝나지 않아 모든 새 차례가 영영 줄을 섰다
  it('기다리는 중에 다시 시작할 수 없게 되면(새 커밋이 더 와서 빌드가 최신이 아님) 기다림을 끝내고 줄을 푼다. 준비된 새 버전이 없으면 기다림을 시작하지도 않는다', async () => {
    const repo = preparedRepo()
    const calls: string[] = [], seen: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const app = buildApp({ configDir: path.join(tmp, 'config'), appRepo: { ...repo, steps: stepsOf(calls) }, agentApp: sampleAppWork(path.join(tmp, 'wt')), agentRunner: runnerOf(seen, gate) })
    try {
      await openCentral(app)
      const long = await newChat(app, '오래 걸리는 일')
      await until(async () => expect((await chatOf(app, long)).state).toBe('running'))
      vi.useFakeTimers({ toFake: ['setInterval'] })
      expect((await app.inject({ method: 'POST', url: '/api/app/restart' })).statusCode).toBe(409)
      const queued = await autoChat(app, '기다리는 중에 연 대화')
      expect((await chatOf(app, queued)).state).toBe('queued')
      repo.more()
      await vi.advanceTimersByTimeAsync(10_000)
      // 기다림이 끝났다: 창의 대기 표시가 사라지고, 줄 선 대화가 시작하고, 새 대화도 바로 시작한다
      await until(async () => expect((await app.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingAgents).toBeUndefined())
      await until(() => expect(seen.some((p) => p.includes('기다리는 중에 연 대화'))).toBe(true))
      const after = await newChat(app, '풀린 뒤에 연 대화')
      await until(() => expect(seen.some((p) => p.includes('풀린 뒤에 연 대화'))).toBe(true))
      expect((await chatOf(app, after)).state).not.toBe('queued')
      // 준비되지 않은 채로는 「다시 시작」을 눌러도 기다림을 시작하지 않는다
      const again = await app.inject({ method: 'POST', url: '/api/app/restart' })
      expect(again.statusCode).toBe(409)
      expect(again.json().error).toMatch(/아직 받지 않았습니다|not been pulled/)
      expect((await app.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingAgents).toBeUndefined()
      expect((await chatOf(app, await newChat(app, '한 번 더'))).state).not.toBe('queued')
      // 시계가 몇 시간 지나도 다시 시작하지 않는다 (준비된 것이 없다)
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3 * 60 * 60_000)
      await vi.advanceTimersByTimeAsync(30_000)
      expect(calls).toEqual([])
      release()
    } finally { vi.restoreAllMocks(); vi.useRealTimers(); await app.close() }
  }, 30_000)

  // 11/30 #800 검토: 서비스로 돌지 않는 앱(pnpm start · 개발 모드)도 기다림을 시작해, 다시 시작하지 못하면서 새 차례만 줄을 세웠다
  it('스스로 다시 시작할 수 없는 앱은 기다림을 시작하지 않는다: 새 차례는 줄을 서지 않고 「다시 시작」은 바로 못 한다고 알린다', async () => {
    const repo = preparedRepo()
    const calls: string[] = [], seen: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const steps = { ...stepsOf(calls, false), canRestart: () => false }
    const app = buildApp({ configDir: path.join(tmp, 'config'), appRepo: { ...repo, steps }, agentApp: sampleAppWork(path.join(tmp, 'wt')), agentRunner: runnerOf(seen, gate) })
    try {
      const long = await newChat(app, '오래 걸리는 일')
      await until(async () => expect((await chatOf(app, long)).state).toBe('running'))
      const asked = await app.inject({ method: 'POST', url: '/api/app/restart' })
      expect(asked.statusCode).toBe(409)
      expect(asked.json().error).toMatch(/다시 시작하지 못했습니다|Could not restart/)
      expect((await app.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingAgents).toBeUndefined()
      const fresh = await newChat(app, '그 뒤에 연 대화')
      await until(() => expect(seen.some((p) => p.includes('그 뒤에 연 대화'))).toBe(true))
      expect((await chatOf(app, fresh)).state).not.toBe('queued')
      release()
    } finally { await app.close() }
  }, 30_000)

  // 11/30 #800 검토: 새 커밋이 오면 20분 시계가 처음부터 다시 돌아, 커밋이 잇달아 오는 동안 다시 시작이 끝없이 밀렸다
  it('기다리는 중에 새 커밋이 와서 풀렸다가 다시 준비되면 20분을 새로 세지 않고 기다린 시간을 이어 센다 (멈춘 동안만큼만 늦어짐, restartHold.test.ts)', async () => {
    const repo = preparedRepo()
    const calls: string[] = [], seen: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const app = buildApp({ configDir: path.join(tmp, 'config'), appRepo: { ...repo, steps: stepsOf(calls) }, agentApp: sampleAppWork(path.join(tmp, 'wt')), agentRunner: runnerOf(seen, gate) })
    try {
      const long = await newChat(app, '오래 걸리는 일')
      await until(async () => expect((await chatOf(app, long)).state).toBe('running'))
      vi.useFakeTimers({ toFake: ['setInterval'] })
      expect((await app.inject({ method: 'POST', url: '/api/app/restart' })).statusCode).toBe(409)
      const first = (await app.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingUntil as string
      expect(first).toBeTruthy()
      repo.more()
      await vi.advanceTimersByTimeAsync(10_000)
      await until(async () => expect((await app.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingAgents).toBeUndefined())
      // 새 커밋까지 받아 다시 빌드해 둔 것처럼: 빌드 표시를 지금 커밋으로 옮긴다
      const head = execFileSync('git', ['-C', repo.root, 'rev-parse', 'origin/main'], { encoding: 'utf8' }).trim()
      execFileSync('git', ['-C', repo.root, 'merge', '--quiet', '--ff-only', 'origin/main'])
      fs.writeFileSync(path.join(repo.root, 'apps/web/dist-next/.commit'), `${head}\n`)
      expect((await app.inject({ method: 'POST', url: '/api/app/restart' })).statusCode).toBe(409)
      const again = Date.parse((await app.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingUntil as string)
      // 상한은 앞당겨지지 않는다(멈춘 동안만큼 늦어짐). 기다린 시간을 이어 세는 계산은 restartHold.test.ts가 시계를 정해 확인한다
      expect(again).toBeGreaterThanOrEqual(Date.parse(first))
      release()
    } finally { vi.restoreAllMocks(); vi.useRealTimers(); await app.close() }
  }, 30_000)

  // 11/29 검토: 다시 시작을 건 뒤 프로세스가 끝나기 전의 틈에 줄 선 차례가 옛 프로세스에서 시작해 끊긴 채 남았다
  it('다시 시작을 건 뒤에는 프로세스가 끝날 때까지 줄을 쥔다: 그 틈에 연 대화도 줄을 선다. 다시 시작이 되지 않은 것이 확인되면 푼다', async () => {
    const repo = preparedRepo()
    const calls: string[] = [], seen: string[] = []
    const app = buildApp({ configDir: path.join(tmp, 'config'), appRepo: { ...repo, steps: stepsOf(calls) }, agentApp: sampleAppWork(path.join(tmp, 'wt')), agentRunner: runnerOf(seen, Promise.resolve()), restartGraceMs: 400 })
    try {
      const central = await openCentral(app)
      const before = seen.length
      // 「지금 다시 시작」: 서비스가 이 프로세스를 끝내기까지 1초쯤 걸린다 (시험의 대역은 끝내지 않는다)
      expect((await app.inject({ method: 'POST', url: '/api/app/restart', payload: { force: true } })).json()).toEqual({ restarting: true })
      expect(calls).toEqual(['restart'])
      // 이 틈에는 사용자가 입력란에서 연 대화도, 중앙에게 한 말도 줄을 선다 (곧 끊길 차례다)
      const gap = await newChat(app, '그 틈에 연 대화')
      expect((await chatOf(app, gap)).state).toBe('queued')
      expect((await app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '그 틈에 중앙에게 한 말' } })).statusCode).toBe(200)
      await until(async () => expect((await chatOf(app, central)).state).toBe('queued'))
      expect(seen.length).toBe(before)
      // 한참 뒤에도 살아 있다: 다시 시작이 되지 않은 것이라 줄을 푼다
      await until(() => { for (const text of ['그 틈에 연 대화', '그 틈에 중앙에게 한 말']) expect(seen.some((p) => p.includes(text)), text).toBe(true) }, { timeout: 10_000 })
      await until(async () => expect((await chatOf(app, gap)).state).toBe('idle'))
    } finally { await app.close() }
  }, 20_000)

  // 12/1 피드백 「중앙 대화가 막힌다」: 줄 선 대화에 사용자가 직접 말하면 그 말까지 줄에 묶여 보낸 말이 가지 않는 것처럼 보였다
  it('기다리는 동안 줄 선 대화에 사용자가 입력란에서 보내면 줄 선 차례와 그 말을 함께 바로 시작한다', async () => {
    const repo = preparedRepo()
    const calls: string[] = [], seen: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const app = buildApp({ configDir: path.join(tmp, 'config'), appRepo: { ...repo, steps: stepsOf(calls) }, agentApp: sampleAppWork(path.join(tmp, 'wt')), agentRunner: runnerOf(seen, gate) })
    try {
      await openCentral(app)
      const long = await newChat(app, '오래 걸리는 일')
      await until(async () => expect((await chatOf(app, long)).state).toBe('running'))
      vi.useFakeTimers({ toFake: ['setInterval'] })
      expect((await app.inject({ method: 'POST', url: '/api/app/restart' })).statusCode).toBe(409)
      const kid = await autoChat(app, '중앙이 맡긴 일')
      expect((await chatOf(app, kid)).state).toBe('queued')
      const sent = await app.inject({ method: 'POST', url: `/api/agent-chats/${kid}/messages`, payload: { text: '내가 덧붙인 말' } })
      expect(sent.statusCode, sent.body).toBe(200)
      // 보내자마자 줄에서 나와 줄 선 차례와 그 말이 한 차례로 넘어간다
      expect(sent.json().chat.state).toBe('running')
      await until(() => expect(seen.some((p) => p.includes('중앙이 맡긴 일') && p.includes('내가 덧붙인 말'))).toBe(true))
      // 보낸 말은 사라지지 않고 「기다리는 지시」로 남지 않는다 (그 뒤 앱이 저절로 보낸 말 · 보고 부탁은 다시 줄을 설 수 있다)
      const items = (await chatOf(app, kid)).items as { kind: string; text?: string; queued?: boolean }[]
      const mine = items.filter((it) => it.kind === 'user' && it.text === '내가 덧붙인 말')
      expect(mine).toHaveLength(1)
      expect(mine[0]!.queued).toBeUndefined()
      expect(calls).toEqual([])
      release()
    } finally { vi.useRealTimers(); await app.close() }
  }, 30_000)

  // 12/22: 20분이 되는 순간 도는 시험이 한가운데서 끊겨, 다시 켜진 뒤 처음부터 다시 돌렸다
  it('20분이 되었을 때 차례 안에서 명령이 도는 중이면 그 명령이 끝난 뒤에 다시 시작한다. 그동안 저절로 여는 차례는 계속 줄을 선다', async () => {
    const repo = preparedRepo()
    const calls: string[] = [], seen: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const app = buildApp({ configDir: path.join(tmp, 'config'), appRepo: { ...repo, steps: stepsOf(calls) }, agentApp: sampleAppWork(path.join(tmp, 'wt')), agentRunner: runnerOf(seen, gate) })
    try {
      await openCentral(app)
      const id = await newChat(app, '시험을 돌려')
      const step = async () => (await chatOf(app, id)).items.find((x: { kind: string }) => x.kind === 'step')
      await until(async () => expect(await step()).toMatchObject({ summary: 'pnpm test', done: false }))
      vi.useFakeTimers({ toFake: ['setInterval'] })
      expect((await app.inject({ method: 'POST', url: '/api/app/restart' })).statusCode).toBe(409)
      const auto = await autoChat(app, '기다리는 중에 중앙이 연 대화')
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + RESTART_HOLD_MS + 1000)
      // 판단은 git 상태를 읽은 뒤라 한 박자 늦다: 끝날 때까지 기다린 뒤에 본다
      for (let i = 0; i < 3; i++) { await vi.advanceTimersByTimeAsync(10_000); await new Promise((r) => setTimeout(r, 700)) }
      expect(calls).toEqual([])
      expect((await chatOf(app, auto)).state).toBe('queued')
      release()
      await until(async () => expect(await step()).toMatchObject({ done: true }))
      await vi.advanceTimersByTimeAsync(10_000)
      await until(() => expect(calls).toEqual(['restart']))
    } finally { vi.restoreAllMocks(); vi.useRealTimers(); await app.close() }
  }, 40_000)

  // 11/29 검토: 차례가 도는 중이면서 뒤에서 계산도 도는 대화가 차례로만 세어져 상한 뒤 끊겼다
  it('뒤에서 계산이 도는 대화는 차례가 돌든 아니든 상한 뒤에도 기다린다. 상한이 지나 계산만 기다리는 동안에는 새 차례를 줄 세우지 않는다', async () => {
    const repo = preparedRepo()
    const calls: string[] = [], seen: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const app = buildApp({ configDir: path.join(tmp, 'config'), appRepo: { ...repo, steps: stepsOf(calls) }, agentApp: sampleAppWork(path.join(tmp, 'wt')), agentRunner: runnerOf(seen, gate) })
    try {
      await openCentral(app)
      const calc = await newChat(app, '오래 걸리는 계산')
      await until(async () => expect((await chatOf(app, calc)).tasks).toBe(1))
      expect((await chatOf(app, calc)).state).toBe('running')
      vi.useFakeTimers({ toFake: ['setInterval'] })
      expect((await app.inject({ method: 'POST', url: '/api/app/restart' })).statusCode).toBe(409)
      const waited = await autoChat(app, '상한 전에 연 대화')
      expect((await chatOf(app, waited)).state).toBe('queued')
      const now = Date.now()
      vi.spyOn(Date, 'now').mockReturnValue(now + RESTART_HOLD_MS + 1000)
      await vi.advanceTimersByTimeAsync(30_000)
      // 계산을 끊지 않는다
      expect(calls).toEqual([])
      expect((await app.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingAgents).toBe(1)
      // 줄 섰던 대화가 시작하고, 새 대화도 줄을 서지 않는다
      await until(() => expect(seen.some((p) => p.includes('상한 전에 연 대화'))).toBe(true))
      const late = await autoChat(app, '상한 뒤에 연 대화')
      expect((await chatOf(app, late)).state).not.toBe('queued')
      // 계산이 끝나면 다시 시작한다
      release()
      await until(async () => expect((await chatOf(app, calc)).state).toBe('idle'))
      await vi.advanceTimersByTimeAsync(10_000)
      await until(() => expect(calls).toEqual(['restart']))
    } finally { vi.restoreAllMocks(); vi.useRealTimers(); await app.close() }
  }, 30_000)

  it('기다리는 동안: 줄 선 대화를 멈추면 줄에서 빠지고, 다시 켜진 뒤 남은 허락 카드에 화면에서 답하면 그 대화는 줄 서지 않고 바로 이어 간다. 중앙의 답으로 이어 가는 차례는 줄을 선다 (답은 남는다)', async () => {
    const repo = preparedRepo()
    const calls: string[] = [], seen: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const configDir = path.join(tmp, 'config')
    const opts = () => ({ configDir, appRepo: { ...repo, steps: stepsOf(calls, false) }, agentApp: sampleAppWork(path.join(tmp, 'wt')) })
    // 허락 카드를 띄운 채 앱이 닫혔다가 다시 켜진다: 카드가 남는다 (#791)
    const first = buildApp({ ...opts(), agentRunner: runnerOf([], gate) })
    const central = await openCentral(first)
    const asking = await newChat(first, '허락이 필요한 일', { mode: 'ask' })
    const other = await newChat(first, '허락이 필요한 다른 일', { mode: 'ask' })
    for (const id of [asking, other]) await until(async () => expect((await chatOf(first, id)).state).toBe('waiting'))
    await first.close()
    // 중앙이 답할 수 있게 중앙이 연 대화로 적어 둔다
    const file = path.join(configDir, 'agent-chats', `${other}.json`)
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), parent: central }))
    const app = buildApp({ ...opts(), agentRunner: runnerOf(seen, gate) })
    const cardOf = async (id: string) => (await chatOf(app, id)).items.find((it: { kind: string; answer?: string }) => it.kind === 'ask' && !it.answer)
    try {
      const card = await cardOf(asking), otherCard = await cardOf(other)
      expect(card, '남은 카드').toBeTruthy()
      expect(otherCard, '남은 카드').toBeTruthy()
      const long = await newChat(app, '오래 걸리는 일')
      await until(async () => expect((await chatOf(app, long)).state).toBe('running'))
      vi.useFakeTimers({ toFake: ['setInterval'] })
      expect((await app.inject({ method: 'POST', url: '/api/app/restart' })).statusCode).toBe(409)
      // 줄 선 대화를 멈춘다
      const dropped = await autoChat(app, '멈출 대화')
      expect((await chatOf(app, dropped)).state).toBe('queued')
      expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${dropped}/stop`, payload: {} })).json().chat.state).toBe('stopped')
      // 남은 카드에 화면에서 답한다: 사용자의 누름이라 이어 가는 차례가 줄 서지 않고 바로 시작한다 (입력란에서 보낸 말과 같다, #940의 남은 일)
      const answered = await app.inject({ method: 'POST', url: `/api/agent-chats/${asking}/answer`, payload: { ask: card.id, answer: 'allow' } })
      expect(answered.statusCode, answered.body).toBe(200)
      expect(answered.json().chat.state).not.toBe('queued')
      expect((await chatOf(app, asking)).items.find((it: { id?: string }) => it.id === card.id).answer).toBe('allow')
      const resumed = () => seen.filter((p) => p.includes('The app restarted while you were waiting for permission')).length
      await until(() => expect(resumed()).toBe(1))
      // 중앙의 답(chat_answer)으로 이어 가는 차례는 앱이 여는 차례처럼 줄을 선다. 답은 카드에 남는다
      const byCentral = await app.inject({ method: 'POST', url: '/api/agent-central/answer', headers: { 'x-rw-agent': 'claude-code' }, payload: { id: other, ask: otherCard.id, answer: 'allow' } })
      expect(byCentral.statusCode, byCentral.body).toBe(200)
      expect((await chatOf(app, other)).state).toBe('queued')
      expect((await chatOf(app, other)).items.find((it: { id?: string }) => it.id === otherCard.id).answer).toBe('allow')
      expect(resumed()).toBe(1)
      expect(calls).toEqual([])
      // 기다림이 풀리면(여기서는 다시 시작하지 못함) 줄 선 대화는 이어 가고, 멈춘 대화는 시작하지 않는다
      release()
      await until(async () => expect((await chatOf(app, long)).state).toBe('idle'))
      await vi.advanceTimersByTimeAsync(10_000)
      await vi.advanceTimersByTimeAsync(10_000)
      await until(async () => expect((await chatOf(app, other)).state).not.toBe('queued'))
      await until(() => expect(resumed()).toBe(2))
      expect(seen.some((p) => p.includes('멈출 대화'))).toBe(false)
      expect((await chatOf(app, dropped)).state).toBe('stopped')
    } finally { vi.useRealTimers(); await app.close() }
  }, 40_000)

  it('쓰기가 이어지는 서버는 쉬는 것으로 보지 않아 고른 간격 안에는 저절로 다시 시작하지 않는다. 쓰기가 멈추면 간격과 상관없이 다시 시작한다', async () => {
    const repo = preparedRepo()
    const calls: string[] = []
    // 미룬 까닭과 다시 켠 때는 서비스 로그에 남는다 (12/5 사용자 결정, restartLog.ts): 같은 까닭은 한 번만
    const logged: string[] = []
    vi.spyOn(console, 'log').mockImplementation((l: unknown) => { if (String(l).includes('app restart:')) logged.push(String(l)) })
    const app = buildApp({ configDir: path.join(tmp, 'config'), appRepo: { ...repo, steps: stepsOf(calls) }, appAutoUpdate: { everyMs: 300, idleMs: 500, busyGapMs: 45 * 60_000 } })
    await app.ready()
    const write = () => app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { minutes: 30 } })
    const timer = setInterval(() => void write(), 100)
    try {
      expect((await write()).statusCode).toBe(200)
      // 정한 시간이 아니라 미룬 기록을 기다린다: 바쁜 컴퓨터에서는 2초 안에 확인이 한 번도 돌지 않을 수 있다
      await until(() => expect(logged.some((l) => l.includes('미룸 (자동 업데이트) — 쓰는 중'))).toBe(true))
      await new Promise((r) => setTimeout(r, 1_000))
      expect(calls).toEqual([])
      // 쓰기가 멈추면 다시 시작한다
      clearInterval(timer)
      await until(() => expect(calls).toContain('restart'), { timeout: 10_000, interval: 100 })
      expect(logged.filter((l) => l.includes('미룸 (자동 업데이트) — 쓰는 중'))).toHaveLength(1)
      expect(logged.at(-1)).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d app restart: 다시 시작 — 자동 업데이트가 쉬는 때 \(\w{8} → \w{8}\)$/)
    } finally { clearInterval(timer); await app.close() }
  }, 20_000)
})

// 12/2 사용자 결정 A1 「일할 때는 30–60분에 한 번만 받기」: PR이 30분쯤 간격으로 합쳐지면 다시 켜기가 그만큼 잦았다
describe('일하는 대화가 있을 때 저절로 다시 켜기의 최소 간격 (busyGapMs)', () => {
  const GAP = 60_000
  it('일하는 대화가 있으면 켜진 뒤 간격 안에서는 기다림을 시작하지 않고(줄도 세우지 않음), 간격이 지나면 지금처럼 기다림을 시작한다. 사용자가 누른 「지금 다시 시작」은 바로 한다', async () => {
    const repo = preparedRepo()
    const calls: string[] = [], seen: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const booted = Date.now()
    const app = buildApp({ configDir: path.join(tmp, 'config'), appRepo: { ...repo, steps: stepsOf(calls) }, appAutoUpdate: { everyMs: 300, idleMs: 0, busyGapMs: GAP }, agentApp: sampleAppWork(path.join(tmp, 'wt')), agentRunner: runnerOf(seen, gate) })
    try {
      await openCentral(app)
      const long = await newChat(app, '오래 걸리는 일')
      await until(async () => expect((await chatOf(app, long)).state).toBe('running'))
      // 간격 안: 화면의 쉴 때 다시 시작은 미룬다고 알리고, 서버의 자동 업데이트도 기다림을 시작하지 않는다
      const asked = await app.inject({ method: 'POST', url: '/api/app/restart' })
      expect(asked.statusCode).toBe(409)
      expect(asked.json().error).toContain('뒤에 다시 시작합니다')
      await new Promise((r) => setTimeout(r, 1_500))
      expect((await app.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingAgents).toBeUndefined()
      expect((await chatOf(app, await autoChat(app, '간격 안에 중앙이 연 대화'))).state).not.toBe('queued')
      expect(calls).toEqual([])
      // 간격이 지나면: 서버의 자동 업데이트가 지금처럼 기다림을 시작한다 (도는 차례가 있어 아직 다시 켜지 않음)
      vi.spyOn(Date, 'now').mockReturnValue(booted + GAP + 1000)
      await until(async () => expect((await app.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingAgents).toBe(1), { timeout: 10_000, interval: 100 })
      expect(calls).toEqual([])
      vi.restoreAllMocks()
      // 사용자가 누른 「지금 다시 시작」은 간격 · 대화를 기다리지 않는다 (자동 업데이트가 마침 확인하는 중이면 그 틈만 지나고)
      await until(async () => expect((await app.inject({ method: 'POST', url: '/api/app/restart', payload: { force: true } })).statusCode).toBe(200))
      expect(calls).toEqual(['restart'])
    } finally { release(); await app.close() }
  }, 30_000)

  it('앱 터미널에서 명령이 도는 동안은 저절로 다시 시작하지 않는다. 사용자가 누르면 기다리지 않는다', async () => {
    const repo = preparedRepo(), calls: string[] = []
    shells.busy = 1
    const app = buildApp({ configDir: path.join(tmp, 'config'), appRepo: { ...repo, steps: stepsOf(calls) }, appAutoUpdate: { everyMs: 200, idleMs: 0 } })
    try {
      await app.ready()
      // 자동 업데이트가 마침 확인하는 중이면 「업데이트 중입니다」로 미룬다: 그 틈이 지나면 터미널 때문에 미룬다
      await until(async () => {
        const r = await app.inject({ method: 'POST', url: '/api/app/restart', payload: { idle: true } })
        expect(r.statusCode).toBe(409)
        expect(r.json().error).toContain('앱 터미널에서 도는 명령 1개')
      })
      await new Promise((ok) => setTimeout(ok, 1500))
      expect(calls).toEqual([])
      await until(async () => expect((await app.inject({ method: 'POST', url: '/api/app/restart', payload: { force: true } })).statusCode).toBe(200))
      expect(calls).toEqual(['restart'])
    } finally { await app.close() }
  }, 30_000)

  it('간격 안에 일하는 대화가 있을 때 사용자가 「업데이트」를 누르면, 기다림이 취소되지 않고 대화가 끝난 뒤 다시 시작한다', async () => {
    const repo = preparedRepo(), calls: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const app = buildApp({ configDir: path.join(tmp, 'config'), appRepo: { ...repo, steps: stepsOf(calls) }, appAutoUpdate: { everyMs: 60 * 60_000, idleMs: 60 * 60_000, busyGapMs: 60 * 60_000 }, agentApp: sampleAppWork(path.join(tmp, 'wt')), agentRunner: runnerOf([], gate) })
    const waitingNow = async () => (await app.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingAgents
    try {
      const long = await newChat(app, '오래 걸리는 일')
      await until(async () => expect((await chatOf(app, long)).state).toBe('running'))
      const r = await app.inject({ method: 'POST', url: '/api/app/update' })
      expect(r.statusCode, r.body).toBe(200)
      expect(await waitingNow()).toBe(1)
      await new Promise((ok) => setTimeout(ok, 12_000))
      expect(await waitingNow()).toBe(1)
      release()
      await until(() => expect(calls).toEqual(['restart']), { timeout: 30_000, interval: 200 })
    } finally { release(); await app.close() }
  }, 60_000)

  it('간격 안이라도 사용자가 누르면 바로 다시 시작하고, 일하는 대화가 없으면 쉴 때 다시 시작도 지금처럼 바로 한다', async () => {
    const repo = preparedRepo()
    const calls: string[] = [], seen: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const app = buildApp({ configDir: path.join(tmp, 'config'), appRepo: { ...repo, steps: stepsOf(calls) }, appAutoUpdate: { everyMs: 60 * 60_000, idleMs: 60 * 60_000, busyGapMs: GAP }, agentApp: sampleAppWork(path.join(tmp, 'wt')), agentRunner: runnerOf(seen, gate) })
    try {
      // 일하는 대화가 없다: 간격 안이어도 쉴 때 다시 시작이 바로 된다
      expect((await app.inject({ method: 'POST', url: '/api/app/restart' })).statusCode).toBe(200)
      expect(calls).toEqual(['restart'])
    } finally { release(); await app.close() }
    const calls2: string[] = []
    const app2 = buildApp({ configDir: path.join(tmp, 'config2'), appRepo: { ...repo, steps: stepsOf(calls2) }, appAutoUpdate: { everyMs: 60 * 60_000, idleMs: 60 * 60_000, busyGapMs: GAP }, agentApp: sampleAppWork(path.join(tmp, 'wt2')), agentRunner: runnerOf([], new Promise(() => {})) })
    try {
      const long = await newChat(app2, '오래 걸리는 일')
      await until(async () => expect((await chatOf(app2, long)).state).toBe('running'))
      expect((await app2.inject({ method: 'POST', url: '/api/app/restart', payload: { force: true } })).statusCode).toBe(200)
      expect(calls2).toEqual(['restart'])
    } finally { await app2.close() }
  }, 30_000)
})

describe('사용자가 고른 간격 (설정 › 동기화 restart, 명세 162 C18)', () => {
  const HOUR = 60 * 60_000
  const open = (repo: ReturnType<typeof preparedRepo>, calls: string[], auto = { everyMs: HOUR, idleMs: HOUR }, gate = new Promise<void>(() => {})) =>
    buildApp({ configDir: path.join(tmp, 'config'), appRepo: { ...repo, steps: stepsOf(calls) }, appAutoUpdate: { ...auto, busyGapMs: 45 * 60_000 }, agentApp: sampleAppWork(path.join(tmp, 'wt')), agentRunner: runnerOf([], gate) })
  const pick = async (a: App, restart: number | string) => expect((await a.inject({ method: 'PUT', url: '/api/settings/sync', headers: { 'x-rw-screen': '1' }, payload: { restart } })).json().restart).toBe(restart)
  const ask = (a: App, idle: boolean) => a.inject({ method: 'POST', url: '/api/app/restart', payload: { idle } })

  it('쓰는 중이면 고른 간격이 지나야 다시 켜고, 바꾼 값은 바로 듣는다. 쉬면 간격과 상관없이 바로 켠다', async () => {
    const repo = preparedRepo(), calls: string[] = [], app = open(repo, calls), booted = Date.now()
    try {
      const clock = vi.spyOn(Date, 'now')
      expect((await ask(app, false)).statusCode).toBe(409)
      await pick(app, 1800)
      clock.mockReturnValue(booted + 29 * 60_000)
      expect((await ask(app, false)).statusCode).toBe(409)
      await pick(app, 'idle')
      clock.mockReturnValue(booted + 24 * HOUR)
      const no = await ask(app, false)
      expect(no.statusCode).toBe(409)
      expect(no.json().error).toContain('쓰지 않고')
      expect(calls).toEqual([])
      expect((await ask(app, true)).statusCode).toBe(200)
      expect(calls).toEqual(['restart'])
    } finally { await app.close() }
  }, 30_000)

  // 2027-01-02 피드백: 몇 시간 미뤄져도 버전 줄은 「곧 다시 켜진다」고만 했다
  it('에이전트가 받는 버전 줄은 지금 미루는 까닭을 적고, 간격을 바꾸면 바로 따라 바뀐다', async () => {
    const repo = preparedRepo(), calls: string[] = [], app = open(repo, calls), booted = Date.now()
    const line = async () => (await app.inject({ method: 'GET', url: '/api/app/version' })).json().version.line as string
    try {
      await app.ready()
      expect(await line()).toMatch(/put off: while the app is in use or agents work, it restarts only after \d{4}-\d\d-\d\d \d\d:\d\d /)
      shells.busy = 1
      expect(await line()).toMatch(/only after .*; a command is running in the app terminal/)
      shells.busy = 0
      await pick(app, 'idle')
      expect(await line()).toContain('only when the app is not in use')
      // 간격이 지났고 창이 열려 있으면 창이 때를 정한다
      await pick(app, 1800)
      vi.spyOn(Date, 'now').mockReturnValue(booted + 31 * 60_000)
      expect(await line()).toContain('restarts into it shortly')
      const ws = await app.injectWS('/api/events', { headers: { host: '127.0.0.1:5174' } })
      try { await until(async () => expect(await line()).toContain('an app window is open')) } finally { ws.terminate() }
      expect(calls).toEqual([])
    } finally { await app.close() }
  }, 30_000)

  it('「준비되면 바로」는 쓰는 중에도 바로 켠다', async () => {
    const repo = preparedRepo(), calls: string[] = [], app = open(repo, calls)
    try {
      await pick(app, 0)
      expect((await ask(app, false)).statusCode).toBe(200)
      expect(calls).toEqual(['restart'])
    } finally { await app.close() }
  }, 30_000)

  it('창이 없어도 「쉴 때만」이면 일하는 대화가 있는 동안 기다림을 시작하지 않고, 기다리는 중에 고르면 기다림을 끝낸다', async () => {
    const repo = preparedRepo(), calls: string[] = []
    let release!: () => void
    const app = open(repo, calls, { everyMs: 300, idleMs: 0 }, new Promise<void>((r) => { release = r }))
    const waiting = async () => (await app.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingAgents
    try {
      await pick(app, 'idle')
      const id = await newChat(app, '오래 걸리는 일')
      await until(async () => expect((await chatOf(app, id)).state).toBe('running'))
      await new Promise((r) => setTimeout(r, 1_500))
      expect(await waiting()).toBeUndefined()
      await pick(app, 0)
      await until(async () => expect(await waiting()).toBe(1))
      await pick(app, 'idle')
      await until(async () => expect(await waiting()).toBeUndefined(), { timeout: 15_000 })
      expect(calls).toEqual([])
      release()
      await until(() => expect(calls).toEqual(['restart']), { timeout: 15_000 })
    } finally { release(); await app.close() }
  }, 60_000)
})
