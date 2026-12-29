// 서버에 묻기가 실패하는 까닭 (12/28 「지금 맥북에서 보는 중인데 왜 안닿는거지..?」): 남은 죽은 연결을 다시 쓰지 않고,
// 읽기만 한 번 더 묻고, 닿지 못함과 서버의 오류 답을 가르고, 까닭을 주소 없이 앱 이력에 남긴다
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizeAgentSettings } from '@rw/core'
import { buildApp } from './app.js'
import { AppHistory, setAppHistory } from './appHistory.js'
import { writeServerConfig, type ServerConfig } from './deviceServer.js'
import { freshFetch } from './freshFetch.js'
import { ServerRefused, ServerUnreachable, askServer, failedHow, readServerSettings } from './serverRelay.js'
import { passedPassword } from './testPassword.js'

const HOST = 'studio.example.ts.net'
const cfg: ServerConfig = { machine: 'studio', url: `https://${HOST}`, secret: 'device-secret', at: '2026-12-28T00:00:00.000Z' }
const portOf = (s: net.Server): number => { const a = s.address(); if (!a || typeof a === 'string') throw new Error('no port'); return a.port }
const listen = (s: net.Server) => new Promise<void>((r) => { s.listen(0, '127.0.0.1', () => r()) })

let dir: string
let history: AppHistory
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-reach-'))
  history = new AppHistory(dir)
  setAppHistory(history)
})
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }) })

/** 부를 때마다 다음 답을 준다. 부른 방법을 적는다 */
function answers(...list: (Response | Error)[]): { fetch: typeof fetch; methods: string[] } {
  const methods: string[] = []
  return {
    methods,
    fetch: async (_url, init) => {
      methods.push(init?.method ?? 'GET')
      const next = list.shift() ?? new Error('더 부르지 않아야 한다')
      if (next instanceof Error) throw next
      return next
    },
  }
}
const refused = () => new TypeError('fetch failed', { cause: Object.assign(new Error(`connect ECONNREFUSED ${HOST}:443`), { code: 'ECONNREFUSED' }) })

/** 받은 것을 그대로 답하는 서버. 앞서 fetch가 남겨 둔 연결은 끊지 않고 버리기만 한다: 잠든 노트북의 연결과 같다 */
async function withDeadLinks(run: (url: string) => Promise<void>): Promise<void> {
  const back = http.createServer((req, res) => {
    const parts: Buffer[] = []
    req.on('data', (d: Buffer) => parts.push(d))
    req.on('end', () => {
      const body = Buffer.concat(parts)
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ method: req.method, key: req.headers['x-rw-device-key'], body: body.toString('utf8'), hex: body.toString('hex') }))
    })
  })
  await listen(back)
  const links: { dead: boolean }[] = []
  const open = new Set<net.Socket>()
  const front = net.createServer((c) => {
    const link = { dead: false }
    links.push(link)
    const up = net.connect(portOf(back), '127.0.0.1')
    for (const s of [c, up]) { open.add(s); s.on('error', () => undefined) }
    c.on('data', (d) => { if (!link.dead) up.write(d) })
    up.on('data', (d) => { if (!link.dead) c.write(d) })
    c.on('close', () => up.destroy())
  })
  await listen(front)
  const url = `http://127.0.0.1:${portOf(front)}`
  try {
    await Promise.all([1, 2, 3].map(async () => (await fetch(url)).text()))
    for (const l of links) l.dead = true
    await run(url)
  } finally {
    for (const s of open) s.destroy()
    front.close()
    back.close()
  }
}

describe('서버에 묻기', () => {
  it('남아 있던 연결이 모두 죽었어도 새 연결로 물어 바로 답을 받는다', async () => {
    await withDeadLinks(async (url) => {
      const here = { ...cfg, url }
      const t = Date.now()
      expect(await askServer(here, '/x')).toMatchObject({ method: 'GET', key: 'device-secret', body: '' })
      expect(await askServer(here, '/x', { method: 'PUT', body: { a: '가' } })).toMatchObject({ method: 'PUT', body: '{"a":"가"}' })
      expect((await readServerSettings(here, normalizeAgentSettings({}))).raw).toMatchObject({ method: 'GET' })
      expect(Date.now() - t).toBeLessThan(4_000)
    })
  })

  it('대화를 넘기는 요청 · 올리는 파일 · 기기 알림도 죽은 연결을 다시 쓰지 않는다', async () => {
    await withDeadLinks(async (url) => {
      const backup = path.join(dir, 'backup')
      writeServerConfig(backup, { machine: 'studio', url: cfg.url })
      // server.yaml은 https 주소만 받는다: 시험 서버의 주소로 바꿔 보낸다. 연결을 여는 것은 앱이 쓰는 freshFetch 그대로다
      const real = https.request
      const spy = vi.spyOn(https, 'request').mockImplementation(((u: URL, o: http.RequestOptions, cb: (r: http.IncomingMessage) => void) =>
        http.request(new URL(u.pathname + u.search, url), o, cb)) as typeof real)
      const app = buildApp({ configDir: path.join(dir, 'config'), appPassword: passedPassword(path.join(dir, 'config')), backup: { dir: backup, remote: null }, chatPlace: { socket: () => ({ on: () => {}, close: () => {} }) } })
      try {
        const t = Date.now()
        expect((await app.inject({ method: 'GET', url: '/api/agent-chats/s1' })).json()).toMatchObject({ method: 'GET' })
        expect((await app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '안녕' } })).json()).toMatchObject({ method: 'POST', body: '{"text":"안녕"}' })
        const file = Buffer.from([0x25, 0x50, 0x00, 0xff, 0xfe])
        expect((await app.inject({ method: 'PUT', url: '/api/agent-chats/files?name=a.pdf&chat=s1', headers: { 'content-type': 'application/octet-stream' }, payload: file })).json()).toMatchObject({ method: 'PUT', hex: file.toString('hex') })
        expect((await app.inject({ method: 'DELETE', url: '/api/devices/laptop/logout' })).statusCode).toBe(200)
        expect(spy).toHaveBeenCalledTimes(4)
        expect(Date.now() - t).toBeLessThan(8_000)
      } finally { spy.mockRestore(); await app.close() }
    })
  })

  it('보낼 수 없는 몸은 빈 채로 보내지 않고 거절한다', async () => {
    await expect(freshFetch('http://127.0.0.1:9/', { method: 'POST', body: new URLSearchParams({ a: '1' }) })).rejects.toThrow('only text or bytes')
  })

  it('닿지 못한 읽기는 한 번만 더 묻고, 바꾸는 요청은 되풀이하지 않는다', async () => {
    const read = answers(refused(), Response.json({ ok: 1 }))
    expect(await askServer(cfg, '/x', {}, read.fetch)).toEqual({ ok: 1 })
    expect(read.methods).toEqual(['GET', 'GET'])
    const twice = answers(refused(), refused(), Response.json({ ok: 1 }))
    await expect(askServer(cfg, '/x', {}, twice.fetch)).rejects.toBeInstanceOf(ServerUnreachable)
    expect(twice.methods).toEqual(['GET', 'GET'])
    const write = answers(refused(), Response.json({ ok: 1 }))
    await expect(askServer(cfg, '/x', { method: 'PUT', body: {} }, write.fetch)).rejects.toBeInstanceOf(ServerUnreachable)
    expect(write.methods).toEqual(['PUT'])
  })

  it('시간 제한까지 기다린 읽기와 서버가 오류로 답한 읽기는 되풀이하지 않는다', async () => {
    const slow = answers(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
    const e: unknown = await askServer(cfg, '/x', {}, slow.fetch).catch((x: unknown) => x)
    expect([failedHow(e), slow.methods]).toEqual(['unreachable', ['GET']])
    const broken = answers(Response.json({ error: '안에서 고장' }, { status: 500 }))
    const b: unknown = await askServer(cfg, '/x', {}, broken.fetch).catch((x: unknown) => x)
    expect([failedHow(b), b instanceof Error && b.message, broken.methods]).toEqual(['answered', '안에서 고장', ['GET']])
  })

  it('앱이 답한 502와, 앱에 닿지 못해 앞에서 대신 답한 502를 가른다', async () => {
    const app = answers(Response.json({ error: 'GitHub에 닿지 않음' }, { status: 502 }))
    expect(failedHow(await askServer(cfg, '/x', {}, app.fetch).catch((x: unknown) => x))).toBe('answered')
    const proxy = answers(new Response('', { status: 502 }), new Response('Bad Gateway', { status: 502 }))
    expect(failedHow(await askServer(cfg, '/x', {}, proxy.fetch).catch((x: unknown) => x))).toBe('unreachable')
    expect(proxy.methods).toEqual(['GET', 'GET'])
    const page = answers(new Response('<html>', { status: 200 }))
    expect(failedHow(await askServer(cfg, '/x', {}, page.fetch).catch((x: unknown) => x))).toBe('answered')
  })

  it('까닭은 앱 이력에 주소 · 열쇠 · 서버의 글 없이 남고, 버전이 달라 읽기만인 409는 적지 않는다', async () => {
    await askServer(cfg, '/x', { method: 'PUT', body: {} }, answers(refused()).fetch).catch(() => undefined)
    await askServer(cfg, '/x', {}, answers(Response.json({ error: `person@example.com ${HOST}` }, { status: 500 })).fetch).catch(() => undefined)
    await expect(askServer(cfg, '/x', { method: 'PUT', body: {} }, answers(Response.json({ error: '읽기만' }, { status: 409 })).fetch)).rejects.toBeInstanceOf(ServerRefused)
    expect(history.errors().map((e) => e.title).sort()).toEqual(['서버에 묻기: GET 서버가 오류로 답함 (HTTP 500)', '서버에 묻기: PUT 닿지 못함 (ECONNREFUSED)'])
    const raw = fs.readFileSync(history.file, 'utf8')
    for (const secret of [HOST, cfg.secret, 'example.com']) expect(raw).not.toContain(secret)
  })
})

describe('설정 읽기의 답', () => {
  it('place.failed로 까닭을 가르고, 옛 화면이 읽는 place.error는 그대로 둔다', async () => {
    const backup = path.join(dir, 'backup')
    writeServerConfig(backup, { machine: 'studio', url: cfg.url })
    const list = answers(new DOMException('timeout', 'TimeoutError'), Response.json({ error: '안에서 고장' }, { status: 500 }))
    const app = buildApp({ configDir: path.join(dir, 'config'), backup: { dir: backup, remote: null }, chatPlace: { fetch: list.fetch, socket: () => ({ on: () => {}, close: () => {} }) } })
    try {
      const get = async () => (await app.inject({ method: 'GET', url: '/api/settings/agents' })).json().place
      const away = await get()
      expect(away).toMatchObject({ server: 'studio', failed: 'unreachable' })
      expect(away.error).toContain('닿지 않아')
      const broken = await get()
      expect(broken).toMatchObject({ server: 'studio', failed: 'answered' })
      expect(broken.error).toContain('오류로 답해')
      expect(broken.error).toContain('안에서 고장')
    } finally { await app.close() }
  })
})
