// 셸은 화면이 떠나도 남고 다시 찾을 수 있다 (12/27 피드백). 셸은 흉내다: 가상 터미널을 막는 곳에서도 돈다
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { buildApp } from './app.js'
import { sampleAppWork } from './appWorktree.js'
import { foreground, sshHost, TermBack } from './terminal.js'
import * as kit from './testkit.js'
import { quietRunner, repo, tmp, useSampleApp } from './testkit.js'

type Fake = { out(d: string): void; killed: boolean; typed: string[]; process: string }
const made = vi.hoisted(() => [] as Fake[])
const hosts = vi.hoisted(() => [] as string[])
vi.mock('./terminal.js', async (load) => {
  const fake = () => {
    let data = (_: string) => {}
    let exit = (_: { exitCode: number }) => {}
    const f: Fake = { out: (d) => data(d), killed: false, typed: [], process: '-zsh' }
    made.push(f)
    return { shell: '/bin/zsh', proc: {
      get process() { return f.process },
      onData: (g: typeof data) => { data = g }, onExit: (g: typeof exit) => { exit = g },
      write: (d: string) => { f.typed.push(d) }, resize: () => {}, kill: () => { f.killed = true; exit({ exitCode: 0 }) },
    } }
  }
  return { ...await load<typeof import('./terminal.js')>(), loadPty: async () => ({}), openShell: fake, openSsh: (_: unknown, to: { host: string; login?: string }) => { hosts.push(`${to.login}@${to.host}`); return fake() } }
})
useSampleApp()

type Msg = { t: string; id?: string; back?: string; d?: string; message?: string }
const host = { host: '127.0.0.1:5174' }
const sockets: WebSocket[] = []
let port = 0
let app: ReturnType<typeof buildApp>
const listen = async () => {
  if (!app.server.listening) await app.listen({ host: '127.0.0.1', port: 0 })
  const addr = app.server.address()
  port = typeof addr === 'object' && addr ? addr.port : 0
}
beforeEach(async () => {
  app = kit.app
  for (const s of await shells()) await app.inject({ method: 'DELETE', url: `/api/terminal/shells/${s.id}`, headers: host })
  made.length = 0
  await listen()
})
afterEach(() => { for (const s of sockets.splice(0)) s.close() })

async function open(query: string) {
  const got: Msg[] = []
  const ws = new WebSocket(`ws://127.0.0.1:${port}/api/terminal/ws?${query}`)
  sockets.push(ws)
  ws.onmessage = (e) => got.push(JSON.parse(String(e.data)) as Msg)
  await expect.poll(() => got.length, { timeout: 10_000 }).toBeGreaterThan(0)
  return { ws, got, first: got[0]! }
}
const leave = async (ws: WebSocket) => { ws.close(); await expect.poll(() => ws.readyState).toBe(WebSocket.CLOSED) }
const shells = async () => (await app.inject({ url: '/api/terminal/shells', headers: host })).json().shells as { id: string; busy: boolean; process: string }[]

describe('셸을 살려 두기', () => {
  it('화면이 떠나도 셸은 돌고, 다시 열면 같은 셸에 그동안의 출력과 함께 이어진다', async () => {
    const a = await open('rid=sample-research')
    made[0]!.out('before\r\n')
    await leave(a.ws)
    made[0]!.out('while away\r\n')
    expect(made[0]!.killed).toBe(false)
    const b = await open('rid=sample-research')
    expect(b.first).toMatchObject({ t: 'start', id: a.first.id, back: 'before\r\nwhile away\r\n' })
    expect(made).toHaveLength(1)
    b.ws.send(JSON.stringify({ t: 'in', d: 'ls\r' }))
    await expect.poll(() => made[0]!.typed).toEqual(['ls\r'])
    made[0]!.out('after')
    await expect.poll(() => b.got.at(-1)).toEqual({ t: 'out', d: 'after' })
  })

  it('앱이 넣은 명령으로 클라우드 대화가 열리면 그 대화가 일하는 중으로 바뀐다 (명세 154)', async () => {
    const work = sampleAppWork(path.join(tmp, 'config-cloud', 'wt'))
    app = buildApp({ configDir: path.join(tmp, 'config-cloud'), sandbox: true, agentRunner: quietRunner, agentApp: { ...work, open: async (id, _ask, then) => then(await work.prepare(id)) } })
    onTestFinished(async () => { await app.close(); app = kit.app })
    await listen()
    const made0 = await app.inject({ method: 'POST', url: '/api/agent-chats', headers: { ...host, 'x-rw-screen': '1' }, payload: { rid: '_app', text: '고쳐 줘', cloud: 'claude' } })
    expect(made0.statusCode, made0.body).toBe(200)
    const { id } = made0.json().chat, chat = async () => (await app.inject({ url: `/api/agent-chats/${id}`, headers: host })).json().chat
    expect((await chat()).cloud.state).toBe('enter')
    const { command } = (await app.inject({ url: `/api/agent-chats/${id}/cloud-send`, headers: host })).json()
    const a = await open('rid=_app')
    a.ws.send(JSON.stringify({ t: 'in', d: command }))
    await expect.poll(() => made.at(-1)!.typed).toEqual([command])
    // 되비친 명령과, 표시 없이 나온 주소(사용자가 직접 연 대화)는 이 대화의 것이 아니다
    made.at(-1)!.out(`${command}\r\nView: https://claude.ai/code/session_0Other234567890?from=cli&m=0\r\n`)
    expect((await chat()).cloud.state).toBe('enter')
    made.at(-1)!.out(`\u001b]7154;${id}\u0007View: https://claude.ai/code/session_01Abc234567890?from=cli&m=0\r\n\u001b]7154;\u0007`)
    expect((await chat()).cloud).toMatchObject({ state: 'working', url: 'https://claude.ai/code/session_01Abc234567890' })
  })

  it('다른 프로젝트의 셸에는 저절로 잇지 않고, 목록에서 고르면 잇는다. 새 터미널은 따로 연다', async () => {
    const a = await open('rid=sample-research')
    const other = await open('rid=_central')
    expect(other.first.id).not.toBe(a.first.id)
    const fresh = await open('rid=sample-research&open=new')
    expect(made).toHaveLength(3)
    made[0]!.process = '/usr/bin/python3'
    expect(await shells()).toMatchObject([{ id: a.first.id, process: 'python3', busy: true }, { id: other.first.id, process: 'zsh', busy: false }, { id: fresh.first.id }])
    // 고른 셸이 마지막에 본 것이 되어, 다음에 그 프로젝트로 열면 그것에 이어진다
    expect((await open(`rid=_central&open=${a.first.id}`)).first.id).toBe(a.first.id)
    expect((await open('rid=sample-research')).first.id).toBe(a.first.id)
  })

  it('끝내기는 이 컴퓨터의 화면만 하고, 끝낸 셸은 목록에서 빠지고 보던 화면에 알린다', async () => {
    const a = await open('rid=sample-research')
    const url = `/api/terminal/shells/${a.first.id}`
    expect((await app.inject({ method: 'DELETE', url, headers: { ...host, 'x-rw-agent': 'claude' } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'DELETE', url, headers: host, remoteAddress: '100.64.0.2' })).statusCode).toBe(403)
    expect((await app.inject({ url: '/api/terminal/shells', headers: host, remoteAddress: '100.64.0.2' })).statusCode).toBe(403)
    expect(made[0]!.killed).toBe(false)
    expect((await app.inject({ method: 'DELETE', url, headers: host })).json()).toEqual({ shells: [] })
    await expect.poll(() => a.got.at(-1)?.t).toBe('exit')
    expect((await open('rid=sample-research')).first.id).not.toBe(a.first.id)
  })

  it('여덟 개가 차면 새로 열지 않고 끝낼 것을 고르라고 알리지만, 열린 것에는 이어진다', async () => {
    const all = await Promise.all(Array.from({ length: 8 }, () => open('rid=sample-research&open=new')))
    expect((await open('rid=sample-research&open=new')).first).toMatchObject({ t: 'error' })
    expect((await open(`open=${all[0]!.first.id}`)).first).toMatchObject({ t: 'start', id: all[0]!.first.id })
  })
})

describe('다른 기기의 터미널 (ssh)', () => {
  it('아는 기기만 ssh로 열고, 출력은 기기 이름과 함께 그 프로젝트의 에이전트가 읽는다', async () => {
    // 예제 모드의 앱에는 지어낸 다른 기기가 있다 (routes/devices.ts의 sampleDevices)
    const own = { app, port }
    app = buildApp({ configDir: path.join(tmp, 'config-devices'), sandbox: true, agentRunner: quietRunner })
    onTestFinished(async () => { await app.close(); ({ app, port } = own) })
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
    await listen()
    const far = await open('rid=sample-research&open=new&device=laptop')
    expect(far.first).toMatchObject({ t: 'start', device: 'MacBook Pro' })
    expect(hosts).toEqual(['researcher@laptop.local'])
    made[0]!.out('far output\r\n')
    expect(await shells()).toMatchObject([{ device: 'MacBook Pro' }])
    expect((await open('open=new&device=-oProxyCommand=x')).first).toMatchObject({ t: 'error' })
    expect((await open('open=new&device=studio')).first).toMatchObject({ t: 'error' }) // 이 컴퓨터
    expect(made).toHaveLength(1)
    const chat = (await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: 'sample-research', text: '시험', scope: { kind: 'project' }, mode: 'plan' } })).json().chat.id as string
    const read = (await app.inject({ url: `/api/agent-chats/${chat}/terminal-read`, headers: host })).json()
    expect(read).toMatchObject({ ok: true, text: 'far output', from: 'MacBook Pro (ssh)' })
    await expect.poll(async () => (await app.inject({ url: `/api/agent-chats/${chat}` })).json().chat.state, { timeout: 10_000 }).not.toMatch(/running|queued/)
  })

  it('주소: 서버는 그 주소, 다른 기기는 같은 tailnet의 이름, 서버가 없으면 .local', () => {
    const server = { machine: 'Studio', url: 'https://studio-1.tail0000.ts.net' }
    expect(sshHost('Studio', server)).toBe('studio-1.tail0000.ts.net')
    expect(sshHost('My-Laptop', server)).toBe('my-laptop.tail0000.ts.net')
    expect(sshHost('My-Laptop.local', null)).toBe('my-laptop.local')
    expect(sshHost('-oProxyCommand=x', null)).toBeNull()
  })
})

it('지난 출력은 끝부분만, 줄이 바뀐 곳부터 남긴다', () => {
  const b = new TermBack(10)
  b.add('aaaa\nbbbb\n')
  expect(b.text()).toBe('aaaa\nbbbb\n')
  b.add('cccc\n')
  expect(b.text()).toBe('cccc\n')
})

it('앞에서 도는 것이 셸이면 쉬는 중이다', () => {
  expect(foreground('-zsh', '/bin/zsh')).toEqual({ process: 'zsh', busy: false })
  expect(foreground(undefined, '/bin/zsh')).toEqual({ process: 'zsh', busy: false })
  expect(foreground('node', '/bin/zsh')).toEqual({ process: 'node', busy: true })
})
