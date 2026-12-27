// 앱 고치기 대화를 클라우드에서 (명세 154): 보내기 · 줄에서 옮기기 · 결과 받기 · 확인하고 합치기 · 누가 누를 수 있나. 실제 클라우드와 GitHub은 부르지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_RID, type ChatItem } from '@rw/core/contract/agentChats'
import { CloudChats } from './agentCloud.js'
import type { AgentRunner } from './agentRun.js'
import { buildApp } from './app.js'
import { sampleAppWork, type AppWork } from './appWorktree.js'
import { CloudLink, type CloudPr } from './cloudLink.js'
import { memorySecretStore } from './secretStore.js'
import { passedPassword } from './testPassword.js'

const CONNECT = { url: 'https://api.anthropic.com/v1/claude_code/routines/trig_abc123/fire', token: 'sample-token-value', account: 'a1' }
const MIN = 60_000

describe('클라우드에 맡긴 대화', () => {
  let dir: string, sent: string[], said: string[][], prompts: { prompt: string; cwd: string }[], pr: CloudPr | undefined, asked: string[], answer: () => Promise<Response>, free: (() => void)[]
  const fired = async () => Response.json({ claude_code_session_id: 'session_1', claude_code_session_url: 'https://claude.ai/code/session_1' })
  const runner: AgentRunner = async function* (input) {
    prompts.push({ prompt: input.prompt, cwd: input.cwd })
    yield { type: 'session', id: `s${prompts.length}` }
    if (input.prompt.includes('[hold]')) await new Promise<void>((r) => { free.push(r); input.signal.addEventListener('abort', () => r()) })
    yield { type: 'text', text: 'ok' }
    yield { type: 'result', ok: true }
  }
  const make = (o: { limit?: number; connect?: boolean } = {}) => {
    const link = new CloudLink({
      configDir: dir, secrets, cli: () => '/bin/claude',
      fetch: async (_u, init) => { sent.push(String(init?.body)); return answer() },
      say: async (_f, args) => { said.push(args); return JSON.stringify({ ok: true, session_id: 'session_1' }) },
    })
    // 이어받은 브랜치를 기억한다 (appWorktree.ts prepare의 takenRecord처럼)
    const base = sampleAppWork(path.join(dir, 'wt')), taken = new Map<string, string>()
    const app: AppWork = {
      ...base,
      async prepare(id) { const at = await base.prepare(id); return { ...at, branch: taken.get(id) ?? at.branch } },
      async open(id, ask, use) { if (ask.branch) taken.set(id, ask.branch); return use(await app.prepare(id)) },
    }
    const chats = new CloudChats({ dir: path.join(dir, 'chats'), runner, limit: o.limit ?? 3, project: (rid) => ({ repo: dir, title: rid }), readable: () => [], extraDirs: () => [], notify: () => {}, app })
    chats.clouds = link
    chats.cloudPr = async (b) => { asked.push(b); return pr }
    chats.privateNames = () => ['sample-project']
    return { chats, link }
  }
  let secrets = memorySecretStore()
  const start = async (text = '머리줄을 고쳐 줘') => {
    const { chats, link } = make()
    await link.connect('claude', CONNECT)
    const { id } = chats.create({ rid: APP_RID, text, cloud: 'claude' }, { typed: true })
    await vi.waitFor(() => expect(chats.get(id).cloud?.state).not.toBe('sending'))
    return { chats, link, id }
  }
  const texts = (items: ChatItem[]) => items.flatMap((i) => (i.kind === 'text' || i.kind === 'error' ? [i.text] : []))
  const PR = (o: Partial<CloudPr> = {}): CloudPr => ({ number: 7, url: 'https://github.com/o/r/pull/7', body: '무엇을 고쳤나', head: 'h1', state: 'OPEN', ci: 'passed', failed: [], ...o })

  beforeEach(() => { dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-cloud-chat-')); sent = []; said = []; prompts = []; asked = []; free = []; pr = undefined; answer = fired; secrets = memorySecretStore() })
  afterEach(() => { for (const f of free) f(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('글과 정해 둔 지시만 보내고, 이 컴퓨터의 에이전트 · 자리 · 작업 폴더는 쓰지 않는다', async () => {
    const { chats, id } = await start()
    const c = chats.get(id)
    expect(c).toMatchObject({ state: 'idle', cloud: { kind: 'claude', state: 'working', url: 'https://claude.ai/code/session_1' } })
    expect(sent).toHaveLength(1)
    expect(sent[0]).toContain('머리줄을 고쳐 줘')
    expect(sent[0]).toContain(`claude/cloud-${id}`)
    expect(sent[0]).not.toContain(os.homedir())
    expect(prompts).toEqual([])
    expect(chats.loadNow().live).toBe(0)
    expect(fs.existsSync(path.join(dir, 'wt'))).toBe(false)
    expect(c.items.filter((i) => i.kind === 'user')).toHaveLength(1)
  })

  it('연결하지 않았거나, 보내면 안 되는 글 · 첨부 · 다른 프로젝트면 보내지 않고 대화도 만들지 않는다', async () => {
    const { chats, link } = make()
    const add = (o: object) => () => chats.create({ rid: APP_RID, text: '고쳐 줘', cloud: 'claude', ...o }, { typed: true })
    expect(add({})).toThrow()
    await link.connect('claude', CONNECT)
    for (const o of [{ text: 'name@example.com 을 고쳐' }, { text: 'Sample-Project 노트' }, { cloud: 'codex' as const }, { rid: 'r1' }, { scope: { kind: 'app', app: 'other' } }, { source: { todo: '할 일' } }, { attach: [{ kind: 'file', ref: 'a.ts', label: 'a.ts' }] }]) expect(add(o)).toThrow()
    expect(chats.list()).toEqual([])
    expect(sent).toEqual([])
  })

  it('보내지 못하면 이 컴퓨터에서 이어 할 수 있고, 처음 지시를 함께 받는다', async () => {
    answer = async () => new Response('{}', { status: 429 })
    const { chats, id } = await start()
    expect(chats.get(id)).toMatchObject({ state: 'error', cloud: { state: 'failed' } })
    chats.resume(id, true)
    await vi.waitFor(() => expect(prompts).toHaveLength(1))
    expect(prompts[0]!.prompt).toContain('머리줄을 고쳐 줘')
    expect(sent).toHaveLength(1)
  })

  it('답을 받지 못하거나 보내는 도중 앱이 꺼지면 다시 보내지 않고, 결과는 기다린다', async () => {
    answer = async () => { throw new Error('timeout') }
    const { chats, id } = await start()
    expect(chats.get(id).cloud?.state).toBe('unsure')
    expect(chats.get(id).state).toBe('idle')
    answer = () => new Promise<Response>(() => {})
    const b = chats.create({ rid: APP_RID, text: '둘째', cloud: 'claude' }, { typed: true }).id
    expect(chats.get(b).cloud?.state).toBe('sending')
    await vi.waitFor(() => expect(sent).toHaveLength(2))
    const { chats: again } = make()
    expect(again.get(b).cloud?.state).toBe('unsure')
    pr = PR()
    await again.tickCloud()
    expect(again.get(b).cloud?.state).toBe('ready')
    expect(sent).toHaveLength(2)
  })

  it('줄 선 대화를 옮기면 줄에서 빠지고, 자리가 나도 이 컴퓨터에서 돌지 않는다', async () => {
    const { chats, link } = make({ limit: 1 })
    await link.connect('claude', CONNECT)
    const a = chats.create({ rid: APP_RID, text: '[hold] 첫째' }, { typed: true }).id
    const b = chats.create({ rid: APP_RID, text: '둘째 일' }, { typed: true }).id
    expect(chats.get(b).state).toBe('queued')
    await expect(chats.cloudCard(a, { answer: 'start', kind: 'claude' })).rejects.toThrow()
    await chats.cloudCard(b, { answer: 'start', kind: 'claude' })
    await vi.waitFor(() => expect(chats.get(b).cloud?.state).toBe('working'))
    expect(sent[0]).toContain('둘째 일')
    await vi.waitFor(() => expect(free).toHaveLength(1))
    free[0]!()
    await vi.waitFor(() => expect(chats.get(a).state).toBe('idle'))
    chats.drain()
    expect(prompts).toHaveLength(1)
    expect(chats.get(b).items.some((i) => i.kind === 'user' && i.queued)).toBe(false)
  })

  it('브랜치나 PR이 있는 줄 선 대화는 옮기지 않는다', async () => {
    const { chats, link } = make({ limit: 1 })
    await link.connect('claude', CONNECT)
    chats.create({ rid: APP_RID, text: '[hold] 첫째' }, { typed: true })
    for (const had of [{ branch: 'claude/app-1' }, { pr: { number: 3, url: 'https://github.com/o/r/pull/3' } }]) {
      const { id } = chats.create({ rid: APP_RID, text: '둘째 일' }, { typed: true })
      Object.assign(chats['chats'].get(id)!, had)
      await expect(chats.cloudCard(id, { answer: 'start', kind: 'claude' })).rejects.toMatchObject({ status: 409 })
      expect(chats.get(id)).toMatchObject({ state: 'queued', ...had })
      expect(chats.get(id).cloud).toBeUndefined()
    }
    expect(sent).toEqual([])
  })

  it('CI가 끝난 PR을 한 번만 알리고, 새 커밋이 오면 다시 알린다', async () => {
    const { chats, id } = await start(), t0 = Date.now()
    await chats.tickCloud(t0)
    expect(asked).toEqual([`claude/cloud-${id}`])
    pr = PR({ ci: 'pending' })
    await chats.tickCloud(t0 + MIN)
    expect(chats.get(id)).toMatchObject({ pr: { number: 7 }, cloud: { state: 'working' } })
    pr = PR()
    await chats.tickCloud(t0 + 2 * MIN)
    await chats.tickCloud(t0 + 3 * MIN)
    expect(chats.get(id).cloud?.state).toBe('ready')
    expect(texts(chats.get(id).items).filter((x) => x.includes('무엇을 고쳤나'))).toHaveLength(1)
    pr = PR({ head: 'h2', ci: 'pending' })
    await chats.tickCloud(t0 + 4 * MIN)
    expect(chats.get(id).cloud?.state).toBe('working')
    pr = PR({ head: 'h2', ci: 'failed', failed: ['test'] })
    await chats.tickCloud(t0 + 5 * MIN)
    expect(chats.get(id).cloud?.state).toBe('ready')
    expect(texts(chats.get(id).items).at(-1)).toContain('test')
  })

  it('세 시간이 지나면 10분마다만 본다', async () => {
    const { chats } = await start(), late = Date.now() + 4 * 60 * MIN
    await chats.tickCloud(late)
    await chats.tickCloud(late + 5 * MIN)
    expect(asked).toHaveLength(1)
    await chats.tickCloud(late + 11 * MIN)
    expect(asked).toHaveLength(2)
  })

  it('이어 쓴 말은 클라우드의 그 대화로 간다. 앱 · 중앙의 말은 받지 않는다', async () => {
    const { chats, id } = await start()
    chats.send(id, Object.assign({ text: '글자도 키워 줘' }, { typed: true as const }))
    await vi.waitFor(() => expect(said).toHaveLength(1))
    expect(said[0]).toEqual(expect.arrayContaining(['글자도 키워 줘', 'session_1']))
    expect(() => chats.send(id, { text: '앱의 말' })).toThrow()
    expect(() => chats.send(id, Object.assign({ text: 'name@example.com' }, { typed: true as const }))).toThrow()
    expect(prompts).toEqual([])
  })

  it('결과 받지 않기를 누르면 늦게 온 PR을 붙이지 않고, 다음 말은 이 컴퓨터에서 처음부터 한다', async () => {
    const { chats, id } = await start()
    await chats.cloudCard(id, { answer: 'drop' })
    pr = PR()
    await chats.tickCloud()
    expect(chats.get(id)).toMatchObject({ state: 'stopped', cloud: { state: 'dropped' } })
    expect(chats.get(id).pr).toBeUndefined()
    await expect(chats.cloudCard(id, { answer: 'check' })).rejects.toThrow()
    chats.send(id, { text: '여기서 해' })
    await vi.waitFor(() => expect(prompts).toHaveLength(1))
    expect(prompts[0]!.prompt).toContain('머리줄을 고쳐 줘')
  })

  it('확인하고 합치기는 그 브랜치의 작업 폴더를 열고 평소의 차례로 시작한다', async () => {
    const { chats, id } = await start()
    await expect(chats.cloudCard(id, { answer: 'check' })).rejects.toThrow()
    pr = PR()
    await chats.tickCloud()
    const both = await Promise.allSettled([chats.cloudCard(id, { answer: 'check' }), chats.cloudCard(id, { answer: 'check' })])
    expect(both.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected'])
    await vi.waitFor(() => expect(prompts).toHaveLength(1))
    expect(prompts[0]!.cwd).toBe(path.join(dir, 'wt', id))
    expect(prompts[0]!.prompt).toContain('pull request #7')
    expect(prompts[0]!.prompt).toContain('app_merge')
    expect(chats.get(id)).toMatchObject({ branch: `claude/cloud-${id}`, cloud: { state: 'local' }, pr: { number: 7 } })
    pr = PR({ state: 'CLOSED' })
    await chats.tickCloud()
    expect(chats.get(id).cloud?.state).toBe('local')
  })

  it('앱 밖에서 합쳐졌거나 닫힌 PR을 그대로 알린다', async () => {
    const { chats, id } = await start()
    pr = PR({ state: 'MERGED', sha: 'abc1234' })
    await chats.tickCloud()
    expect(chats.get(id)).toMatchObject({ merged: 'abc1234', cloud: { state: 'merged' } })
    // 이어 말하면 합쳐진 일을 다시 시키지 않고 새 말만 시킨다
    chats.send(id, { text: '글자도 키워 줘' })
    await vi.waitFor(() => expect(prompts).toHaveLength(1))
    expect(prompts[0]!.prompt).toContain('merged into main')
    expect(prompts[0]!.prompt).toContain('글자도 키워 줘')
    expect(prompts[0]!.prompt).not.toContain('from the start')
    const other = chats.create({ rid: APP_RID, text: '둘째', cloud: 'claude' }, { typed: true }).id
    await vi.waitFor(() => expect(chats.get(other).cloud?.state).toBe('working'))
    pr = PR({ state: 'CLOSED' })
    await chats.tickCloud()
    expect(chats.get(other)).toMatchObject({ state: 'stopped', cloud: { state: 'dropped' } })
  })
})

describe('누가 클라우드에 맡길 수 있나', () => {
  it('맡기기 · 카드는 사용자의 화면에서만, 연결은 앱 비밀번호까지', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-cloud-route-'))
    const runner: AgentRunner = async function* () { yield { type: 'result', ok: true } }
    const app = buildApp({ configDir: dir, appPassword: passedPassword(dir), agentRunner: runner })
    try {
      const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, headers: Record<string, string>, payload?: object) => app.inject({ method, url, headers, ...(payload && { payload }) })
      const USER = { 'x-rw-screen': '1' }
      expect((await call('GET', '/api/agent-chats/cloud', {})).json().clouds.map((c: { state: string }) => c.state)).toEqual(['connect', 'off', 'off'])
      const others: Record<string, string>[] = [{}, { 'x-rw-agent': 'claude-code' }, { ...USER, 'x-rw-agent': 'claude-code' }]
      for (const headers of others) {
        expect((await call('POST', '/api/agent-chats', headers, { rid: APP_RID, text: 'x', cloud: 'claude' })).statusCode).toBe(403)
        expect((await call('POST', '/api/agent-chats/x/cloud-card', headers, { answer: 'check' })).statusCode).toBe(403)
        expect((await call('PUT', '/api/cloud-accounts/claude', headers, CONNECT)).statusCode).toBe(403)
        expect((await call('DELETE', '/api/cloud-accounts/claude', headers)).statusCode).toBe(403)
      }
      const r = await call('PUT', '/api/cloud-accounts/claude', USER, { ...CONNECT, account: 'default' })
      expect(r.statusCode, r.body).toBe(200)
      expect(r.body).not.toContain(CONNECT.token)
      expect(r.json().clouds[0]).toMatchObject({ kind: 'claude', state: 'ready' })
    } finally { await app.close(); fs.rmSync(dir, { recursive: true, force: true }) }
  })
})
