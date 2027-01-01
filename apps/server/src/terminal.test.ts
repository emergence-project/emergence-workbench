// 터미널: 이 컴퓨터의 화면에서만 셸을 열고, 폰 · 다른 기기 · 프록시를 거친 요청은 막는다
import { busyShells } from './routes/terminal.js'
import os from 'node:os'
import { describe, expect, it } from 'vitest'
import { sameComputer } from './hostGuard.js'
import { folderFor, shellEnv, shellOf, startDir, TermLog } from './terminal.js'
import { app, repo, useSampleApp } from './testkit.js'
import { canPty } from './testEnv.js'

const pty = await canPty()

describe('sameComputer', () => {
  const local = { host: '127.0.0.1:5174' }
  it('이 컴퓨터의 주소와 연결만 받는다', () => {
    expect(sameComputer({ headers: local, remoteAddress: '127.0.0.1' })).toBe(true)
    expect(sameComputer({ headers: { host: 'localhost:5173' }, remoteAddress: '::1' })).toBe(true)
    expect(sameComputer({ headers: { host: '[::1]:5174' }, remoteAddress: '::ffff:127.0.0.1' })).toBe(true)
  })
  it('다른 기기의 이름 · 다른 연결 · 프록시 머리는 막는다', () => {
    expect(sameComputer({ headers: { host: 'my-mac.tail1234.ts.net' }, remoteAddress: '127.0.0.1' })).toBe(false)
    expect(sameComputer({ headers: local, remoteAddress: '100.64.0.2' })).toBe(false)
    expect(sameComputer({ headers: { ...local, 'tailscale-user-login': 'me@example.com' }, remoteAddress: '127.0.0.1' })).toBe(false)
    expect(sameComputer({ headers: { ...local, 'x-forwarded-for': '100.64.0.2' }, remoteAddress: '127.0.0.1' })).toBe(false)
    expect(sameComputer({ headers: {}, remoteAddress: '127.0.0.1' })).toBe(false)
  })
})

describe('셸 준비', () => {
  it('앱 서버의 RW_ 환경은 넘기지 않는다', () => {
    const env = shellEnv({ PATH: '/bin', RW_APP_KEY: 'secret' })
    expect(env).toMatchObject({ PATH: '/bin', TERM: 'xterm-256color' })
    expect(env.RW_APP_KEY).toBeUndefined()
  })
  it('맥은 로그인 셸, 윈도는 PowerShell', () => {
    expect(shellOf({}, 'darwin')).toEqual({ file: '/bin/zsh', args: ['-l'] })
    expect(shellOf({ SHELL: '/bin/bash' }, 'linux')).toEqual({ file: '/bin/bash', args: ['-l'] })
    expect(shellOf({}, 'win32').file).toBe('powershell.exe')
  })
  it('없는 폴더면 홈에서 연다', () => {
    expect(startDir('/no/such/folder')).toBe(os.homedir())
    expect(startDir(null)).toBe(os.homedir())
  })
  it('중앙 · 앱 고치기는 앱 저장소, 연구는 그 저장소, 모르면 null(홈)', () => {
    const where = { appRoot: '/app', repoPath: (rid: string) => { if (rid !== 'r1') throw new Error('없음'); return '/repos/r1' } }
    expect(folderFor('_central', where)).toBe('/app')
    expect(folderFor('_app', where)).toBe('/app')
    expect(folderFor('r1', where)).toBe('/repos/r1')
    expect(folderFor('nope', where)).toBeNull()
    expect(folderFor(undefined, where)).toBeNull()
    expect(folderFor('_central', { repoPath: where.repoPath })).toBeNull()
  })
})

describe('터미널 최근 출력 (TermLog)', () => {
  it('색 · 커서 글을 지우고, 줄을 잇고, 진행 표시(\\r)는 마지막만, 오래된 줄은 버린다', () => {
    const log = new TermLog(3)
    log.add('\u001b[32mok\u001b[0m one\r\npart')
    log.add('ial\r\n10%\r50%\r100%\n')
    expect(log.tail(10)).toEqual(['ok one', 'partial', '100%'])
    log.add('four\n')
    expect(log.tail(10)).toEqual(['partial', '100%', 'four'])
    expect(log.tail(1)).toEqual(['four'])
  })
})

describe('터미널 API', () => {
  useSampleApp()
  const host = { host: '127.0.0.1:5174' }

  it('이 컴퓨터의 화면이면 쓸 수 있고, 원격이면 까닭과 함께 끈다', async () => {
    expect((await app.inject({ url: '/api/terminal', headers: host })).json()).toEqual({ available: true })
    const viaTailscale = await app.inject({ url: '/api/terminal', headers: { ...host, 'tailscale-user-login': 'me@example.com' } })
    expect(viaTailscale.json().available).toBe(false)
    const fromPhone = await app.inject({ url: '/api/terminal', headers: host, remoteAddress: '100.64.0.2' })
    expect(fromPhone.json()).toMatchObject({ available: false, reason: expect.any(String) })
  })

  it('원격에서 온 웹소켓은 셸을 열기 전에 403으로 막는다', async () => {
    await expect(app.injectWS('/api/terminal/ws', { headers: { ...host, 'x-forwarded-for': '100.64.0.2' } })).rejects.toThrow(/403/)
  })

  it.skipIf(process.platform === 'win32' || !pty)('프로젝트 폴더에서 셸을 열고 친 글자를 돌려준다', async () => {
    await app.listen({ host: '127.0.0.1', port: 0 })
    const addr = app.server.address()
    const ws = new WebSocket(`ws://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}/api/terminal/ws?rid=sample-research`)
    const got: { t: string; d?: string; cwd?: string }[] = []
    ws.onmessage = (e) => got.push(JSON.parse(String(e.data)))
    await expect.poll(() => got.find((m) => m.t === 'start')?.cwd, { timeout: 10_000 }).toBe(repo)
    ws.send(JSON.stringify({ t: 'in', d: 'echo rw-term-$((40+2))\r' }))
    await expect.poll(() => got.filter((m) => m.t === 'out').map((m) => m.d).join(''), { timeout: 10_000 }).toContain('rw-term-42')
    // 그 프로젝트의 대화는 최근 출력을 읽고(열쇠 꼴은 가림), 대화에 읽은 기록이 남는다 (12/14 피드백 19:34 2단계)
    ws.send(JSON.stringify({ t: 'in', d: 'echo token=abc123def456ghi\r' }))
    await expect.poll(() => got.filter((m) => m.t === 'out').map((m) => m.d).join(''), { timeout: 10_000 }).toMatch(/token=abc123def456ghi\s/)
    const made = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: 'sample-research', text: '터미널 읽기 시험', scope: { kind: 'project' }, mode: 'plan' } })
    const chat = made.json().chat.id as string
    const read = (await app.inject({ url: `/api/agent-chats/${chat}/terminal-read?lines=20`, headers: host })).json()
    expect(read).toMatchObject({ ok: true })
    expect(read.text).toContain('rw-term-42')
    expect(read.text).not.toContain('abc123def456ghi')
    expect(read.masked).toBeGreaterThan(0)
    const items = (await app.inject({ url: `/api/agent-chats/${chat}` })).json().chat.items as { kind: string; tool?: string; summary?: string }[]
    expect(items.some((it) => it.kind === 'step' && it.tool === 'terminal_read' && /가린 줄/.test(it.summary ?? ''))).toBe(true)
    const remote = (await app.inject({ url: `/api/agent-chats/${chat}/terminal-read`, headers: host, remoteAddress: '100.64.0.2' })).json()
    expect(remote).toMatchObject({ ok: false, reason: expect.any(String) })
    // 설정에서 끄면 읽지 못하고, 에이전트 도구는 그 설정을 바꾸지 못한다
    expect((await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-agent': 'claude' }, payload: { terminalRead: 'off' } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { terminalRead: 'off' } })).json().terminalRead).toBe('off')
    expect((await app.inject({ url: `/api/agent-chats/${chat}/terminal-read`, headers: host })).json()).toMatchObject({ ok: false, reason: expect.stringMatching(/설정|Settings/) })
    expect((await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { terminalRead: 'on' } })).json().terminalRead).toBeUndefined()
    // 환경마다 (명세 138): 다른 환경을 끈 것은 이 대화에 듣지 않고, 이 환경을 끄면 에이전트의 종류와 상관없이 읽지 못한다
    const setOff = (terminalOff: Record<string, boolean>, headers = {}) => app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1', ...headers }, payload: { terminalOff } })
    const reads = async () => (await app.inject({ url: `/api/agent-chats/${chat}/terminal-read`, headers: host })).json().ok
    expect((await setOff({ central: true })).json()).toMatchObject({ terminalOff: ['central'], terminalRead: 'off' })
    expect(await reads()).toBe(true)
    expect((await setOff({ project: true })).json().terminalOff).toEqual(['central', 'project'])
    expect(await reads()).toBe(false)
    expect((await setOff({ project: false }, { 'x-rw-agent': 'claude' })).statusCode).toBe(403)
    expect(await reads()).toBe(false)
    // 예제 실행기가 차례를 마칠 때까지 기다린다 (시험이 끝난 뒤 대화 파일을 쓰지 않게)
    await expect.poll(async () => (await app.inject({ url: `/api/agent-chats/${chat}` })).json().chat.state, { timeout: 10_000 }).not.toMatch(/running|queued/)
    ws.close()
  })
})

it('저절로 하는 다시 시작이 기다릴 셸: 명령이 도는 것만. 12시간 조용한 명령과 다른 기기의 셸은 세지 않는다', () => {
  const now = Date.now(), one = (process: string, more = {}) => ({ shell: '/bin/zsh', heard: now, proc: { process }, ...more })
  expect(busyShells([one('-zsh')], now)).toBe(0)
  expect(busyShells([one('python3'), one('zsh')], now)).toBe(1)
  expect(busyShells([one('vim', { heard: now - 13 * 60 * 60_000 }), one('ssh', { device: 'mini' })], now)).toBe(0)
})
