// 에이전트가 노트를 옮길 때 생길 수 있는 일들 (12/28, routes/agentMoves.ts · mcpNoteMove.ts · agentMoveLine.ts)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { AgentMoveBody, AgentMoved, AgentRenameBody, AgentRenamed, MovedLine } from '@rw/core/contract/agentMove'
import type { Chat, ChatItem } from '@rw/core/contract/agentChats'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import YAML from 'yaml'
import type { AgentRunner, RunInput } from './agentChats.js'
import { buildApp } from './app.js'
import { createMcpServer } from './mcp.js'
import { withRepoLock } from './repoLock.js'

const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'agent-moves-')), apps: ReturnType<typeof buildApp>[] = [], seen: RunInput[] = []
afterAll(async () => { for (const a of apps) await a.close(); fs.rmSync(tmp, { recursive: true, force: true }) })
const runner: AgentRunner = async function* (input) { seen.push(input); yield { type: 'session', id: 's1' }; yield { type: 'text', text: 'ok' }; yield { type: 'result', ok: true } }

const g = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trimEnd()
const put = (root: string, f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text) }
const get = (root: string, f: string) => fs.readFileSync(path.join(root, f), 'utf8')
const has = (root: string, f: string) => fs.existsSync(path.join(root, f))
const file = (id: string, topic?: string) => `workbench/${topic ? `topics/${topic}` : 'notes'}/${id}/note.md`
const note = (root: string, id: string, name: string, body: string, more: Record<string, unknown> = {}) => { put(root, file(id), body); put(root, `workbench/notes/${id}/note.yaml`, YAML.stringify({ name, ...more })) }
const snapshot = (root: string): Record<string, string> => Object.fromEntries(fs.readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => !f.startsWith('.git') && fs.statSync(path.join(root, f)).isFile()).sort().map((f) => [f, get(root, f)]))

let n = 0, app: ReturnType<typeof buildApp>, lib: string, a: string, b: string, A: string, B: string, chat: string
const AGENT = { 'x-rw-agent': 'claude-code' }
const post = (url: string, payload: object, headers: Record<string, string> = {}) => app.inject({ method: 'POST', url, payload, headers })
const move = async (body: AgentMoveBody, status = 200): Promise<AgentMoved> => { const r = await post('/api/agent-moves', { agent: 'claude-code', ...body }, AGENT); expect(r.statusCode, r.body).toBe(status); return r.json() }
const refused = async (body: AgentMoveBody): Promise<string> => { const before = [snapshot(lib), snapshot(a), snapshot(b)], r = await move(body, 409); expect([snapshot(lib), snapshot(a), snapshot(b)]).toEqual(before); return JSON.stringify(r) }
const chatOf = async (): Promise<Chat> => (await app.inject({ url: `/api/agent-chats/${chat}` })).json().chat
const lines = async () => (await chatOf()).items.filter((x: ChatItem): x is MovedLine => x.kind === 'moved')
const open = async (body: object): Promise<string> => {
  const r = await post('/api/agent-chats', { text: '안녕', ...body })
  expect(r.statusCode, r.body).toBe(200)
  const id = String(r.json().chat.id)
  await vi.waitFor(async () => expect((await app.inject({ url: `/api/agent-chats/${id}` })).json().chat.state).toBe('idle'))
  return id
}
const undo = (line: string, headers?: Record<string, string>) => post(`/api/agent-chats/${chat}/moved-undo`, { line }, headers)

beforeEach(async () => {
  n++
  const dir = (name: string) => path.join(tmp, `${name}-${n}`)
  lib = dir('lib'); a = dir('alpha'); b = dir('beta')
  app = buildApp({ configDir: dir('config'), agentRunner: runner })
  apps.push(app)
  put(lib, 'subjects.yaml', 'graph:\n  name: Graph Theory\n')
  for (const [root, title] of [[a, 'Alpha'], [b, 'Beta']] as const) {
    put(root, 'workbench/research.yaml', `title: ${title}\ntopics: [t]\n`)
    put(root, 'workbench/topics/t/topic.yaml', 'title: Topic T\n')
  }
  note(a, 'lemma', 'Main lemma', 'Uses [[Setup]].\n')
  note(a, 'setup', 'Setup', 'Then [[Main lemma]].\n')
  for (const root of [lib, a, b]) { g(path.dirname(root), 'init', '-q', '-b', 'main', root); g(root, 'config', 'user.name', 'Researcher'); g(root, 'config', 'user.email', 'me@example.com'); g(root, 'add', '.'); g(root, 'commit', '-qm', 'init') }
  const add = async (root: string) => { const r = await post('/api/researches', { path: root }); expect(r.statusCode, r.body).toBe(200); return String(r.json().id) }
  A = await add(a); B = await add(b)
  app.registry.setLibrary(lib)
  for (const root of [a, b]) if (g(root, 'status', '--porcelain')) { g(root, 'add', '.'); g(root, 'commit', '-qm', 'app files') }
  chat = await open({ rid: A, scope: { kind: 'project', also: [B] } })
})

describe('대화에 보이고 되돌린다', () => {
  it('어디서 어디로 갔는지와 링크를 고친 노트를 줄로 남기고, 사용자만 한 번 되돌린다. 되돌린 것은 다음 말에 전한다', async () => {
    const before = [snapshot(a), snapshot(b)]
    const r = await move({ rid: A, doc: file('lemma'), to: { rid: B, group: 't' }, chat })
    expect(r).toMatchObject({ title: 'Main lemma', from: { rid: A, doc: file('lemma'), place: 'Alpha › 주제 없음' }, to: { rid: B, doc: file('lemma', 't'), place: 'Beta › Topic T' }, links: [{ rid: A, title: 'Setup' }], breaks: [], unread: [] })
    expect(has(a, file('lemma'))).toBe(false)
    const [line] = await lines()
    expect(line).toMatchObject({ title: 'Main lemma', from: r.from, to: r.to, links: r.links })
    // 새 자리의 노트도 이 대화가 고친 것으로 적는다
    expect((await chatOf()).changed).toContain(`${B}:${r.to.doc}`)
    expect((await undo(line!.id, AGENT)).statusCode).toBe(403)
    expect((await post('/api/docs/undo', { undo: line!.undo }, AGENT)).statusCode).toBe(403)
    expect(has(b, r.to.doc)).toBe(true)
    const back = await undo(line!.id)
    expect(back.statusCode, back.body).toBe(200)
    expect(back.json().skipped).toEqual([])
    expect((await chatOf()).changed).not.toContain(`${B}:${r.to.doc}`)
    expect([snapshot(a), snapshot(b)]).toEqual(before)
    expect((await lines())[0]).toMatchObject({ answer: 'undone' })
    expect((await undo(line!.id)).statusCode).toBe(409)
    seen.length = 0
    await post(`/api/agent-chats/${chat}/messages`, { text: '이어서' })
    await vi.waitFor(() => expect(seen.length).toBe(1))
    expect(JSON.stringify(seen[0]!.prompt)).toContain('undid your move')
  })

  it('옮긴 뒤 그 노트를 고쳤으면 되돌리지 않고 글을 지킨다', async () => {
    const r = await move({ rid: A, doc: file('lemma'), to: { rid: B, group: null }, chat })
    put(b, r.to.doc, 'Mine now.\n')
    expect((await undo((await lines())[0]!.id)).statusCode).toBe(409)
    expect(get(b, r.to.doc)).toBe('Mine now.\n')
    expect((await lines())[0]!.answer).toBeUndefined()
  })

  it('되돌릴 기록이 없어지면 줄에 그 표시가 붙는다', async () => {
    await move({ rid: A, doc: file('lemma'), to: { rid: B, group: null }, chat })
    const [line] = await lines()
    expect(line!.stale).toBeUndefined()
    expect((await post('/api/docs/undo', { undo: line!.undo })).statusCode).toBe(200)
    expect((await lines())[0]!.stale).toBe(true)
  })

  it('없는 대화면 아무것도 옮기지 않는다', async () => {
    const before = snapshot(a)
    const body = { rid: A, doc: file('lemma'), to: { rid: B, group: null } }
    expect((await post('/api/agent-moves', { ...body, chat: 'none' }, AGENT)).statusCode).toBe(404)
    expect((await post('/api/agent-moves', body, AGENT)).statusCode).toBe(400)
    expect(snapshot(a)).toEqual(before)
  })
})

describe('도구를 거치지 않고 불러도 대화의 권한을 넘지 못한다', () => {
  it('읽기 전용 · 계획 승인 전 · 고르지 않은 프로젝트 · 라이브러리', async () => {
    put(lib, 'concepts/Main idea.md', '---\ntitle: Main idea\n---\nx\n')
    const before = [snapshot(lib), snapshot(a), snapshot(b)]
    const body = { rid: A, doc: file('lemma'), to: { rid: A, group: 't' } }
    const also = { kind: 'project', also: [B] }
    await move({ ...body, chat: await open({ rid: A, scope: also, write: 'read' }) }, 403)
    await move({ ...body, chat: await open({ rid: A, scope: also, mode: 'plan' }) }, 403)
    const alone = await open({ rid: A })
    await move({ ...body, to: { rid: B, group: null }, chat: alone }, 403)
    await move({ ...body, rid: B, chat: alone }, 403)
    await move({ ...body, to: { rid: '_library', group: null }, chat }, 403)
    // 노트 하나로 좁힌 대화: 옮길 곳도 범위로 본다
    await move({ ...body, chat: await open({ rid: A, scope: { kind: 'note', target: file('lemma') } }) }, 403)
    await move({ rid: '_library', doc: 'concepts/Main idea', to: { rid: A, group: null }, chat }, 403)
    // 대소문자를 다르게 적은 id는 없는 노트다
    await move({ rid: '_library', doc: 'concepts/MAIN IDEA', to: { rid: '_library', group: 'graph' }, chat: await open({ rid: '_library' }) }, 404)
    expect([snapshot(lib), snapshot(a), snapshot(b)]).toEqual(before)
  })
})

describe('이어서 옮긴다', () => {
  it('서로 잇는 노트 둘을 옮겨도 링크가 이어지고, 앞의 것만 되돌리면 그 뒤에 바뀐 노트를 알린다', async () => {
    await move({ rid: A, doc: file('lemma'), to: { rid: B, group: null }, chat })
    await move({ rid: A, doc: file('setup'), to: { rid: B, group: null }, chat })
    const at = (id: string) => `#/r/${B}/w/${encodeURIComponent(file(id))}`
    expect(get(b, file('setup'))).toBe(`Then [Main lemma](${at('lemma')}).\n`)
    expect(get(b, file('lemma'))).toContain(`(${at('setup')})`)
    const [first, second] = await lines()
    // lemma의 글은 setup을 옮기며 또 바뀌었다: 뒤의 것부터 되돌린다
    expect((await undo(first!.id)).statusCode).toBe(409)
    expect((await undo(second!.id)).statusCode).toBe(200)
    expect((await undo(first!.id)).statusCode).toBe(200)
    expect(get(a, file('lemma'))).toBe('Uses [[Setup]].\n')
    expect(get(a, file('setup'))).toBe('Then [[Main lemma]].\n')
  })

  it('주제를 바꿔 자리가 달라진 노트를 옛 경로로 부르면 지금 경로를 알리고 옮기지 않는다', async () => {
    const r = await move({ rid: A, doc: file('lemma'), to: { rid: A, group: 't' }, chat })
    expect(r.to).toMatchObject({ doc: file('lemma', 't'), place: 'Alpha › Topic T' })
    expect(await refused({ rid: A, doc: file('lemma'), to: { rid: B, group: null }, chat })).toContain(file('lemma', 't'))
    expect(await refused({ rid: A, doc: file('lemma', 't'), to: { rid: A, group: 't' }, chat })).toContain('이미')
    expect(await lines()).toHaveLength(1)
  })
})

describe('옮기지 않는다', () => {
  it('잠긴 노트 · 메인 노트 · LaTeX 노트 · 검토하지 않은 고침이 있는 노트 · 같은 이름이 있는 곳 · 없는 주제', async () => {
    note(a, 'frozen', 'Frozen', 'x\n', { locked: true })
    note(a, 'main', 'Main', 'x\n')
    fs.appendFileSync(path.join(a, 'workbench/research.yaml'), `main: ${file('main')}\n`)
    put(a, 'workbench/notes/tex/main.tex', '\\section{T}\nText\n')
    put(a, 'workbench/notes/tex/note.yaml', 'name: Tex\n')
    note(b, 'twin', 'Main lemma', 'Mine.\n')
    const to = { rid: B, group: null }
    expect(await refused({ rid: A, doc: file('frozen'), to, chat })).toContain('잠긴')
    expect(await refused({ rid: A, doc: file('main'), to, chat })).toContain('메인 노트')
    expect(await refused({ rid: A, doc: 'workbench/notes/tex/main.tex', to, chat })).toContain('LaTeX')
    expect(await refused({ rid: A, doc: file('lemma'), to, chat })).toContain('같은 이름')
    await move({ rid: A, doc: file('setup'), to: { rid: B, group: 'gone' }, chat }, 409)
    const hash = (await app.inject({ url: `/api/researches/${A}/docs/body?doc=${encodeURIComponent(file('setup'))}` })).json().hash
    const wrote = await post('/api/agent-edits/write', { target: { kind: 'note', rid: A, file: file('setup') }, baseHash: hash, edits: [{ old: 'Then', new: 'After that', reason: 'r' }], agent: 'claude-code' }, AGENT)
    expect(wrote.statusCode, wrote.body).toBe(200)
    expect(await refused({ rid: A, doc: file('setup'), to, chat })).toContain('검토')
    expect(await lines()).toEqual([])
  })

  it('끊기는 링크가 있으면 먼저 알리고, 그러라고 한 뒤에만 옮긴다', async () => {
    note(a, 'frozen', 'Frozen', 'See [[Main lemma]].\n', { locked: true })
    const body = { rid: A, doc: file('lemma'), to: { rid: B, group: null }, chat }
    expect(await refused(body)).toContain('Frozen')
    expect((await move({ ...body, breaks: true })).breaks).toMatchObject([{ title: 'Frozen', why: 'locked' }])
    expect(get(a, file('frozen'))).toBe('See [[Main lemma]].\n')
    expect((await lines())[0]!.breaks).toHaveLength(1)
  })

  it('쓰다가 실패하면 이미 바꾼 파일을 모두 되돌린다', async () => {
    const before = [snapshot(a), snapshot(b)]
    fs.chmodSync(path.join(a, 'workbench/notes/setup'), 0o555)
    try { expect((await post('/api/agent-moves', { rid: A, doc: file('lemma'), to: { rid: B, group: null }, chat }, AGENT)).statusCode).toBeGreaterThanOrEqual(400) } finally { fs.chmodSync(path.join(a, 'workbench/notes/setup'), 0o755) }
    expect([snapshot(a), snapshot(b)]).toEqual(before)
    expect(has(b, 'workbench/notes/lemma')).toBe(false)
    expect(await lines()).toEqual([])
  })
})

describe('다른 저장소와 다른 노트', () => {
  it('지금 열 수 없는 프로젝트는 링크를 확인하지 못했다고 알린다', async () => {
    const c = path.join(tmp, `gamma-${n}`)
    put(c, 'workbench/research.yaml', 'title: Gamma\n')
    expect((await post('/api/researches', { path: c })).statusCode).toBe(200)
    fs.renameSync(c, `${c}-away`)
    const r = await move({ rid: A, doc: file('lemma'), to: { rid: B, group: null }, chat })
    expect(r.unread).toHaveLength(1)
    expect(r.unread[0]).toContain('gamma')
  })

  it('검토를 기다리는 다른 노트의 링크도 고치고, 그 노트의 검토는 남는다', async () => {
    const doc = file('setup'), hash = (await app.inject({ url: `/api/researches/${A}/docs/body?doc=${encodeURIComponent(doc)}` })).json().hash
    note(a, 'setup', 'Setup', 'Then [[Main lemma]].\n\nLast.\n')
    g(a, '-c', 'user.name=Claude', '-c', 'user.email=claude@agents.emergence-workbench', 'commit', '-qam', 'agent text')
    expect(hash).toBeTruthy()
    const now = (await app.inject({ url: `/api/researches/${A}/docs/body?doc=${encodeURIComponent(doc)}` })).json().hash
    const wrote = await post('/api/agent-edits/write', { target: { kind: 'note', rid: A, file: doc }, baseHash: now, edits: [{ old: 'Last.', new: 'Last one.', reason: 'r' }], agent: 'claude-code' }, AGENT)
    expect(wrote.json().changes, wrote.body).toBe(1)
    await move({ rid: A, doc: file('lemma'), to: { rid: B, group: null }, chat })
    expect(get(a, doc)).toMatch(/^Then \[Main lemma\]\(#\/r\/.*\)\.\n\nLast one\.\n$/)
    // 검토할 것은 에이전트가 고친 문단 하나 그대로다: 앱이 고친 링크는 섞이지 않는다
    const { review } = (await app.inject({ url: `/api/agent-edits/review?key=${encodeURIComponent(`note:${A}:${doc}`)}` })).json()
    expect(review.hunks).toHaveLength(1)
    expect(JSON.stringify(review.hunks)).toContain('Last one.')
  })

  it('주제 폴더로 옮긴 노트의 검토와 제안은 지금 경로를 가리키고, key는 그대로다 (1/2 피드백)', async () => {
    const doc = file('setup'), now = file('setup', 't'), key = `note:${A}:${doc}`
    const hashNow = async () => (await app.inject({ url: `/api/researches/${A}/docs/body?doc=${encodeURIComponent(doc)}` })).json().hash
    const write = async (old: string, text: string) => post('/api/agent-edits/write', { target: { kind: 'note', rid: A, file: doc }, baseHash: await hashNow(), edits: [{ old, new: text, reason: 'r' }], agent: 'claude-code' }, AGENT)
    const list = async (url: string) => (await app.inject({ url })).json()
    put(a, doc, 'Then [[Main lemma]].\n\nLast.\n')
    g(a, '-c', 'user.name=Claude', '-c', 'user.email=claude@agents.emergence-workbench', 'commit', '-qam', 'agent text')
    put(a, doc, 'Then [[Main lemma]].\n\nLast.\n\nMine.\n')
    expect((await write('Last.', 'Last one.')).json().changes).toBe(1)
    expect((await write('Mine.', 'Yours.')).json().suggested).toBe(1)
    const at = (file: string) => ({ key, target: { kind: 'note', rid: A, file } })
    expect(await list(`/api/agent-edits?scope=${A}`)).toMatchObject({ reviews: [at(doc)], suggestions: [at(doc)] })
    // 기록(옛 경로)은 두고 폴더만 옮긴다: 이미 옮겨져 있던 노트와 같다. 목록의 캐시가 아직 옛 줄이어도 지금 경로다
    fs.renameSync(path.join(a, 'workbench/notes/setup'), path.join(a, 'workbench/topics/t/setup'))
    expect(await list(`/api/agent-edits?scope=${A}`)).toMatchObject({ reviews: [at(now)], suggestions: [at(now)] })
    expect((await list(`/api/agent-edits/suggestions?scope=${A}`)).suggestions).toMatchObject([at(now)])
    const { review } = await list(`/api/agent-edits/review?key=${encodeURIComponent(key)}`)
    expect(review).toMatchObject(at(now))
    // 지금 경로를 준 검토도 그대로 정한다
    expect((await post('/api/agent-edits/review', { key, hash: review.hash, hunk: review.hunks[0].id, action: 'accept' })).json().review).toBeNull()
  })

  const log = (root: string) => g(root, 'log', '-1', '--format=%an|%s')
  /** GitHub 자리의 저장소에 잇는다: 잇지 않은 저장소는 앱이 커밋하지 않는다 (pathsync.ts) */
  const online = () => { for (const root of [a, b]) { g(tmp, 'init', '-q', '--bare', '-b', 'main', `${root}.git`); g(root, 'remote', 'add', 'origin', `${root}.git`); g(root, 'push', '-q', '-u', 'origin', 'main') } }
  const settled = async () => { for (const root of [a, b, lib]) await withRepoLock(root, async () => undefined) }

  it('다른 프로젝트로 옮긴 것은 커밋하지 않는다: 커밋하지 않은 글이 에이전트의 것으로 올라가지 않고, 사용자의 문단은 옮긴 뒤에도 제안으로만 고쳐진다', async () => {
    online()
    put(a, file('lemma'), 'Uses [[Setup]].\n\nMy draft.\n')
    const heads = [a, b].map((r) => g(r, 'rev-parse', 'HEAD'))
    const { to } = await move({ rid: A, doc: file('lemma'), to: { rid: B, group: 't' }, chat })
    await settled()
    expect([a, b].map((r) => g(r, 'rev-parse', 'HEAD'))).toEqual(heads)
    const text = get(b, to.doc)
    expect(text).toContain('My draft.')
    const { hash } = (await app.inject({ url: `/api/researches/${B}/docs/body?doc=${encodeURIComponent(to.doc)}` })).json()
    const wrote = await post('/api/agent-edits/write', { target: { kind: 'note', rid: B, file: to.doc }, baseHash: hash, edits: [{ old: 'My draft.', new: 'Agent text.', reason: 'r' }], agent: 'claude-code' }, AGENT)
    expect(wrote.json().suggested, wrote.body).toBe(1)
    expect(get(b, to.doc)).toBe(text)
  }, 20_000)

  it('같은 프로젝트 안의 옮기기는 옮긴 파일만 에이전트 이름으로 커밋하고, 그 노트에 커밋하지 않은 고침이 있으면 커밋하지 않는다', async () => {
    online()
    put(a, 'private.txt', 'mine\n')
    await move({ rid: A, doc: file('lemma'), to: { rid: A, group: 't' }, chat })
    await vi.waitFor(() => expect(log(a)).toBe('Claude|Claude: move note Main lemma'), { timeout: 10_000 })
    await settled()
    expect(g(a, 'status', '--porcelain')).toBe('?? private.txt')
    expect(g(a, 'blame', '--line-porcelain', '--', file('lemma', 't'))).toContain('author Researcher')
    put(a, file('setup'), 'Mine, a draft. [[Main lemma]]\n')
    const head = g(a, 'rev-parse', 'HEAD')
    await move({ rid: A, doc: file('setup'), to: { rid: A, group: 't' }, chat })
    await settled()
    expect(g(a, 'rev-parse', 'HEAD')).toBe(head)
    expect(get(a, file('setup', 't'))).toContain('Mine, a draft.')
  }, 20_000)
})

describe('제목 바꾸기', () => {
  const rename = async (body: Partial<AgentRenameBody>, status = 200): Promise<AgentRenamed> => { const r = await post('/api/agent-renames', { rid: A, doc: file('lemma'), title: 'Key lemma', chat, ...body }, AGENT); expect(r.statusCode, r.body).toBe(status); return r.json() }
  const stays = async (body: Partial<AgentRenameBody>, status: number): Promise<string> => { const before = [snapshot(lib), snapshot(a), snapshot(b)], r = await rename(body, status); expect([snapshot(lib), snapshot(a), snapshot(b)]).toEqual(before); expect(await lines()).toEqual([]); return JSON.stringify(r) }

  it('제목과 옛 제목의 링크를 함께 바꾸고 커밋하지 않는다. 줄을 남기고 사용자만 되돌리며, 되돌린 것은 다음 말에 전한다', async () => {
    const before = snapshot(a), head = g(a, 'rev-parse', 'HEAD')
    const r = await rename({ title: ' Key   lemma ' })
    expect(r).toEqual({ rid: A, doc: file('lemma'), title: 'Key lemma', was: 'Main lemma', links: [{ rid: A, doc: file('setup'), title: 'Setup' }], breaks: [] })
    expect(YAML.parse(get(a, 'workbench/notes/lemma/note.yaml')).name).toBe('Key lemma')
    expect(get(a, file('setup'))).toBe('Then [[Key lemma]].\n')
    expect(g(a, 'rev-parse', 'HEAD')).toBe(head)
    const [line] = await lines()
    expect(line).toMatchObject({ title: 'Key lemma', was: 'Main lemma', from: { doc: file('lemma'), place: 'Alpha › 주제 없음' }, links: r.links })
    expect((await undo(line!.id, AGENT)).statusCode).toBe(403)
    expect((await undo(line!.id)).statusCode).toBe(200)
    expect(snapshot(a)).toEqual(before)
    // 노트의 자리는 그대로라 이 대화가 고친 곳으로 남는다
    expect((await chatOf()).changed).toContain(file('lemma'))
    seen.length = 0
    await post(`/api/agent-chats/${chat}/messages`, { text: '이어서' })
    await vi.waitFor(() => expect(seen.length).toBe(1))
    expect(JSON.stringify(seen[0]!.prompt)).toContain('undid your rename')
  })

  it('잠긴 노트 · 같은 제목의 다른 노트 · 지금 제목 · LaTeX 노트 · 없는 노트 · 빈 제목은 바꾸지 않는다', async () => {
    note(a, 'frozen', 'Frozen', 'x\n', { locked: true })
    put(a, 'workbench/notes/tex/main.tex', '\\section{T}\nText\n')
    put(a, 'workbench/notes/tex/note.yaml', 'name: Tex\n')
    expect(await stays({ doc: file('frozen') }, 423)).toContain('잠긴')
    expect(await stays({ title: 'setup' }, 409)).toContain('같은 제목')
    // 제목에 링크로 못 쓰는 글자가 있는 노트는 [[폴더 이름]]으로만 잇는다
    note(a, 'intro', 'Start [1]', 'x\n')
    expect(await stays({ title: 'Intro' }, 409)).toContain('폴더 이름')
    expect(await stays({ title: 'Main  lemma' }, 409)).toContain('이미')
    await stays({ doc: 'workbench/notes/tex/main.tex' }, 400)
    await stays({ doc: file('none') }, 404)
    await stays({ title: '  ' }, 400)
  })

  it('잠긴 노트의 링크가 끊기면 먼저 알리고, 그러라고 한 뒤에만 바꾼다', async () => {
    note(a, 'frozen', 'Frozen', 'See [[Main lemma]].\n', { locked: true })
    expect(await stays({}, 409)).toContain('Frozen')
    expect((await rename({ breaks: true })).breaks).toEqual([{ rid: A, doc: file('frozen'), title: 'Frozen' }])
    expect(get(a, file('frozen'))).toBe('See [[Main lemma]].\n')
    expect((await lines())[0]!.breaks).toMatchObject([{ title: 'Frozen', why: 'locked' }])
  })

  it('자기를 가리키는 링크도 고치고, 그 노트를 새 제목으로 알린다', async () => {
    note(a, 'lemma', 'Main lemma', 'See [[Main lemma]].\n')
    expect((await rename({})).links.map((l) => l.title).sort()).toEqual(['Key lemma', 'Setup'])
    expect(get(a, file('lemma'))).toBe('See [[Key lemma]].\n')
  })

  it('도구를 거치지 않고 불러도 대화의 권한을 넘지 못한다', async () => {
    const before = [snapshot(a), snapshot(b)], also = { kind: 'project', also: [B] }
    await rename({ chat: await open({ rid: A, scope: also, write: 'read' }) }, 403)
    await rename({ chat: await open({ rid: A, scope: also, mode: 'plan' }) }, 403)
    await rename({ chat: await open({ rid: A, scope: { kind: 'note', target: file('setup') } }) }, 403)
    await rename({ rid: B, chat: await open({ rid: A }) }, 403)
    await rename({ rid: '_library', doc: 'concepts/x' }, 403)
    await rename({ chat: 'none' }, 404)
    // 개념노트의 제목은 concept_edit가 바꾼다
    expect(JSON.stringify(await rename({ rid: '_library', doc: 'concepts/x', chat: await open({ rid: '_library' }) }, 400))).toContain('concept_edit')
    expect([snapshot(a), snapshot(b)]).toEqual(before)
  })

  it('링크가 바뀐 사용자의 문단은 사용자의 것으로 남아, 에이전트의 다음 고침이 제안이 된다', async () => {
    await rename({})
    const { hash } = (await app.inject({ url: `/api/researches/${A}/docs/body?doc=${encodeURIComponent(file('setup'))}` })).json()
    const wrote = await post('/api/agent-edits/write', { target: { kind: 'note', rid: A, file: file('setup') }, baseHash: hash, edits: [{ old: 'Then', new: 'After that', reason: 'r' }], agent: 'claude-code' }, AGENT)
    expect(wrote.json().suggested, wrote.body).toBe(1)
    expect(get(a, file('setup'))).toBe('Then [[Key lemma]].\n')
  })
})

describe('도구 note_move · note_rename', () => {
  const connect = async (o: { chat?: string } = {}, name = 'note_move') => {
    const f: typeof fetch = async (input, init) => {
      const u = new URL(String(input))
      const res = await app.inject({ method: init?.method === 'POST' ? 'POST' : 'GET', url: u.pathname + u.search, ...(init?.body !== undefined && { payload: String(init.body), headers: { 'content-type': 'application/json', ...AGENT } }) })
      return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
    }
    const [x, y] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://x', fetch: f, ...o }).connect(x)
    const client = new Client({ name: 'claude-code', version: '0' })
    await client.connect(y)
    return async (args: Record<string, unknown>) => JSON.stringify((await client.callTool({ name, arguments: args })).content)
  }

  it('note_rename은 옛 제목과 새 제목, 링크를 고친 노트를 알린다', async () => {
    const out = await (await connect({ chat }, 'note_rename'))({ project: A, file: file('lemma'), title: 'Key lemma' })
    for (const x of ['Main lemma', 'Key lemma', 'Setup', 'did not commit', 'Undo button']) expect(out).toContain(x)
  })

  it('라이브러리로 옮기면 개념노트의 id를, 프로젝트로 돌려놓으면 새 경로를 준다. 까닭이 있어 옮기지 못하면 그 까닭을 준다', async () => {
    // 라이브러리에서 꺼내거나 넣는 일은 라이브러리의 대화가 한다
    chat = await open({ rid: '_library', scope: { kind: 'project', also: [A, B] } })
    const call = await connect({ chat })
    const out = await call({ project: A, file: file('lemma'), to_project: '_library', to_group: 'graph' })
    expect(out).toContain('Alpha › 주제 없음 → 지식 라이브러리 › Graph Theory')
    expect(out).toContain('id concepts/Main lemma')
    expect(out).toContain('Undo button')
    expect(await call({ project: '_library', file: 'concepts/Main lemma', to_project: A, to_group: 't' })).toContain(file('main-lemma', 't'))
    expect(get(a, file('setup'))).toBe('Then [[Main lemma]].\n')
    expect(await lines()).toHaveLength(2)
    note(b, 'twin', 'Setup', 'Mine.\n')
    expect(await call({ project: A, file: file('setup'), to_project: B, to_group: null })).toContain('같은 이름')
    // 옮긴 줄을 남길 대화가 없는 앱 밖의 에이전트에게는 이 도구가 없다
    await expect((await connect())({ project: A, file: file('setup'), to_group: 't' }).then((x) => { if (/not found|disabled/i.test(x)) throw new Error(x) })).rejects.toThrow()
    expect(has(a, file('setup'))).toBe(true)
  })
})
