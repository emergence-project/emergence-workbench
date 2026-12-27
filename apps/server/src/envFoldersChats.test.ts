// 명세 138 PR 1: 폴더를 더하고 빼는 길(API)과, 바꾼 뒤 열린 대화 (C3 · C4). 실행기는 가짜이고 벽을 세웠다고 알리기만 한다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { autoOf } from '@rw/core'
import type { EnvFoldersView, EnvNet } from '@rw/core/contract/envFolders'
import { AgentChats, type AgentRunner, type RunInput } from './agentChats.js'
import { CentralChats } from './agentCentral.js'
import { buildApp } from './app.js'
import { ChatUploads } from './chatUploads.js'
import { WallError, type ChatFolders, type Wall } from './envFolders.js'

const wallOf = (f: ChatFolders): Wall => ({ closed: [], opened: [], allowWrite: [], denyWrite: [], dirs: [], rules: [], open: [...f.read, ...f.write], write: f.write })

describe.skipIf(process.platform === 'win32')('환경의 폴더를 바꾼 뒤의 대화 (C4)', () => {
  let edits: string[] = [], dir = '', sets: Record<string, ChatFolders> = {}, seen: RunInput[] = [], ended = 0, go: (() => void) | undefined, walled = true, tasks = 0, fail: Error | undefined
  const runner: AgentRunner = async function* (input) {
    if (fail) throw fail
    seen.push(input)
    if (walled) input.onSandbox?.(true, true, wallOf(input.folders!))
    yield { type: 'session', id: `s${seen.length}` }
    const held = tasks
    if (held) yield { type: 'tasks', count: held }
    const turn = async (text: string) => {
      if (text.includes('hold')) await new Promise<void>((r) => { go = r })
      const d = await input.canUseTool('Read', { file_path: '/x/b/file' })
      return d.allow ? 'read' : 'refused'
    }
    for (const f of edits) yield { type: 'tool', tool: 'Edit', input: { file_path: f } }
    yield { type: 'text', text: await turn(input.prompt) }
    yield { type: 'result', ok: true }
    if (held) { await new Promise<void>((r) => { go = r }); yield { type: 'tasks', count: 0 } }
    for await (const x of input.inbox!) { yield { type: 'text', text: await turn(x.prompt) }; yield { type: 'result', ok: true } }
    ended++
  }
  let chats: AgentChats
  beforeEach(() => {
    edits = []; dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-envc-')); seen = []; ended = 0; go = undefined; walled = true; tasks = 0; fail = undefined
    sets = { p: { read: ['/x/a', '/x/b'], write: [], files: [] }, _central: { read: ['/x/a', '/x/b'], write: [], files: [] } }
    chats = new AgentChats({ dir, runner, limit: 4, project: () => ({ repo: dir, title: 'p' }), readable: () => ['/x/b'], extraDirs: () => [], notify: () => {}, folders: (c) => sets[c.rid]! })
  })
  afterEach(() => { chats.stopAll?.(); fs.rmSync(dir, { recursive: true, force: true }) })
  const open = async (rid: string, text = '첫째') => { const c = chats.create({ rid, text }); return c.id }
  const idle = (id: string) => vi.waitFor(() => expect(chats.get(id)!.state).toBe('idle'))
  const texts = (id: string) => chats.get(id)!.items.flatMap((i) => (i.kind === 'text' ? [i.text] : []))

  it('Codex 대화: 격리되었는지 적고, 앱이 대신 커밋하는 것은 격리된 연구 대화뿐이고, 「웹 보기」가 바뀌면 다음 지시 때 다시 연다 (PR 4)', async () => {
    const mk = () => new AgentChats({ dir, runner: async function* () { throw new Error('claude') }, others: { codex: runner }, limit: 4, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, folders: (c) => sets[c.rid]! })
    chats = mk()
    const id = chats.create({ rid: 'p', text: '첫째', mode: 'auto', agent: 'codex' }).id
    await idle(id)
    expect([chats.get(id)!.isolated, chats.commits(id), seen.length]).toEqual([true, true, 1])
    await expect(chats.commitFiles(id, { files: ['workbench/x'], message: 'm' })).rejects.toThrow('workbench/x')
    const web = autoOf(chats.get(id)!).web
    chats.settings(id, { auto: { ...autoOf(chats.get(id)!), web: !web } })
    chats.send(id, { text: '둘째' }); await vi.waitFor(() => expect(texts(id)).toHaveLength(2)); await idle(id)
    expect(seen.map((x) => x.net)).toEqual([web, !web].map((on) => ({ sites: on ? '*' : [], search: on })))
    // 도는 차례의 접속을 좁히면 다음 지시부터 듣는다고 한 번 알린다. 쉬는 대화에는 알리지 않는다
    const notes = (x: string) => chats.get(x)!.items.filter((i) => i.kind === 'error').length
    expect(notes(id)).toBe(0)
    chats.settings(id, { auto: { ...autoOf(chats.get(id)!), web: true } }); go = undefined
    chats.send(id, { text: 'hold' }); await vi.waitFor(() => expect(go).toBeTruthy())
    for (const web of [true, false, false]) chats.settings(id, { auto: { ...autoOf(chats.get(id)!), web } })
    expect(notes(id)).toBe(1)
    go!(); await idle(id)
    seen.length = 0; const read = chats.create({ rid: 'p', text: '첫째', mode: 'auto', agent: 'codex', write: 'read' }).id, central = chats.create({ rid: '_central', text: '첫째', mode: 'auto', agent: 'codex' }).id
    await idle(read); await idle(central)
    expect([chats.commits(read), chats.commits(central)]).toEqual([false, false])
    walled = false
    const bare = chats.create({ rid: 'p', text: '첫째', mode: 'auto', agent: 'codex' }).id
    await idle(bare)
    expect([chats.get(bare)!.isolated, chats.commits(bare)]).toEqual([false, false])
    await expect(chats.commitFiles(bare, { files: ['a'], message: 'm' })).rejects.toThrow()
  })
  it('격리된 Codex 대화도 카드로 폴더와 사이트를 청한다: 허락한 것이 다시 열 때의 값에 들어가고, 네트워크가 바뀌면 다시 연다 (PR 4)', async () => {
    let net: EnvNet | undefined = { all: false, packages: false, sites: ['example.org'] }
    const central = new CentralChats({ dir, runner, others: { codex: runner }, limit: 4, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {},
      folders: (c, own) => ({ ...sets[c.rid]!, read: [...sets[c.rid]!.read, ...own.mine.map((f) => f.path)] }),
      env: { net: () => net, check: async (p, access) => ({ path: p, access }), addFolder: () => undefined, addSite: (_e, h) => { net = { ...net!, sites: [...net!.sites, h] } }, blocked: () => undefined } })
    chats = central
    const codex = (extra = {}) => chats.create({ rid: 'p', text: '첫째', mode: 'auto', agent: 'codex', ...extra }).id
    const ask = (id: string, want: 'read' | 'site', place: string) => central.envAsk(id, { want, place, why: 'x' })
    const answer = async (id: string, want: 'read' | 'site', place: string, a: 'chat' | 'always' | 'denied') => { const n = seen.length, r = await ask(id, want, place); await central.envAnswer(id, { card: r.card!, answer: a }); if (a !== 'denied') await vi.waitFor(() => expect(seen).toHaveLength(n + 1)); await idle(id) }
    const id = codex(); await idle(id)
    expect(seen[0]).toMatchObject({ net: { sites: ['example.org'], search: false }, noAsk: false })
    await answer(id, 'site', 'https://own.org/x', 'chat'); expect(seen.at(-1)!.net!.sites).toEqual(['example.org', 'own.org'])
    await answer(id, 'site', 'env.org', 'always'); expect(seen.at(-1)!.net!.sites).toEqual(['env.org', 'example.org', 'own.org'])
    await answer(id, 'read', '/x/new', 'chat'); expect(seen.at(-1)!.folders!.read).toContain('/x/new')
    await answer(id, 'site', 'no.org', 'denied'); expect((await ask(id, 'site', 'no.org')).say).toContain('already refused')
    // 다른 대화에는 「이 대화만」 허락한 것이 없다
    const other = codex(); await idle(other); expect([seen.at(-1)!.net!.sites, seen.at(-1)!.folders!.read.includes('/x/new')]).toEqual([['env.org', 'example.org'], false])
    // 설정에서 네트워크를 바꾸면 다음 지시 때 다시 연다
    const n = seen.length; net = undefined
    chats.send(other, { text: '둘째' }); await vi.waitFor(() => expect(seen).toHaveLength(n + 1)); await idle(other); expect(seen.at(-1)!.net).toEqual({ sites: '*', search: true })
    // 「웹 보기」가 꺼졌으면 카드 없이 까닭을 알린다
    const off = codex({ mode: 'ask' }); await idle(off); expect(seen.at(-1)!.net).toEqual({ sites: [], search: false })
    expect(await ask(off, 'site', 'x.org')).toEqual({ say: expect.stringContaining('Web is off') })
    // 격리 없는 Codex 대화의 답은 전과 같다
    walled = false; const bare = codex(); await idle(bare)
    expect((await ask(bare, 'site', 'x.org')).say).toContain('No need to ask'); expect((await ask(bare, 'read', '/x/new')).say).toContain('no folder list')
  })
  it('잠긴 지침이 바뀌면 벽이 없는 격리의 에이전트도 다음 지시 때 다시 열고, 격리가 없으면 그대로 잇는다 (명세 126)', async () => {
    const side = path.join(dir, 'side'), LOCK = '---\nlocked: true\n---\n'; fs.mkdirSync(side)
    sets.p = { read: [], write: [side], files: [] }
    let on = true
    const bare: AgentRunner = async function* (input) { if (on) input.onSandbox?.(true, true); walled = false; yield* runner(input) }
    chats = new AgentChats({ dir, runner: bare, limit: 4, project: () => ({ repo: dir, title: 'p' }), readable: () => ['/x/b'], extraDirs: () => [], notify: () => {}, folders: (c) => sets[c.rid]! })
    const say = async (id: string, n: number) => { chats.send(id, { text: `${n}째` }); await vi.waitFor(() => expect(texts(id)).toHaveLength(n)); await idle(id) }
    const id = await open('p'); await idle(id)
    await say(id, 2); expect(seen).toHaveLength(1)
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), LOCK); await say(id, 3); expect(seen).toHaveLength(2)
    await say(id, 4); expect(seen).toHaveLength(2)
    fs.writeFileSync(path.join(side, 'AGENTS.md'), LOCK); await say(id, 5); expect(seen).toHaveLength(3) // 추가한 「읽기와 수정」 폴더
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), 'x'); await say(id, 6); expect(seen).toHaveLength(4)
    on = false; const free = await open('p'); await idle(free); const n = seen.length
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), LOCK); await say(free, 2); expect(seen).toHaveLength(n)
  })
  it('commit_files: 다른 대화가 고치는 중인 파일은 거절하고, 이 대화가 고친 기록이 없는 파일은 답에 적는다 (PR 4)', async () => {
    chats = new AgentChats({ dir, runner, others: { codex: runner }, limit: 4, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, folders: (c) => sets[c.rid]! })
    execFileSync('git', ['init', '-q'], { cwd: dir })
    for (const [k, v] of [['user.name', 't'], ['user.email', 't@example.com']]) execFileSync('git', ['config', k!, v!], { cwd: dir })
    for (const f of ['mine', 'shell', 'theirs']) fs.writeFileSync(path.join(dir, f), f)
    edits = [path.join(dir, 'mine'), path.join(os.tmpdir(), 'outside')]
    const id = chats.create({ rid: 'p', text: '첫째', mode: 'auto', agent: 'codex' }).id
    await idle(id)
    expect(chats.get(id)!.changed).toEqual(['mine'])
    edits = ['theirs']
    const busy = chats.create({ rid: 'p', text: 'hold', title: '다른 일', mode: 'auto', agent: 'codex' }).id
    await vi.waitFor(() => expect(chats.get(busy)!.claims).toEqual(['theirs']))
    await expect(chats.commitFiles(id, { files: ['mine', 'theirs'], message: 'm' })).rejects.toThrow('theirs (다른 일)')
    await expect(chats.commitFiles(id, { files: ['Theirs'], message: 'm' })).rejects.toThrow(/Theirs/) // 맥에서는 같은 파일이다
    await vi.waitFor(() => expect(go).toBeTruthy()); go!(); await idle(busy)
    if (process.platform === 'darwin' && process.env.SANDBOX_RUNTIME !== '1') return // 이 시험의 벽은 가짜라 진짜 격리에서는 git이 돌 곳을 모른다 (scripts/trial/codex-wall.mjs가 본다)
    expect(await chats.commitFiles(id, { files: ['mine', 'shell'], message: 'm' })).toMatchObject({ others: ['shell'] })
  })

  it('쉬는 대화: 폴더를 빼면 바로 닫고 다음 차례부터 막는다. 다른 환경의 대화는 그대로다', async () => {
    const p = await open('p'), other = await open('_central')
    await idle(p); await idle(other)
    expect([texts(p), texts(other)]).toEqual([['read'], ['read']])
    sets.p = { read: ['/x/a'], write: [], files: [] }
    chats.foldersChanged()
    await vi.waitFor(() => expect(ended).toBe(1))
    chats.send(p, { text: '둘째' }); chats.send(other, { text: '둘째' })
    await vi.waitFor(() => { expect(texts(p)).toEqual(['read', 'refused']); expect(texts(other)).toEqual(['read', 'read']) })
    expect(seen.length).toBe(3)
    expect(seen.at(-1)!.folders).toMatchObject({ read: ['/x/a'] })
  })
  it('환경의 MCP 서버를 바꾸면 그 환경의 Claude 대화만 다시 연다. 하던 차례는 끊지 않는다', async () => {
    chats = new AgentChats({ dir, runner, others: { codex: runner }, limit: 4, project: () => ({ repo: dir, title: 'p' }), readable: () => ['/x/b'], extraDirs: () => [], notify: () => {}, folders: (c) => sets[c.rid]! })
    const p = await open('p'), central = await open('_central'), codex = chats.create({ rid: 'p', text: '첫째', mode: 'auto', agent: 'codex' }).id
    for (const id of [p, central, codex]) await idle(id)
    const say = async (id: string) => { const n = texts(id).length; chats.send(id, { text: '다음' }); await vi.waitFor(() => expect(texts(id)).toHaveLength(n + 1)); await idle(id) }
    chats.toolsChanged(['project'])
    await vi.waitFor(() => expect(ended).toBe(1))
    for (const id of [central, codex]) await say(id)
    expect(seen).toHaveLength(3)
    await say(p); expect(seen).toHaveLength(4)
    chats.send(p, { text: 'hold' }); await vi.waitFor(() => expect(go).toBeTruthy())
    chats.toolsChanged(['project']); expect(ended).toBe(1)
    go!(); await vi.waitFor(() => expect(ended).toBe(2))
    await say(p); expect(seen).toHaveLength(5)
  })
  it('일하는 대화: 하던 차례는 끊지 않고, 끝나면 닫아 다음 차례부터 막는다', async () => {
    const p = await open('p', 'hold')
    await vi.waitFor(() => expect(go).toBeTruthy())
    sets.p = { read: ['/x/a'], write: [], files: [] }
    chats.foldersChanged()
    expect(ended).toBe(0)
    go!()
    await vi.waitFor(() => expect(ended).toBe(1))
    expect(texts(p)).toEqual(['read'])
    chats.send(p, { text: '둘째' })
    await vi.waitFor(() => expect(texts(p)).toEqual(['read', 'refused']))
  })
  it('쉬지만 뒤에서 명령이 도는 대화: 바로 닫지 않고, 명령이 끝나면 닫아 다음 지시부터 막는다', async () => {
    tasks = 1
    const p = await open('p'); await idle(p)
    sets.p = { read: ['/x/a'], write: [], files: [] }
    chats.foldersChanged()
    await new Promise((r) => setTimeout(r, 20)); expect(ended).toBe(0)
    tasks = 0; go!()
    await vi.waitFor(() => expect(ended).toBe(1), { timeout: 8_000 })
    chats.send(p, { text: '둘째' })
    await vi.waitFor(() => expect(texts(p)).toEqual(['read', 'refused']))
    expect([seen.length, ended]).toEqual([2, 1])
  }, 15_000)
  it('더한 폴더는 다음 지시부터 듣고, 바뀐 것이 없으면 같은 실행을 이어 쓴다', async () => {
    sets.p = { read: ['/x/a'], write: [], files: [] }
    const p = await open('p'); await idle(p)
    chats.foldersChanged(); chats.send(p, { text: '둘째' })
    await vi.waitFor(() => expect(texts(p)).toEqual(['refused', 'refused']))
    expect(seen.length).toBe(1)
    await idle(p)
    sets.p = { read: ['/x/a', '/x/b'], write: [], files: [] }
    chats.foldersChanged(); expect(ended).toBe(0)
    chats.send(p, { text: '셋째' })
    await vi.waitFor(() => expect(texts(p)).toEqual(['refused', 'refused', 'read']))
    expect(seen.length).toBe(2)
  })
  it('스킬 폴더나 다른 환경의 폴더만 바뀌면 다시 열지 않고, 폴더를 추가해도 뒤에서 명령이 돌면 끝난 뒤에 다시 연다', async () => {
    tasks = 1; sets.p = { read: ['/x/a'], write: [], files: [] }
    const p = await open('p'); await idle(p)
    sets.p = { read: ['/x/a'], write: [], files: ['/s'], roots: ['/r'] }
    chats.foldersChanged(); expect(ended).toBe(0)
    sets.p = { ...sets.p, read: ['/x/a', '/x/b'] }
    chats.foldersChanged(); chats.send(p, { text: '둘째' }); await new Promise((r) => setTimeout(r, 20))
    expect([seen.length, ended]).toEqual([1, 0])
    tasks = 0; go!()
    await vi.waitFor(() => expect(texts(p)).toEqual(['refused', 'refused']))
    await idle(p); chats.send(p, { text: '셋째' })
    await vi.waitFor(() => expect(texts(p).at(-1)).toBe('read')); expect(seen.length).toBe(2)
  })
  it('처음 붙인 파일도 열 때의 읽는 폴더 안에 있다: 뒤에서 명령이 돌아도 읽고, 쉬는 대화도 다시 열지 않는다 (12/27)', async () => {
    const at = (c: string) => path.join(fs.realpathSync(dir), 'temp', c)
    const uploads = new ChatUploads(path.join(dir, 'up'), { make: (c) => { fs.mkdirSync(at(c), { recursive: true }); return at(c) }, at })
    chats = new AgentChats({ dir, runner, limit: 4, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: () => {}, folders: (c) => sets[c.rid]!, uploads })
    for (const held of [1, 0]) {
      tasks = held; seen = []
      const p = await open('p'); await idle(p)
      chats.send(p, { text: '이 파일을 봐', attach: [{ kind: 'upload', ref: uploads.add('a.csv', Buffer.from('1,2')).ref, label: 'a.csv' }] })
      if (held) go!()
      await vi.waitFor(() => expect(texts(p)).toHaveLength(2)); await idle(p)
      const ref = chats.get(p)!.items.flatMap((i) => (i.kind === 'user' ? i.attach ?? [] : []))[0]!.ref
      expect(fs.readFileSync(ref, 'utf8')).toBe('1,2')
      expect(seen.map((x) => x.folders!.read.some((d) => ref.startsWith(`${d}/`)))).toEqual([true])
    }
  })
  it('「읽기」로 낮춘 폴더는 대화에 한 번 알리고, 벽을 세우지 못해 열지 않은 것은 비정상 종료로 세지 않는다', async () => {
    sets.p = { read: ['/x/b'], write: [], files: [], lowered: [{ path: '/x/b', why: 'WHY' }] }
    const p = await open('p'); await idle(p); chats.send(p, { text: '둘째' }); await vi.waitFor(() => expect(texts(p)).toHaveLength(2))
    const errors = (id: string) => chats.get(id)!.items.flatMap((i) => (i.kind === 'error' ? [[i.text, !!i.crash]] : []))
    expect(errors(p)).toEqual([['/x/b: WHY', false]])
    fail = new WallError(409, 'OLD'); const q = await open('p'); await vi.waitFor(() => expect(chats.get(q)!.state).toBe('error'))
    expect(errors(q)).toEqual([['OLD', false]])
    fail = new Error('X'); const r = await open('p'); await vi.waitFor(() => expect(chats.get(r)!.state).toBe('error')); expect(errors(r)).toEqual([['X', true]])
  })
  it('벽을 세우지 않은 대화는 폴더가 바뀌어도 닫지 않고 전과 같이 판정한다 (C8)', async () => {
    walled = false
    const p = await open('p'); await idle(p)
    sets.p = { read: [], write: [], files: [] }
    chats.foldersChanged(); chats.send(p, { text: '둘째' })
    await vi.waitFor(() => expect(texts(p)).toEqual(['read', 'read']))
    expect([seen.length, ended]).toEqual([1, 0])
  })
})

describe.skipIf(process.platform === 'win32')('환경의 폴더 API', () => {
  let tmp = '', cfg = '', a = '', b = ''
  beforeEach(() => {
    vi.spyOn(process, 'getuid').mockReturnValue(7) // 격리 안에서 돌리면 임시 폴더가 진짜 번호의 대화 임시 폴더 안이다
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-enva-'))); cfg = path.join(tmp, 'cfg'); a = path.join(tmp, 'a'); b = path.join(tmp, 'b')
    for (const d of [cfg, a, b, path.join(tmp, 'app')]) fs.mkdirSync(d)
    execFileSync('git', ['init', '-q'], { cwd: b })
  })
  afterEach(() => { vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true }) })
  const start = () => buildApp({ configDir: cfg, appRepo: { root: path.join(tmp, 'app'), running: 'x' } } as Parameters<typeof buildApp>[0])
  const call = async (app: ReturnType<typeof buildApp>, method: 'GET' | 'POST', url: string, payload?: object, headers: Record<string, string> = {}) => {
    const r = await app.inject({ method, url: `/api/settings/env-folders${url}`, headers, ...(payload && { payload }) })
    return { code: r.statusCode, body: r.json() as EnvFoldersView & { error?: string } }
  }
  const of = (v: EnvFoldersView, env: string) => v.envs.find((e) => e.env === env)!.folders

  it('한 환경에 더한 폴더는 그 환경에만 있고, 앱을 다시 켜도 남고, 빼면 사라진다', async () => {
    let app = start()
    try {
      // 격리를 끈 컴퓨터에서는 폴더가 쓰이지 않는다고 알린다 (화면이 그 말을 보인다)
      vi.stubEnv('RW_AGENT_SANDBOX', '0')
      expect((await call(app, 'GET', '')).body.envs).toEqual(['central', 'project', 'app'].map((env) => ({ env, walls: false, folders: [], net: { all: true, packages: true, sites: [] }, blocked: [] })))
      vi.unstubAllEnvs()
      expect((await call(app, 'POST', '', { env: 'project', path: a, access: 'read' })).code).toBe(200)
      const v = (await call(app, 'POST', '', { env: 'app', path: b, access: 'write' })).body
      expect([of(v, 'project'), of(v, 'app'), of(v, 'central')]).toEqual([[{ path: a, access: 'read' }], [{ path: b, access: 'write' }], []])
      // 같은 폴더를 다시 더하면 권한만 바뀐다
      expect(of((await call(app, 'POST', '', { env: 'project', path: `${a}/`, access: 'write' })).body, 'project')).toEqual([{ path: a, access: 'write' }])
    } finally { await app.close() }
    app = start()
    try {
      expect(of((await call(app, 'GET', '')).body, 'app')).toEqual([{ path: b, access: 'write' }])
      const v = (await call(app, 'POST', '/remove', { env: 'project', path: a })).body
      expect([of(v, 'project'), of(v, 'app')]).toEqual([[], [{ path: b, access: 'write' }]])
      fs.rmSync(b, { recursive: true, force: true })
      expect(of((await call(app, 'GET', '')).body, 'app')[0]!.problem).toBeTruthy()
    } finally { await app.close() }
  })
  it('상위 폴더가 있으면 하위는 넣지 않고 알리며, 수정할 수 있게 되는 하위는 확인한 뒤에만 합친다', async () => {
    const app = start(), up = path.join(tmp, 'up'), at = (n: string) => path.join(up, n), add = async (p: string, access: string, more = {}) => (await call(app, 'POST', '', { env: 'project', path: p, access, ...more })).body
    for (const d of [up, at('x'), at('y')]) fs.mkdirSync(d)
    try {
      await add(at('x'), 'read'); await add(at('y'), 'write')
      let v = await add(up, 'write')
      expect(v.said).toEqual({ confirm: [at('x')] }); expect(of(v, 'project')).toHaveLength(2)
      v = await add(up, 'write', { merge: [at('x')] })
      expect(v.said).toEqual({ merged: [at('x'), at('y')] }); expect(of(v, 'project')).toEqual([{ path: up, access: 'write' }])
      v = await add(at('x'), 'read')
      expect(v.said).toEqual({ covered: up, editable: true }); expect(of(v, 'project')).toHaveLength(1)
      // 제거해서 수정할 수 있게 되는 「읽기」 폴더도 확인받는다
      await call(app, 'POST', '/remove', { env: 'project', path: up }); await add(at('x'), 'read'); await add(up, 'read')
      const cfg = (await call(app, 'GET', '')).body; expect(of(cfg, 'project')).toEqual([{ path: up, access: 'read' }])
      const reg = app.registry; reg.setEnvFolders({ project: [{ path: up, access: 'write' }, { path: at('x'), access: 'read' }] })
      v = (await call(app, 'POST', '/remove', { env: 'project', path: at('x') })).body
      expect(v.said).toEqual({ confirm: [at('x')] }); expect(of(v, 'project')).toHaveLength(2)
      v = (await call(app, 'POST', '/remove', { env: 'project', path: at('x'), merge: [at('x')] })).body
      expect(v.said).toBeUndefined(); expect(of(v, 'project')).toEqual([{ path: up, access: 'write' }])
      // 다른 환경에는 듣지 않는다
      expect(of((await call(app, 'POST', '', { env: 'app', path: at('x'), access: 'read' })).body, 'app')).toHaveLength(1)
      expect((await call(app, 'GET', '')).body.said).toBeUndefined()
    } finally { await app.close() }
  })
  it('더할 수 없는 폴더는 400과 까닭으로 거절하고, 에이전트가 부르면 403이다. 아무것도 적지 않는다 (C3)', async () => {
    const app = start()
    try {
      const link = path.join(tmp, 'link'); fs.symlinkSync(cfg, link)
      for (const p of [cfg, link, tmp, path.join(tmp, 'app'), os.homedir(), path.join(os.homedir(), '.ssh'), '/', 'a', path.join(tmp, 'none')]) {
        const r = await call(app, 'POST', '', { env: 'project', path: p, access: 'read' })
        expect(r.code, p).toBe(400); expect(r.body.error, p).toBeTruthy()
      }
      expect((await call(app, 'POST', '', { env: 'central', path: a, access: 'write' })).code).toBe(400)
      for (const [url, body] of [['', { env: 'project', path: a, access: 'read' }], ['/remove', { env: 'project', path: a }]] as const) expect((await call(app, 'POST', url, body, { 'x-rw-agent': 'claude' })).code).toBe(403)
      expect((await call(app, 'GET', '')).body.envs.every((e) => !e.folders.length)).toBe(true)
    } finally { await app.close() }
  })
})
