// 작업 노트 (명세 156 PR 2): 노트가 작업에 딸리는 길, 검토 없이 바로 쓰는 고침, 옮기기, 버전 기록의 되돌리기
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { DocMovePlaces, DocMovePlan } from '@rw/core/contract/docs'
import type { FileCommit } from '@rw/core/contract/history'
import type { NoteRow, TopicsOverview } from '@rw/core/contract/notes'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { buildApp } from './app.js'
import { bodyHash } from './conceptNotes.js'
import { hashOf } from './fsutil.js'

const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
const until = async (ok: () => boolean) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 100)); expect(ok()).toBe(true) }
const AGENT = { 'x-rw-agent': 'claude-code' }
const CHAT = 'chat-1'
const R = '/api/researches/p'

let tmp: string, repo: string, app: ReturnType<typeof buildApp>, task: string
const abs = (f: string) => path.join(repo, f)
const text = (f: string) => fs.readFileSync(abs(f), 'utf8')
const yaml = (f: string) => YAML.parse(fs.readFileSync(path.join(path.dirname(abs(f)), 'note.yaml'), 'utf8')) as Record<string, unknown>
const put = (id: string, body: string, head: Record<string, unknown> = {}) => {
  const f = `workbench/notes/${id}/note.md`
  fs.mkdirSync(path.dirname(abs(f)), { recursive: true })
  fs.writeFileSync(abs(f), body); fs.writeFileSync(path.join(path.dirname(abs(f)), 'note.yaml'), YAML.stringify({ name: id, ...head }))
  return f
}
const commitAll = () => { g(repo, 'add', '.'); g(repo, 'commit', '-qm', 'mine'); g(repo, 'push', '-q') }
const call = async <T>(method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object, headers = {}, status = 200): Promise<T> => {
  const r = await app.inject({ method, url, headers, ...(payload && { payload }) })
  expect(r.statusCode, r.body).toBe(status)
  return r.json<T>()
}
const rows = async () => (await call<{ notes: NoteRow[] }>('GET', `${R}/notes`)).notes
const rowIs = async (file: string, want: Partial<NoteRow>) => { for (let i = 0; ; i++) { const n = (await rows()).find((x) => x.file === file); try { expect(n).toMatchObject(want); return n! } catch (e) { if (i > 40) throw e; await new Promise((r) => setTimeout(r, 100)) } } }
const made = (name: string, more: object = { chat: CHAT }) => call<{ path: string; task?: string }>('POST', `${R}/notes`, { kind: 'note', name, ...more }, AGENT)
const write = (file: string, edits: object[]) => call<{ changes: number; suggested?: number }>('POST', '/api/agent-edits/write', { target: { kind: 'note', rid: 'p', file }, baseHash: hashOf(text(file)), edits, agent: 'claude-code' })
const lists = async () => { const r = await call<{ reviews: { key: string }[]; suggestions: { key: string; before: string }[] }>('GET', '/api/agent-edits?scope=p'); return { reviews: r.reviews.length, suggestions: r.suggestions.map((s) => s.before) } }
const commits = async (file: string) => (await call<{ commits: FileCommit[] }>('GET', `${R}/history?path=${encodeURIComponent(file)}`)).commits
const settled = (file: string, k: number) => until(() => g(repo, 'log', '--format=%h', '--', file).split('\n').filter(Boolean).length === k && !g(repo, 'status', '--porcelain', '--', file))
const restore = (file: string, commit: string, headers = {}) => app.inject({ method: 'POST', url: `${R}/history/restore`, headers, payload: { path: file, commit } })
const places = (file: string) => call<DocMovePlaces>('GET', `${R}/docs/move?doc=${encodeURIComponent(file)}`)
const move = async (file: string, to: object) => {
  const p = await call<DocMovePlan>('POST', `${R}/docs/move/preview`, { doc: file, to })
  expect(p.refuse).toBeUndefined()
  return call<{ doc: string }>('POST', `${R}/docs/move`, { doc: file, to, plan: p.plan })
}

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-tasknote-')); repo = path.join(tmp, 'mac')
  const remote = path.join(tmp, 'r.git')
  g(tmp, 'init', '-q', '--bare', '-b', 'main', remote); g(tmp, 'clone', '-q', remote, repo)
  g(repo, 'config', 'user.name', 'Researcher'); g(repo, 'config', 'user.email', 'me@example.com')
  fs.mkdirSync(abs('workbench/topics/t'), { recursive: true })
  fs.writeFileSync(abs('workbench/research.yaml'), 'title: P\ntask-format: 2\ntopics: [t]\n'); fs.writeFileSync(abs('workbench/topics/t/topic.yaml'), 'title: Topic T\n')
  g(repo, 'add', '.'); g(repo, 'commit', '-qm', 'init'); g(repo, 'push', '-q', '-u', 'origin', 'main')
  const other = path.join(tmp, 'other'); fs.mkdirSync(path.join(other, 'workbench'), { recursive: true }); fs.writeFileSync(path.join(other, 'workbench/research.yaml'), 'title: Other\n')
  fs.mkdirSync(path.join(tmp, 'library/concepts'), { recursive: true }); fs.mkdirSync(path.join(tmp, 'config'))
  fs.writeFileSync(path.join(tmp, 'config/config.yaml'), `library: ${path.join(tmp, 'library')}\nresearches:\n  - id: p\n    path: ${repo}\n  - id: o\n    path: ${other}\n`)
  app = buildApp({ configDir: path.join(tmp, 'config') }); await app.ready()
  const { task: x } = await call<{ task: { id: string; file: string } }>('POST', `${R}/tasks`, { title: 'Check colours', task: 'Count.', endCondition: 'A table.' })
  task = x.id
  const f = abs(`workbench/tasks/${task}.md`)
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/^format: 2$/m, `format: 2\nchat: ${CHAT}`))
  commitAll()
})
afterEach(async () => { await app.close(); await until(() => { try { fs.rmSync(tmp, { recursive: true, force: true }); return true } catch { return false } }) })

describe('보고 노트 (명세 156 PR 6)', () => {
  it('보고가 링크한 같은 작업의 노트를 나온 순서로 준다. 다른 작업의 노트와 그림은 빠진다 (C21)', async () => {
    const [a, b] = [put('a', 'A', { task }), put('b', 'B', { task, name: '둘째' })]
    put('loose', 'L')
    const report = put('r', '먼저 [[둘째]], [[loose]], ![그림](x.png), 그다음 [첫째](../a/note.md)와 [[둘째]]', { task, kind: 'summary' })
    const all = await rows()
    expect(all.find((n) => n.file === report)).toMatchObject({ reads: [b, a], task })
    expect(all.find((n) => n.file === a)?.reads).toBeUndefined()
    expect(all.find((n) => n.file === a)?.madeAt).toBeGreaterThan(0)
  })
  it('보고 노트의 「기록」에서 묻고 에이전트의 답을 받는다 (C22)', async () => {
    put('r', '보고', { task, kind: 'summary' })
    const at = `${R}/comments/note-r`
    const q = (await call<{ entry: { id: string } }>('POST', at, { kind: '질문', title: '보고', text: '왜 12개까지인가요?' })).entry
    await call('POST', `${at}/${q.id}/answers`, { by: 'claude-code', body: '그 위는 경우가 너무 많습니다.' }, AGENT)
    const file = await call<{ comments: { id: string; answers?: { text: string }[] }[] }>('GET', at)
    expect(JSON.stringify(file.comments.find((c) => c.id === q.id))).toContain('경우가 너무 많습니다')
  })
})

describe('노트가 작업에 딸린다', () => {
  it('작업을 맡은 대화가 만든 노트는 작업 노트이고, 주제와 「주제 없는 노트」에 세지 않는다 (C5)', async () => {
    const mine = await made('How to list graphs'), loose = await made('Loose', { chat: 'another' })
    expect(mine.task).toBe(task); expect(loose.task).toBeUndefined()
    expect(yaml(mine.path)).toMatchObject({ task }); expect(yaml(loose.path)).not.toHaveProperty('task')
    expect(mine.path).toMatch(/^workbench\/notes\//)
    await rowIs(mine.path, { task, topics: [] })
    const o = await call<TopicsOverview>('GET', `${R}/topics/overview`)
    expect([o.loose.notes, o.topics[0]?.notes]).toEqual([1, 0])
  })
  it('닫은 작업에는 새 노트가 딸리지 않는다', async () => {
    await call('POST', `${R}/tasks/${task}/close`, { kind: 'drop' })
    expect((await made('After closing')).task).toBeUndefined()
  })
  it('작업 파일이 없어지면 노트는 「주제 없는 노트」로 보인다', async () => {
    const f = put('orphan', '# A\n', { task: '2026-01-01-gone' })
    const row = await rowIs(f, { topics: [] })
    expect(row.task).toBeUndefined()
    expect((await call<TopicsOverview>('GET', `${R}/topics/overview`)).loose.notes).toBe(1)
  })
  it('task가 없는 노트는 읽어도 자리와 파일이 그대로다 (C8)', async () => {
    const f = put('old', '# Old\n\nText.\n', { topics: ['t'] }), was = [text(f), JSON.stringify(yaml(f))]
    await rowIs(f, { topics: ['t'] })
    expect([text(f), JSON.stringify(yaml(f))]).toEqual(was)
  })
})

describe('옮기기', () => {
  it('받는 곳에 작업이 보이고, 고르면 그 작업에 딸리고 주제에서 빠진다 (C27)', async () => {
    const f = put('step', '# Step\n', { topics: ['t'] })
    await rowIs(f, { topics: ['t'] })
    expect((await places(f)).tasks).toEqual([{ id: task, title: 'Check colours', notes: 0 }])
    const { doc } = await move(f, { rid: 'p', group: null, task })
    expect(yaml(doc)).toEqual({ name: 'step', task })
    const now = await places(doc)
    expect(now.here).toEqual({ rid: 'p', group: null, task }); expect(now.tasks[0]?.notes).toBe(1)
  })
  it('주제로 옮기면 task가 남고, 「주제 없음」으로 옮기면 뗀다', async () => {
    const { path: f } = await made('Result')
    const { doc } = await move(f, { rid: 'p', group: 't' })
    expect(yaml(doc)).toMatchObject({ topics: ['t'], task }); expect(yaml(doc)).not.toHaveProperty('checked')
    const back = await move(doc, { rid: 'p', group: null })
    expect(yaml(back.doc)).not.toHaveProperty('task')
  })
  it('다른 프로젝트로 옮기면 task를 뺀다', async () => {
    const { path: f } = await made('Goes away')
    const { doc } = await move(f, { rid: 'o', group: null })
    expect(fs.readFileSync(path.join(tmp, 'other', path.dirname(doc), 'note.yaml'), 'utf8')).not.toContain('task')
  })
  it('머리말 고치기로는 작업에서 떼기만 한다', async () => {
    const { path: f } = await made('Head'), { hash } = await rowIs(f, { task })
    expect((await app.inject({ method: 'PATCH', url: `${R}/notes/head`, payload: { file: f, patch: { task: 'x' }, baseHash: hash } })).statusCode).toBe(400)
    await call('PATCH', `${R}/notes/head`, { file: f, patch: { topics: [], task: null }, baseHash: hash })
    expect(yaml(f)).not.toHaveProperty('task')
  })
})

describe('작업 노트의 고침 (C6)', () => {
  const agentNote = async () => {
    const { path: f } = await made('Draft')
    await settled(f, 1)
    await write(f, [{ old: text(f), new: '# Draft\n\nFirst claim.\n\nSecond claim.\n' }])
    await settled(f, 2)
    return f
  }
  it('에이전트의 글은 바로 반영하고 수정 검토가 늘지 않으며, 사용자의 문단은 제안이 된다', async () => {
    const f = await agentNote()
    expect(await lists()).toEqual({ reviews: 0, suggestions: [] })
    // 커밋이 끝나기 전에 잇달아 고쳐도 자기 글이다
    expect(await write(f, [{ old: 'First claim.', new: 'First claim, sharper.' }])).toMatchObject({ changes: 0 })
    expect(await write(f, [{ old: 'First claim, sharper.', new: 'First claim, final.' }])).toMatchObject({ changes: 0 })
    await settled(f, 4)
    fs.writeFileSync(abs(f), text(f).replace('Second claim.', 'My own second claim.')); commitAll()
    expect(await write(f, [{ old: 'My own second claim.', new: 'Changed.' }])).toMatchObject({ suggested: 1 })
    expect(await lists()).toEqual({ reviews: 0, suggestions: ['My own second claim.'] })
    expect(text(f)).toContain('First claim, final.')
  })
  it.each([['확인함', (b: string) => ({ checked: { at: '2026-12-01', hash: bodyHash(b) } })], ['확인 뒤 고침', () => ({ checked: { at: '2026-12-01', hash: 'old' } })], ['해결', () => ({ state: 'done' })], ['잠금', () => ({ locked: true })]] as const)('%s인 작업 노트는 모두 제안이다', async (_, head) => {
    const f = await agentNote(), y = path.join(path.dirname(abs(f)), 'note.yaml')
    fs.writeFileSync(y, YAML.stringify({ ...yaml(f), ...head(text(f)) }))
    expect(await write(f, [{ old: 'First claim.', new: 'Changed.' }])).toMatchObject({ suggested: 1 })
    expect(text(f)).toContain('First claim.')
  })
  it('주제의 노트는 지금처럼 수정 검토에 오른다', async () => {
    const { path: f } = await made('Loose', { chat: 'another' })
    await settled(f, 1)
    await write(f, [{ old: text(f), new: '# Loose\n\nText.\n' }])
    expect((await lists()).reviews).toBe(1)
  })
  it('커밋하지 못하면 버전 기록에 남지 않으므로 수정 검토에 올린다', async () => {
    const f = await agentNote()
    g(repo, 'checkout', '-q', '-b', 'side')
    await write(f, [{ old: 'First claim.', new: 'On a branch.' }])
    for (let i = 0; i < 50 && !(await lists()).reviews; i++) await new Promise((r) => setTimeout(r, 100))
    expect((await lists()).reviews).toBe(1)
  })
  it('버전 기록에서 앞의 글로 되돌린다. 에이전트의 요청은 거절하고, 되돌린 에이전트의 글은 계속 에이전트의 글이다 (C28)', async () => {
    const f = await agentNote(), was = text(f)
    await write(f, [{ old: 'First claim.', new: 'Wrong claim.' }])
    await settled(f, 3)
    const at = (await commits(f))[1]!.hash
    expect((await restore(f, at, AGENT)).statusCode).toBe(403)
    expect(text(f)).toContain('Wrong claim.')
    expect((await restore(f, at)).statusCode).toBe(200)
    expect(text(f)).toBe(was)
    await settled(f, 4)
    expect((await commits(f))[0]!.authors.map((a) => a.agent)).toEqual([false, true])
    expect(await write(f, [{ old: 'First claim.', new: 'Better claim.' }])).toMatchObject({ changes: 0 })
    expect(await lists()).toEqual({ reviews: 0, suggestions: [] })
  })
  it('되돌린 곳에 사용자의 문단이 있으면 사용자의 글로 남고, 올리지 않은 고침이 있거나 작업 노트가 아니면 되돌리지 않는다', async () => {
    const f = await agentNote()
    fs.writeFileSync(abs(f), text(f).replace('Second claim.', 'My own second claim.')); commitAll()
    const mine = (await commits(f))[0]!.hash
    fs.writeFileSync(abs(f), text(f).replace('My own second claim.', 'Lost.')); commitAll()
    expect((await restore(f, mine)).statusCode).toBe(200)
    await settled(f, 5)
    expect(await write(f, [{ old: 'My own second claim.', new: 'Changed.' }])).toMatchObject({ suggested: 1 })
    fs.appendFileSync(abs(f), '\nNot published.\n')
    expect((await restore(f, mine)).statusCode).toBe(409)
    expect(text(f)).toContain('Not published.')
    const other = put('plain', '# A\n\nOne.\n'); commitAll()
    fs.writeFileSync(abs(other), '# A\n\nTwo.\n'); commitAll()
    expect((await restore(other, (await commits(other))[1]!.hash)).statusCode).toBe(409)
    expect(text(other)).toContain('Two.')
  })
})
