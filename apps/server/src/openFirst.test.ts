// 앱을 먼저 열고 네트워크 확인은 뒤에 한다 (명세 141 PR 3): 개인 저장소 받기와 올릴 권한 묻기
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, ToolDecision } from './agentChats.js'
import { buildApp } from './app.js'
import { appPushAtStart, type AppPushIO } from './appPush.js'
import { sampleAppWork } from './appWorktree.js'
import { DEVICE_KEY_HEADER, writeServerConfig } from './deviceServer.js'
import { contractHeader } from './sharedContract.js'
import { machineName } from './backup.js'
import { ensurePersonalClone, pullPersonal, pullsBeforeOpening } from './personalRepo.js'

const tmp: string[] = []
const mk = () => { const d = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-open-')); tmp.push(d); return d }
afterEach(() => { for (const d of tmp.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { stdio: 'pipe' }).toString().trim()

describe('올릴 권한', () => {
  const io = (push: () => Promise<boolean>): AppPushIO => ({ origin: async () => 'https://github.com/a/b.git', canPush: push })
  const known = async (push: boolean) => { const dir = mk(); await appPushAtStart('/r', dir, io(async () => push)); return dir }

  it('지난 답이 「올릴 수 있음」이면 묻지 않고 켜고, 뒤에서 물은 답이 다르면 준 값을 그 자리에서 고친다', async () => {
    const dir = await known(true), ask = vi.fn(async () => false)
    const { push, again } = await appPushAtStart('/r', dir, io(ask))
    expect(push).toEqual({ repo: 'a/b', push: true })
    expect(ask).not.toHaveBeenCalled()
    expect(await again!()).toBe(true)
    expect(push).toEqual({ repo: 'a/b', push: false })
    // 기억한 것도 새 답이라 다음에 켤 때는 처음부터 꺼져 있다
    expect((await appPushAtStart('/r', dir, io(async () => { throw new Error('offline') }))).push).toEqual({ repo: 'a/b', push: false })
  })

  it('뒤에서 묻지 못했거나 답이 같으면 그대로 둔다', async () => {
    const dir = await known(true)
    for (const ask of [async () => { throw new Error('offline') }, async () => true]) {
      const { push, again } = await appPushAtStart('/r', dir, io(ask))
      expect(await again!()).toBe(false)
      expect(push).toEqual({ repo: 'a/b', push: true })
    }
  })

  it('지난 답이 없거나 「올릴 수 없음」이면 전처럼 묻고 기다린다: 새로 생긴 권한은 켤 때부터 켜진다', async () => {
    for (const dir of [mk(), await known(false)]) {
      const r = await appPushAtStart('/r', dir, io(async () => true))
      expect(r).toEqual({ push: { repo: 'a/b', push: true } })
    }
  })

  it('연 뒤에 권한이 없어진 것을 알면 앱 고치기가 그때부터 꺼지고, 하던 차례는 제 작업 폴더에서 마친다', async () => {
    const dir = mk(), got: ToolDecision[] = [], places: string[] = []
    let answer: (push: boolean) => void = () => undefined, go: () => void = () => undefined
    const asked = new Promise<boolean>((r) => { answer = r }), held = new Promise<void>((r) => { go = r })
    const runner: AgentRunner = async function* (input) {
      places.push(input.cwd)
      yield { type: 'session', id: 's1' }
      await held
      got.push(await input.canUseTool('Edit', { file_path: `${input.cwd}/src/a.ts`, old_string: 'a', new_string: 'b' }))
      yield { type: 'result', ok: true }
    }
    const { push, again } = await appPushAtStart('/r', await known(true), io(() => asked))
    const app = buildApp({ configDir: path.join(dir, 'config'), feedbackDir: path.join(dir, 'feedback'), agentRunner: runner, agentApp: sampleAppWork(path.join(dir, 'wt')), appPush: push, appPushAgain: again! })
    const get = async (url: string) => (await app.inject({ url })).json()
    const open = (text: string) => app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: '_app', text } })
    try {
      await app.listen({ host: '127.0.0.1', port: 0 })
      const ws = await app.injectWS('/api/events', { headers: { host: '127.0.0.1:5174' } }), told: { type: string; research: string | null }[] = []
      ws.on('message', (d: Buffer) => told.push(JSON.parse(d.toString())))
      expect(await get('/api/researches')).toMatchObject({ admin: true })
      expect(await get('/api/agent-chats')).toMatchObject({ app: true })
      const id = (await open('고친다')).json().chat.id as string
      await vi.waitFor(() => expect(places).toEqual([expect.stringContaining(path.join(dir, 'wt'))]))

      answer(false)
      await vi.waitFor(async () => expect(await get('/api/agent-chats')).toMatchObject({ app: false, handOff: false, locked: 'a/b' }))
      expect(await get('/api/researches')).toMatchObject({ admin: false })
      await vi.waitFor(() => expect(told).toEqual(expect.arrayContaining([{ type: 'research', research: '_app' }, { type: 'plugins', research: null }])))
      expect((await open('또 고친다')).statusCode).toBe(404)

      go()
      await vi.waitFor(async () => expect((await get(`/api/agent-chats/${id}`)).chat.state).toBe('idle'))
      expect(got).toEqual([{ allow: true }])
      // 다음 차례는 새로 여는 것이라 돌지 않는다
      const more = await app.inject({ method: 'POST', url: `/api/agent-chats/${id}/messages`, payload: { text: '이어서' } })
      expect(more.statusCode, more.body).toBe(200)
      await vi.waitFor(async () => expect((await get(`/api/agent-chats/${id}`)).chat.state).not.toBe('running'))
      expect(places).toHaveLength(1)
      ws.terminate()
    } finally { go(); await app.close() }
  })
})

describe('개인 저장소', () => {
  /** 원격과, 거기에 새 처리 기록을 올리는 다른 컴퓨터 */
  function remote() {
    const base = mk(), bare = path.join(base, 'personal.git'), other = path.join(base, 'other')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare])
    execFileSync('git', ['clone', '-q', bare, other], { stdio: 'pipe' })
    const send = (file: string, body: string) => { fs.mkdirSync(path.join(other, 'feedback'), { recursive: true }); fs.writeFileSync(path.join(other, 'feedback', file), body); git(other, 'add', '-A'); git(other, 'commit', '-qm', 'x'); git(other, 'push', '-q', 'origin', 'HEAD:main') }
    send('2026-01-01.md', '# 피드백 2026-01-01\n')
    return { base, bare, send }
  }

  it('사본이 없는 첫 실행 · 옮길 옛 피드백 · 다른 폴더에 둔 피드백만 먼저 받고 연다', async () => {
    const { base, bare } = remote(), dir = path.join(base, 'personal'), old = path.join(base, 'feedback')
    const at = { waiting: [old], elsewhere: false }
    expect(pullsBeforeOpening(dir, at)).toBe(true)
    await ensurePersonalClone(dir, bare)
    expect(pullsBeforeOpening(dir, at)).toBe(false)
    expect(pullsBeforeOpening(dir, { ...at, elsewhere: true })).toBe(true)
    fs.mkdirSync(old)
    expect(pullsBeforeOpening(dir, at)).toBe(true)
  })

  it('앱을 연 뒤에 받고 화면에 알린다. 받는 동안 남긴 피드백은 그대로 있다', async () => {
    const { base, bare, send } = remote(), dir = path.join(base, 'personal'), feedbackDir = path.join(dir, 'feedback')
    await ensurePersonalClone(dir, bare)
    send('status.yaml', 'x:\n  state: 반영\n')
    let go: () => void = () => undefined
    const held = new Promise<void>((r) => { go = r })
    const app = buildApp({ configDir: path.join(base, 'config'), feedbackDir, personalDir: dir, feedbackSync: async () => { await held; return pullPersonal(dir) }, feedbackSyncOnOpen: true })
    try {
      // 받기가 끝나지 않아도 열린다
      await app.listen({ host: '127.0.0.1', port: 0 })
      const ws = await app.injectWS('/api/events', { headers: { host: '127.0.0.1:5174' } }), told: unknown[] = []
      ws.on('message', (d: Buffer) => told.push(JSON.parse(d.toString())))
      const left = await app.inject({ method: 'POST', url: '/api/feedback', payload: { target: '홈', kind: '수정', text: '받는 동안 남김' } })
      expect(left.statusCode, left.body).toBe(200)
      expect(fs.existsSync(path.join(feedbackDir, 'status.yaml'))).toBe(false)
      go()
      await vi.waitFor(() => expect(told).toContainEqual({ type: 'feedback', research: null }))
      expect(fs.readFileSync(path.join(feedbackDir, 'status.yaml'), 'utf8')).toContain('반영')
      expect(fs.readdirSync(feedbackDir).filter((f) => f.endsWith('.md')).map((f) => fs.readFileSync(path.join(feedbackDir, f), 'utf8')).join('')).toContain('받는 동안 남김')
      ws.terminate()
    } finally { go(); await app.close() }
  })

  it('받지 못해도 있던 사본으로 열리고, 까닭이 개인 저장소 줄에 남는다', async () => {
    const { base, bare } = remote(), dir = path.join(base, 'personal')
    await ensurePersonalClone(dir, bare)
    git(dir, 'remote', 'set-url', 'origin', path.join(base, 'gone.git'))
    const app = buildApp({ configDir: path.join(base, 'config'), feedbackDir: path.join(dir, 'feedback'), personalDir: dir, feedbackSync: () => pullPersonal(dir), feedbackSyncOnOpen: true })
    try {
      await app.listen({ host: '127.0.0.1', port: 0 })
      await vi.waitFor(async () => expect((await app.inject({ url: '/api/feedback/personal' })).json().lastPull).toMatchObject({ error: expect.any(String) }))
      expect((await app.inject({ url: '/api/feedback/all' })).statusCode).toBe(200)
    } finally { await app.close() }
  })

  it('다른 컴퓨터의 요청은 첫 받기가 끝날 때까지 기다린다: 바뀌기 전의 기기 열쇠로는 들어오지 못한다', async () => {
    const { base, bare } = remote(), dir = path.join(base, 'personal'), other = path.join(base, 'other')
    const put = () => { const c = writeServerConfig(other, { machine: machineName(), url: 'https://example.ts.net' }); git(other, 'add', '.'); git(other, 'commit', '-qm', 'server'); git(other, 'push', '-q', 'origin', 'HEAD:main'); return c.secret }
    const old = put()
    await ensurePersonalClone(dir, bare)
    const now = put()
    let go: () => void = () => undefined
    const held = new Promise<void>((r) => { go = r })
    const app = buildApp({ configDir: path.join(base, 'config'), feedbackDir: path.join(dir, 'feedback'), personalDir: dir, key: 'a'.repeat(48), port: 5174, keyMode: { required: true, keep: true }, feedbackSync: async () => { await held; return pullPersonal(dir) }, feedbackSyncOnOpen: true })
    const ticket = (key: string) => app.inject({ method: 'POST', url: '/api/app-key/ticket', headers: { [DEVICE_KEY_HEADER]: key, ...contractHeader() } })
    try {
      await app.listen({ host: '127.0.0.1', port: 0 })
      let answered = false
      const early = ticket(old).then((r) => { answered = true; return r })
      // 이 컴퓨터의 화면은 기다리지 않는다
      expect((await app.inject({ url: '/api', headers: { 'x-rw-key': 'a'.repeat(48) } })).statusCode).toBe(200)
      await new Promise((r) => setTimeout(r, 50))
      expect(answered).toBe(false)
      go()
      expect((await early).statusCode).toBe(401)
      expect((await ticket(now)).statusCode).toBe(200)
    } finally { go(); await app.close() }
  })
})
