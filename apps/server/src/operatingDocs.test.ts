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
import { lockedNames } from './guideLocks.js'
import { hashOf } from './fsutil.js'
import { createMcpServer } from './mcp.js'
import { listOperatingDocs, OPERATING_NOTICE } from './operatingDocs.js'
import { listRules } from './projectFolders.js'
import { withRepoLock } from './repoLock.js'
import { removeTmp } from './testTmp.js'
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
// An agent's write is committed and pushed after the answer (routes/agentEdits.ts). Wait for that line of work before the folder goes: the push was still writing refs/remotes/origin
afterEach(async () => { await app.close(); await withRepoLock(repo, async () => undefined); await removeTmp(tmp) })

describe('화면이 쓰는 길 (명세 158 PR 2)', () => {
  type List = { docs: { file: string; folder: string | null; waiting: number; last: { commit: { authors: { name: string; agent: boolean }[] } | null; uncommitted: boolean } }[]; deeper: number }
  const list = async () => (await app.inject({ url: `${R}/operating-docs` })).json<List>()
  const save = (file: string, content: string, baseHash = hashOf(text(file))) => app.inject({ method: 'PUT', url: `${R}/manuscript/part`, payload: { file, content, baseHash } })
  const gone = (file: string, headers = {}) => app.inject({ method: 'DELETE', url: `${R}/project-docs?file=${encodeURIComponent(file)}`, headers })

  it('목록에 마지막에 고친 이, 기다리는 수정안, 보이지 않는 깊은 글의 수가 있다', async () => {
    const mine = put(`${OPS}/mine.md`, '# Mine\n\nMy text.\n'); put(`${OPS}/a/b/deep.md`, '# Deep\n'); commitAll()
    const file = await filled('Symbols', { folder: 'a' })
    await write(mine, [{ old: 'My text.', new: 'Other text.' }])
    const { docs, deeper } = await list(), at = (f: string) => docs.find((d) => d.file === f)!
    expect(deeper).toBe(1); expect(docs).toHaveLength(2)
    expect(at(mine)).toMatchObject({ folder: null, waiting: 1, last: { uncommitted: false, commit: { authors: [{ agent: false }] } } })
    expect(at(file)).toMatchObject({ folder: 'a', waiting: 0, last: { commit: { authors: [{ name: 'Claude', agent: true }] } } })
  })
  it('사용자가 저장한다. 읽은 뒤 바뀌었으면 쓰지 않는다', async () => {
    const file = put(`${OPS}/x.md`, '# X\n')
    expect((await save(file, '# X\n\nMore.\n')).statusCode).toBe(200); expect(text(file)).toBe('# X\n\nMore.\n')
    expect((await save(file, 'no', 'old')).statusCode).toBe(409); expect(text(file)).toBe('# X\n\nMore.\n')
    expect((await save('workbench/rules/style.md', 'no')).statusCode).not.toBe(200)
  })
  it('사용자가 옮기면 사용자의 커밋이 되고, 에이전트의 문단은 계속 에이전트의 것이다', async () => {
    const file = await filled()
    const moved = await call<{ file: string }>(`${R}/project-docs/move`, { file, side: 'operations', folder: 'Ref' })
    expect(moved.file).toBe(`${OPS}/Ref/symbols.md`); expect(g(repo, 'log', '-1', '--format=%an')).toBe('Researcher')
    expect(await write(moved.file, [{ old: 'First row.', new: 'New row.' }])).toMatchObject({ changes: 0 }); expect(text(moved.file)).toContain('New row.')
    await call(`${R}/project-docs/move`, { file: moved.file, side: 'operations', folder: null }, AGENT, 403)
  })
  it('지우면 휴지통으로 가고 원래 자리로 되살린다. 에이전트는 지우지 못한다', async () => {
    const file = put(`${OPS}/Ref/x.md`, '# X\n')
    expect((await gone(file, AGENT)).statusCode).toBe(403)
    const r = await gone(file); expect(r.statusCode, r.body).toBe(200); expect(fs.existsSync(abs(`${OPS}/Ref`))).toBe(false)
    expect(await call(`${R}/notes/trash/${r.json<{ id: string }>().id}/restore`, {})).toEqual({ path: file }); expect(text(file)).toBe('# X\n')
    expect((await gone('AGENTS.md')).statusCode).toBe(404)
  })
})

describe('폴더와 두 자리 (명세 158, 예전 시안)', () => {
  const RULES = 'workbench/rules', P = `${R}/project-docs`
  it('폴더째 지침으로 옮기면 규칙이 되고, 되돌려도 문단의 쓴 이가 그대로다', async () => {
    const file = await filled('Symbols', { folder: '표기' })
    const { docs } = await call<{ docs: { file: string }[] }>(`${P}/folder`, { side: 'operations', name: '표기', to: { side: 'rules', name: '표기' } })
    expect(docs.map((d) => d.file)).toEqual([`${RULES}/표기/symbols.md`]); expect(fs.existsSync(abs(`${OPS}/표기`))).toBe(false)
    const guides = (await app.inject({ url: `${R}/guides` })).json<{ files: { file: string }[] }>().files.map((f) => f.file)
    expect(guides).toContain(docs[0]!.file)
    expect(g(repo, 'log', '-1', '--format=%an')).toBe('Researcher')
    await call(`${P}/folder`, { side: 'rules', name: '표기', to: { side: 'operations', name: '표기' } })
    expect(await write(file, [{ old: 'First row.', new: 'New row.' }])).toMatchObject({ changes: 0 })
  })
  it('에이전트의 요청, 있는 폴더 이름, 잠긴 글, 글이 아닌 파일이 든 폴더는 거절하고 그대로 둔다 (C5 · C7)', async () => {
    put(`${OPS}/a/x.md`, '# X\n'); put(`${RULES}/a/y.md`, '# Y\n'); put(`${RULES}/b/z.md`, '---\nlocked: true\n---\n# Z\n'); put(`${OPS}/c/w.md`, '# W\n'); put(`${OPS}/c/data.csv`, '1')
    const move = (from: string, name: string, to: string, status: number, headers = {}) => call(`${P}/folder`, { side: from, name, to: { side: to, name } }, headers, status)
    await move('operations', 'a', 'rules', 403, AGENT); await move('operations', 'a', 'rules', 409); await move('rules', 'b', 'operations', 423); await move('operations', 'c', 'rules', 409)
    await call(P, { side: 'operations', title: 'New', folder: 'A', newFolder: true }, {}, 409)
    for (const f of [`${OPS}/a/x.md`, `${RULES}/a/y.md`, `${RULES}/b/z.md`, `${OPS}/c/w.md`]) expect(fs.existsSync(abs(f)), f).toBe(true)
  })
  it('제목을 바꾸면 파일 이름은 그대로다', async () => {
    const plain = put(`${OPS}/x.md`, '# X\n\nText.\n'), head = put(`${RULES}/y.md`, '---\ntitle: Y\nstatus: accepted\n---\n# Old\n')
    await call(`${P}/title`, { file: plain, title: '새 $1 이름' }); await call(`${P}/title`, { file: head, title: 'New' })
    expect(text(plain)).toBe('# 새 $1 이름\n\nText.\n'); expect(text(head)).toBe('---\ntitle: "New"\nstatus: accepted\n---\n# Old\n')
  })
  it('제목을 바꿔도 코드 블록 안의 「# 」 줄은 그대로고, 목록도 그것을 제목으로 읽지 않는다', async () => {
    const code = '```sh\n# install\nrun\n```\n', late = put(`${OPS}/x.md`, `${code}\n# Real\n\nText.\n`), none = put(`${OPS}/y.md`, `${code}~~~\n\`\`\`\n# no\n~~~\n`)
    const titles = listOperatingDocs(new Workbench(abs('workbench'))).map((d) => d.title)
    expect(titles).toEqual(['Real', 'y'])
    await call(`${P}/title`, { file: late, title: 'New' }); await call(`${P}/title`, { file: none, title: 'Made' })
    expect(text(late)).toBe(`${code}\n# New\n\nText.\n`); expect(text(none)).toBe(`# Made\n\n${code}~~~\n\`\`\`\n# no\n~~~\n`)
  })
  it.each([
    ['접은 글', 'title: >-\n  A long\n  name\nstatus: accepted', 'title: "New"\nstatus: accepted'],
    ['이어 쓴 글', 'status: accepted\ntitle: A long\n  name', 'status: accepted\ntitle: "New"'],
    ['따옴표로 이은 글', 'title: "A long\n  name" # note\nstatus: accepted', 'title: "New" # note\nstatus: accepted'],
    ['빈 값', 'title:\nstatus: accepted', 'title: "New"\nstatus: accepted'],
    ['다른 칸 안의 title', 'more:\n  title: inner\ntitle: Y', 'more:\n  title: inner\ntitle: "New"'],
  ])('여러 줄로 적은 title도 통째로 바꾼다: %s', async (_n, before, after) => {
    const file = put(`${RULES}/y.md`, `---\n${before}\n---\n# Old\n`)
    await call(`${P}/title`, { file, title: 'New' })
    expect(text(file)).toBe(`---\n${after}\n---\n# Old\n`)
  })
  it('검토하지 않은 제안이 있는 글과 그 폴더는 지우지 않는다: 옮기기와 같다', async () => {
    const file = put(`${OPS}/a/x.md`, '# X\n\nMy text.\n'); put(`${OPS}/a/y.md`, '# Y\n'); commitAll()
    await write(file, [{ old: 'My text.', new: 'Other text.' }])
    for (const url of [`${P}?file=${encodeURIComponent(file)}`, `${P}/folder?side=operations&name=a`]) expect((await app.inject({ method: 'DELETE', url })).statusCode, url).toBe(409)
    expect(text(file)).toContain('My text.')
    expect((await app.inject({ method: 'DELETE', url: `${P}?file=${encodeURIComponent(`${OPS}/a/y.md`)}` })).statusCode).toBe(200)
  })
  it('폴더를 지우면 글이 모두 휴지통에 가고, 되살릴 때 그새 생긴 글을 덮지 않는다', async () => {
    put(`${OPS}/a/x.md`, '# X\n'); put(`${OPS}/a/y.md`, '# Y\n')
    const r = await app.inject({ method: 'DELETE', url: `${P}/folder?side=operations&name=a` }); expect(r.statusCode, r.body).toBe(200); expect(fs.existsSync(abs(`${OPS}/a`))).toBe(false)
    put(`${OPS}/a/y.md`, '# Newer\n')
    await call(`${R}/notes/trash/${r.json<{ id: string }>().id}/restore`, {})
    expect([text(`${OPS}/a/x.md`), text(`${OPS}/a/y.md`), text(`${OPS}/a/y-2.md`)]).toEqual(['# X\n', '# Newer\n', '# Y\n'])
  })
  it('폴더 안의 잠긴 규칙도 잠긴 지침이다', () => {
    put(`${RULES}/b/z.md`, '---\nlocked: true\n---\n# Z\n')
    expect(lockedNames(repo)).toContain(`${RULES}/b/z.md`)
  })
})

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
