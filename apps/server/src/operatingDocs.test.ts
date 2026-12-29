// 운영 문서 (명세 158 PR 1): 자리, 검토 없이 바로 쓰는 고침과 사용자의 문단, 운영 안에서 옮기기, 에이전트에게 붙이는 말
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { AgentMoved } from '@rw/core/contract/agentMove'
import type { FileCommit } from '@rw/core/contract/history'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentRunner } from './agentChats.js'
import { generateStatus } from './agentStatus.js'
import { buildApp } from './app.js'
import { hashOf } from './fsutil.js'
import { createMcpServer } from './mcp.js'
import { listOperatingDocs, OPERATING_NOTICE } from './operatingDocs.js'
import { listRules } from './projectFolders.js'
import { Workbench } from './workbench.js'

const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
const AGENT = { 'x-rw-agent': 'claude-code' }
const R = '/api/researches/p', OPS = 'workbench/operations'

const runner: AgentRunner = async function* () { yield { type: 'session', id: 's1' }; yield { type: 'text', text: 'ok' }; yield { type: 'result', ok: true } }

let tmp: string, repo: string, app: ReturnType<typeof buildApp>, chat: string
const abs = (f: string) => path.join(repo, f)
const text = (f: string) => fs.readFileSync(abs(f), 'utf8')
const put = (f: string, body: string) => { fs.mkdirSync(path.dirname(abs(f)), { recursive: true }); fs.writeFileSync(abs(f), body); return f }
const commitAll = () => { g(repo, 'add', '.'); g(repo, 'commit', '-qm', 'mine'); g(repo, 'push', '-q') }
const post = (url: string, payload: object, headers = {}) => app.inject({ method: 'POST', url, headers, payload })
const call = async <T>(url: string, payload: object, headers = {}, status = 200): Promise<T> => { const r = await post(url, payload, headers); expect(r.statusCode, r.body).toBe(status); return r.json<T>() }
const make = (title: string, more: object = {}, status = 200) => call<{ file: string; title: string; folder: string | null }>(`${R}/operating-docs`, { title, ...more }, AGENT, status)
const write = (file: string, edits: object[]) => call<{ changes: number; suggested?: number }>('/api/agent-edits/write', { target: { kind: 'note', rid: 'p', file }, baseHash: hashOf(text(file)), edits, agent: 'claude-code' }, AGENT)
const lists = async () => { const r = (await app.inject({ url: '/api/agent-edits?scope=p' })).json<{ reviews: object[]; suggestions: { before: string }[] }>(); return { reviews: r.reviews.length, suggestions: r.suggestions.map((s) => s.before) } }
const move = (doc: string, group: string | null, status = 200, rid = 'p') => call<AgentMoved & { error?: string }>('/api/agent-moves', { rid: 'p', doc, to: { rid, group }, chat, agent: 'claude-code' }, AGENT, status)
const settled = async (f: string) => { for (let i = 0; i < 100 && g(repo, 'status', '--porcelain', '--', f); i++) await new Promise((r) => setTimeout(r, 50)); expect(g(repo, 'status', '--porcelain', '--', f)).toBe('') }
const status = () => generateStatus(new Workbench(abs('workbench')))
/** 에이전트가 만들고 채운 글 */
const filled = async (title = 'Symbols', more: object = {}) => {
  const { file } = await make(title, more)
  await write(file, [{ old: text(file), new: `# ${title}\n\nFirst row.\n\nSecond row.\n` }])
  await settled(file)
  return file
}

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-ops-')); repo = path.join(tmp, 'mac')
  const remote = path.join(tmp, 'r.git')
  g(tmp, 'init', '-q', '--bare', '-b', 'main', remote); g(tmp, 'clone', '-q', remote, repo)
  g(repo, 'config', 'user.name', 'Researcher'); g(repo, 'config', 'user.email', 'me@example.com')
  put('workbench/research.yaml', 'title: P\n'); put('workbench/rules/style.md', '# Style\n\nShort.\n')
  g(repo, 'add', '.'); g(repo, 'commit', '-qm', 'init'); g(repo, 'push', '-q', '-u', 'origin', 'main')
  fs.mkdirSync(path.join(tmp, 'config')); fs.writeFileSync(path.join(tmp, 'config/config.yaml'), `researches:\n  - id: p\n    path: ${repo}\n`)
  app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner }); await app.ready()
  chat = (await call<{ chat: { id: string } }>('/api/agent-chats', { rid: 'p', text: 'x' })).chat.id
  await vi.waitFor(async () => expect((await app.inject({ url: `/api/agent-chats/${chat}` })).json().chat.state).toBe('idle'))
})
afterEach(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) })

describe('자리', () => {
  it('맨 위와 한 겹 폴더의 글만 읽고, 규칙과 섞이지 않는다 (C1)', () => {
    put(`${OPS}/terms.md`, '# Terms\n'); put(`${OPS}/표기/symbols.md`, '---\ntitle: Symbols\n---\n'); put(`${OPS}/표기/deep/x.md`, '# X\n'); put(`${OPS}/.hidden/x.md`, '# X\n')
    fs.symlinkSync(abs('workbench/rules'), abs(`${OPS}/link`)); fs.symlinkSync(abs('workbench/rules/style.md'), abs(`${OPS}/style2.md`))
    const wb = new Workbench(abs('workbench'))
    expect(listOperatingDocs(wb)).toEqual([{ file: `${OPS}/terms.md`, title: 'Terms', folder: null }, { file: `${OPS}/표기/symbols.md`, title: 'Symbols', folder: '표기' }])
    expect(listRules(wb).map((r) => r.file)).toEqual(['workbench/rules/style.md'])
  })
  it('새 글은 운영 폴더 밖이나 두 겹 폴더, 이미 있는 이름에 만들지 않는다', async () => {
    expect(await make('File guide', { folder: 'Files' })).toEqual({ file: `${OPS}/Files/file-guide.md`, title: 'File guide', folder: 'Files' })
    expect((await make('기호표', { file: 'symbols.md' })).file).toBe(`${OPS}/symbols.md`)
    expect((await make('용어')).file).toBe(`${OPS}/doc.md`); expect((await make('안내', { folder: 'files' })).file).toBe(`${OPS}/Files/doc-2.md`)
    for (const folder of ['../rules', 'a/b', '..', '.x', ' ']) await make('X', { folder }, 400)
    for (const file of ['../rules/x.md', 'X.md', 'x.txt']) await make('X', { file }, 400)
    await make('X', { file: 'symbols.md', folder: 'Files' }, 409); await make('X', { file: 'style.md' }, 409)
    expect(fs.readdirSync(abs('workbench/rules'))).toEqual(['style.md'])
  })
  it('운영 폴더가 규칙을 가리키는 링크면 읽지도 쓰지도 않는다', async () => {
    fs.symlinkSync(abs('workbench/rules'), abs(OPS))
    await make('X', {}, 403)
    const r = await post('/api/agent-edits/write', { target: { kind: 'note', rid: 'p', file: `${OPS}/style.md` }, baseHash: hashOf(text('workbench/rules/style.md')), edits: [{ old: 'Short.', new: 'Long.' }] }, AGENT)
    expect(r.statusCode).toBe(403); expect(text('workbench/rules/style.md')).toContain('Short.')
  })
})

describe('고침', () => {
  it('에이전트는 자기 글을 바로 고치고 수정 검토는 늘지 않는다 (C2)', async () => {
    const file = await filled()
    expect(await write(file, [{ old: 'First row.', new: 'First row, fixed.' }])).toMatchObject({ changes: 0 })
    expect(text(file)).toContain('First row, fixed.'); expect(await lists()).toEqual({ reviews: 0, suggestions: [] })
    await settled(file)
    expect(g(repo, 'log', '-1', '--format=%an', '--', file)).toBe('Claude')
  })
  it('사용자의 문단과 누가 썼는지 모르는 문단은 파일을 그대로 두고 제안한다 (C3)', async () => {
    const file = await filled()
    put(file, text(file).replace('Second row.', 'My row.')); commitAll()
    expect(await write(file, [{ old: 'My row.\n', new: '' }])).toMatchObject({ suggested: 1 })
    expect(text(file)).toContain('My row.')
    const unknown = put(`${OPS}/unknown.md`, '# Unknown\n\nNobody knows.\n')
    expect(await write(unknown, [{ old: 'Nobody knows.', new: 'Changed.' }])).toMatchObject({ suggested: 1 })
    expect(text(unknown)).toContain('Nobody knows.'); expect((await lists()).suggestions).toHaveLength(2)
  })
  it('읽은 뒤 바뀐 글은 덮어쓰지 않는다', async () => {
    const file = await filled()
    expect((await post('/api/agent-edits/write', { target: { kind: 'note', rid: 'p', file }, baseHash: hashOf('old'), edits: [{ old: 'First row.', new: 'x' }] }, AGENT)).statusCode).toBe(409)
  })
  it('버전 기록에서 앞의 글로 되돌리고, 되돌린 에이전트의 글은 계속 에이전트의 글이다 (C9)', async () => {
    const file = await filled(), was = text(file)
    await write(file, [{ old: 'First row.', new: 'Wrong.' }]); await settled(file)
    const { commits } = (await app.inject({ url: `${R}/history?path=${encodeURIComponent(file)}` })).json<{ commits: FileCommit[] }>()
    await call(`${R}/history/restore`, { path: file, commit: commits[1]!.hash }, AGENT, 403)
    await call(`${R}/history/restore`, { path: file, commit: commits[1]!.hash }); expect(text(file)).toBe(was)
    await settled(file)
    expect(await write(file, [{ old: 'First row.', new: 'Better.' }])).toMatchObject({ changes: 0 }); expect((await lists()).suggestions).toEqual([])
  })
})

describe('에이전트가 옮기기', () => {
  it('운영 안의 다른 폴더로 옮기고, 고치는 법과 문단의 쓴 이가 그대로다 (C1 · C6 · C11)', async () => {
    const file = await filled()
    put(file, text(file).replace('Second row.', 'My row.')); commitAll()
    const was = text(file), { to } = await move(file, '표기')
    expect(to.doc).toBe(`${OPS}/표기/symbols.md`); expect(text(to.doc)).toBe(was); expect(fs.existsSync(abs(file))).toBe(false)
    expect(g(repo, 'status', '--porcelain')).toBe('')
    expect(await write(to.doc, [{ old: 'First row.', new: 'First, again.' }])).toMatchObject({ changes: 0 })
    expect(await write(to.doc, [{ old: 'My row.', new: 'Changed.' }])).toMatchObject({ suggested: 1 })
    expect(text(to.doc)).toContain('First, again.'); expect(text(to.doc)).toContain('My row.')
  })
  it('사용자가 대화에서 되돌린다', async () => {
    const file = await filled(), { to } = await move(file, 'A')
    const line = (await app.inject({ url: `/api/agent-chats/${chat}` })).json<{ chat: { items: { kind: string; id?: string }[] } }>().chat.items.find((x) => x.kind === 'moved')
    await call(`/api/agent-chats/${chat}/moved-undo`, { line: line?.id }, AGENT, 403)
    await call(`/api/agent-chats/${chat}/moved-undo`, { line: line?.id })
    expect(fs.existsSync(abs(file))).toBe(true); expect(fs.existsSync(path.dirname(abs(to.doc)))).toBe(false)
  })
  it('운영 밖 · 두 겹 폴더 · 같은 이름 · 같은 자리 · 기다리는 제안이 있으면 옮기지 않는다 (C5 · C7 · C11)', async () => {
    const file = await filled()
    for (const to of ['../rules', 'a/b', '..']) await move(file, to, 400)
    await move(file, null, 409); await move(file, null, 403, '_library')
    put(`${OPS}/A/symbols.md`, '# Other\n'); await move(file, 'A', 409); fs.rmSync(abs(`${OPS}/A`), { recursive: true })
    put(file, text(file).replace('Second row.', 'My row.')); commitAll()
    await write(file, [{ old: 'My row.', new: 'Changed.' }])
    expect((await move(file, 'A', 409)).error).toBeTruthy()
    expect(fs.existsSync(abs(file))).toBe(true); expect(fs.readdirSync(abs('workbench/rules'))).toEqual(['style.md'])
  })
  it('규칙과 노트를 운영 문서로 옮기는 요청은 거절한다 (C5 · C11)', async () => {
    const note = put('workbench/notes/n/note.md', '# N\n'); put('workbench/notes/n/note.yaml', 'name: N\n'); put(`${OPS}/a.md`, '# A\n')
    await move('workbench/rules/style.md', null, 404); await move('workbench/rules/style.md', 'operations', 404)
    for (const to of ['operations', '../operations', OPS]) await move(note, to, 400)
    expect(fs.existsSync(abs(note))).toBe(true); expect(fs.readdirSync(abs(OPS))).toEqual(['a.md'])
  })
})

describe('에이전트가 읽는 것', () => {
  it('STATUS에는 제목과 경로만, 지시가 아니라는 말과 함께 적는다 (C4)', async () => {
    const before = await status()
    expect(before).not.toContain('운영 문서')
    put(`${OPS}/표기/symbols.md`, '# Symbols\n\nSECRET BODY\n')
    const s = await status()
    expect(s).toContain('## 운영 문서 1'); expect(s).toContain(`- \`${OPS}/표기/symbols.md\` · Symbols`); expect(s).toContain(OPERATING_NOTICE); expect(s).not.toContain('SECRET BODY')
  })
  it('「문서 관리 방식」 글이 있으면 경로를, 없으면 주 대화가 제안하라는 안내를 보인다 (C12)', async () => {
    put(`${OPS}/a.md`, '# A\n')
    expect(await status()).toContain('주 대화가 `guide_propose`로 `workbench/rules/documents.md`를 제안한다')
    put('workbench/rules/documents.md', '# 문서 관리 방식\n')
    const s = await status()
    expect(s).toContain('> 문서 관리 방식: `workbench/rules/documents.md`'); expect(s).not.toContain('주 대화가 `guide_propose`로')
  })
  it('MCP로 만들고 읽고 고친다. rules에는 본문이 없다 (C4)', async () => {
    const f: typeof fetch = async (url, init) => {
      const u = new URL(String(url)), r = await app.inject({ method: (init?.method ?? 'GET') as 'GET', url: u.pathname + u.search, headers: Object.fromEntries(new Headers(init?.headers)), ...(init?.body ? { payload: String(init.body) } : {}) })
      return new Response(r.body, { status: r.statusCode, headers: { 'content-type': 'application/json' } })
    }
    const [a, b] = InMemoryTransport.createLinkedPair(), c = new Client({ name: 'claude-code', version: '1' })
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f }).connect(a); await c.connect(b)
    const tool = async (name: string, args: object) => ((await c.callTool({ name, arguments: { project: 'p', ...args } })).content as { text: string }[])[0]!.text
    expect(await tool('note_new', { name: '기호표', operations: { folder: '표기', file: 'symbols.md' } })).toContain(`${OPS}/표기/symbols.md`)
    const file = `${OPS}/표기/symbols.md`, read = await tool('note_read', { file })
    expect(read).toContain(OPERATING_NOTICE)
    expect(await tool('note_edit', { file, baseHash: /hash: (\S+)/.exec(read)![1], edits: [{ old: '# 기호표', new: '# 기호표\n\nSECRET BODY', reason: 'fill' }] })).not.toContain('NOT written')
    expect(text(file)).toBe('# 기호표\n\nSECRET BODY\n')
    expect(await tool('rules', {})).not.toContain('SECRET BODY')
    expect(await tool('note_read', { file: 'workbench/operations/../rules/style.md' })).not.toContain('Short.')
  })
})
