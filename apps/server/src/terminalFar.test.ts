// 서버에서 도는 대화가 다른 맥에서 연 터미널을 읽는다 (12/31 피드백 22:11). 앱 둘을 실제 연결로 잇고, 셸만 흉내다
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import WebSocket from 'ws'
import type { TerminalAsk } from '@rw/core/contract/terminal'
import { buildApp } from './app.js'
import { machineName } from './backup.js'
import { writeServerConfig } from './deviceServer.js'
import { FarTerminals } from './terminalFar.js'
import { app as plain, quietRunner, repo, tmp, useSampleApp } from './testkit.js'
import { passedPassword } from './testPassword.js'

let output = ''
/** 마지막에 연 셸이 글을 낸다 */
let say = (_: string) => {}
vi.mock('./terminal.js', async (load) => ({
  ...await load<typeof import('./terminal.js')>(),
  loadPty: async () => ({}),
  openShell: () => ({ shell: 'sh', proc: { process: 'sh', onData: (f: (d: string) => void) => { say = f; f(output) }, onExit: () => {}, write: () => {}, resize: () => {}, kill: () => {} } }),
}))
useSampleApp()

const HOST = { host: '127.0.0.1:5174' }
const portOf = (a: typeof plain): number => { const x = a.server.address(); return typeof x === 'object' && x ? x.port : 0 }

describe('다른 맥에서 연 터미널', () => {
  let server: typeof plain, laptop: typeof plain, chat = '', secret = ''
  /** 맥북의 답이 서버에 닿기까지 늦추는 시간 (ms) */
  let answerDelay = 0
  const sockets: WebSocket[] = []
  const read = async (a = server) => (await a.inject({ url: `/api/agent-chats/${chat}/terminal-read`, headers: HOST })).json()
  const open = async (a: typeof plain, out: string) => {
    output = out
    const got: string[] = []
    const ws = new WebSocket(`ws://127.0.0.1:${portOf(a)}/api/terminal/ws?rid=sample-research&open=new`)
    sockets.push(ws)
    ws.on('message', (d) => got.push(String(d)))
    await expect.poll(() => got.length, { timeout: 10_000 }).toBeGreaterThan(1)
    return ws
  }

  beforeAll(async () => {
    const at = (name: string) => path.join(tmp, name)
    // 두 컴퓨터가 같은 개인 저장소의 server.yaml을 받은 상태. 한 프로세스라 이름이 같아, 서버 쪽 사본에만 이 컴퓨터의 이름을 적는다
    secret = writeServerConfig(at('laptop-backup'), { machine: 'studio', url: 'https://studio.test' }).secret
    fs.cpSync(at('laptop-backup'), at('server-backup'), { recursive: true })
    const file = path.join(at('server-backup'), '_settings/server.yaml')
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('machine: studio', `machine: ${machineName()}`))
    server = buildApp({ configDir: at('server-config'), appPassword: passedPassword(at('server-config')), backup: { dir: at('server-backup'), remote: null }, agentRunner: quietRunner })
    expect((await server.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
    await server.listen({ host: '127.0.0.1', port: 0 })
    const near = (url: string) => url.replace(/^(http|ws)s:\/\/studio\.test/, `$1://127.0.0.1:${portOf(server)}`)
    laptop = buildApp({
      configDir: at('laptop-config'), appPassword: passedPassword(at('laptop-config')), backup: { dir: at('laptop-backup'), remote: null }, agentRunner: quietRunner,
      chatPlace: { firstConnect: 0, fetch: async (u, i) => { if (String(u).endsWith('/api/devices/terminal')) await new Promise((r) => { setTimeout(r, answerDelay) }); return fetch(near(String(u)), i) }, socket: (u, headers) => new WebSocket(near(u), { headers }) },
    })
    await laptop.listen({ host: '127.0.0.1', port: 0 })
    await vi.waitFor(async () => expect((await laptop.inject({ url: '/api/chat-place' })).json().live).toBe(true), { timeout: 10_000 })
    const made = await server.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: 'sample-research', text: '시험', scope: { kind: 'project' }, mode: 'plan' } })
    chat = made.json().chat.id
  })
  afterAll(async () => {
    await vi.waitFor(async () => expect((await server.inject({ url: `/api/agent-chats/${chat}` })).json().chat.state).not.toMatch(/running|queued/), { timeout: 10_000 })
    for (const s of sockets) s.close()
    await laptop.close()
    await server.close()
  })

  it('없으면 까닭을, 맥북에서 열면 그 출력을 가려서 주고 컴퓨터 이름을 남긴다. 끄면 보내지 않고, 마지막에 쓴 터미널을 고른다', async () => {
    expect(await read()).toMatchObject({ ok: false, reason: expect.stringContaining('이어진 다른 컴퓨터') })

    const far = await open(laptop, 'laptop build ok\r\ntoken=abc123def456ghi\r\n')
    const got = await read()
    expect(got).toMatchObject({ ok: true, lines: 2, masked: 1, from: machineName() })
    expect(got.text).toContain('laptop build ok')
    expect(got.text).not.toContain('abc123def456ghi')
    const items = (await server.inject({ url: `/api/agent-chats/${chat}` })).json().chat.items as { summary?: string }[]
    expect(items.some((i) => i.summary?.includes(`· ${machineName()} · 가린 줄 1`))).toBe(true)

    // 터미널을 연 맥의 설정이 끔이면 그 맥이 보내지 않는다
    const set = (on: boolean) => laptop.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { terminalOff: { project: !on } } })
    expect((await set(false)).statusCode).toBe(200)
    expect(await read()).toMatchObject({ ok: false, text: '', reason: expect.stringContaining('꺼져') })
    await set(true)

    // 서버에서도 열었으면 마지막에 연 것, 맥북에서 다시 치면 맥북의 것
    const near = await open(server, 'server shell\r\n')
    expect(await read()).toMatchObject({ ok: true, text: 'server shell' })
    expect((await read()).from).toBeUndefined()
    await new Promise((r) => { setTimeout(r, 20) })
    far.send(JSON.stringify({ t: 'in', d: 'x' }))
    await expect.poll(async () => (await read()).from, { timeout: 5_000 }).toBe(machineName())

    // 그 뒤 서버에서 다시 쳤으면, 맥북의 답이 늦게 와도 서버의 것이다: 기다린 시간을 서버 터미널이 쉰 시간으로 세지 않는다
    await new Promise((r) => { setTimeout(r, 50) })
    near.send(JSON.stringify({ t: 'in', d: 'x' }))
    answerDelay = 500
    try { expect(await read()).toMatchObject({ ok: true, text: 'server shell' }) } finally { answerDelay = 0 }
  })

  it('맥북의 터미널에서 대화가 넣은 명령이 끝나면 서버의 그 대화가 결과를 받는다. 기기 열쇠 없이는 받지 않는다 (1/1 피드백 13:38)', async () => {
    const ws = await open(laptop, '% ')
    const got: { t: string; state?: string; why?: string }[] = []
    ws.on('message', (d) => got.push(JSON.parse(String(d))))
    ws.send(JSON.stringify({ t: 'run', chat, rid: 'sample-research' }))
    ws.send(JSON.stringify({ t: 'in', d: 'push\r' }))
    await expect.poll(() => got.some((m) => m.state === 'wait')).toBe(true)
    await new Promise((r) => { setTimeout(r, 50) })
    say('push\r\nfailed token=abc123def456ghi\r\n% ')
    await expect.poll(() => got.find((m) => m.state === 'sent' || m.state === 'failed'), { timeout: 10_000 }).toMatchObject({ state: 'sent' })
    const items = (await server.inject({ url: `/api/agent-chats/${chat}` })).json().chat.items as { kind: string; auto?: boolean; text?: string; attach?: { text: string }[] }[]
    const told = items.find((i) => i.kind === 'user' && i.auto)
    expect(told?.text).toContain(`2줄 읽음 · ${machineName()} · 가린 줄 1`)
    expect(told?.attach?.[0]?.text).toContain('% push\nfailed')
    expect(JSON.stringify(items)).not.toContain('abc123def456ghi')
    const post = (headers: Record<string, string>) => server.inject({ method: 'POST', url: `/api/agent-chats/${chat}/terminal-done`, headers, payload: { lines: ['fake'], total: 1, masked: 0 } })
    expect((await post(HOST)).statusCode).toBe(403)
    expect((await post({ ...HOST, 'x-rw-device-key': 'wrong' })).statusCode).toBe(409) // 계약 번호를 보는 문지기가 먼저 막는다
    expect(JSON.stringify((await server.inject({ url: `/api/agent-chats/${chat}` })).json().chat.items)).not.toContain('fake')
  })

  it('기기 열쇠가 없거나 틀린 답은 받지 않고, 묻지 않은 답은 버린다', async () => {
    const post = (headers: Record<string, string>) => server.inject({ method: 'POST', url: '/api/devices/terminal', headers, payload: { ask: 'none', machine: 'x', lines: ['fake'] } })
    expect((await post({})).statusCode).toBe(403)
    expect((await post({ 'x-rw-device-key': 'wrong' })).statusCode).toBe(403)
    expect((await post({ 'x-rw-device-key': secret })).json()).toEqual({ ok: true })
    // 맥북은 서버가 아니라 받지 않는다
    expect((await laptop.inject({ method: 'POST', url: '/api/devices/terminal', headers: { 'x-rw-device-key': secret }, payload: { ask: 'none', machine: 'x' } })).statusCode).toBe(403)
  })
})

describe('묻고 기다리기 (FarTerminals)', () => {
  const share = (ask: string, machine: string) => ({ ask, machine, masked: 0, idle: 0 })
  it('이어진 컴퓨터가 없으면 바로 끝나고, 답하지 않는 컴퓨터는 정한 시간만 기다린다', async () => {
    const far = new FarTerminals(30)
    expect(await far.ask('p', 10, () => 0)).toEqual({ asked: 0, got: [] })
    let sent: TerminalAsk | undefined
    const wait = far.ask('p', 10, (m) => { sent = m; return 2 })
    far.take(share('other', 'b'))
    far.take(share(sent!.ask, 'a'))
    expect(await wait).toMatchObject({ asked: 2, got: [{ machine: 'a' }] })
  })
})
