// 작업의 글을 사용자가 직접 고친다 (명세 156 PR 5): 1절의 저장과 승인, 2–4절에서 사용자의 문단을 지키는 제안, 주장의 문장 고치기
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { EditSuggestion } from '@rw/core/contract/agentEdits'
import type { Report2Reply, Task } from '@rw/core/contract/tasks'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'

const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
const until = async (ok: () => boolean) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 100)); expect(ok()).toBe(true) }
const AGENT = { 'x-rw-agent': 'claude-code' }, R = '/api/researches/p'

let tmp: string, repo: string, app: ReturnType<typeof buildApp>
const call = async <T>(method: 'GET' | 'POST' | 'PUT', url: string, payload?: object, headers = {}, status = 200): Promise<T> => {
  const r = await app.inject({ method, url, headers, ...(payload && { payload }) })
  expect(r.statusCode, r.body).toBe(status)
  return r.json<T>()
}
const read = async (id: string) => { const { task } = await call<{ task: Task }>('GET', `${R}/tasks/${id}`); return { ...task, v2: task.v2!, s: task.v2!.sections! } }
const report = (body: object, status = 200) => call<Report2Reply>('POST', `${R}/task-reports`, body, AGENT, status)
const again = async (id: string, body: object) => report({ taskId: id, baseHash: (await read(id)).v2.reportHash, ...body })
const put = (id: string, what: string, body: object, status = 200, headers = {}) => call<{ task: Task }>('PUT', `${R}/tasks/${id}/${what}`, body, headers, status)
const suggestions = async () => (await call<{ suggestions: EditSuggestion[] }>('GET', '/api/agent-edits?scope=p')).suggestions
const decide = (id: string, take: boolean, more = {}) => call('POST', '/api/agent-edits/suggestions', { id, take, ...more })
const committed = () => until(() => !g(repo, 'status', '--porcelain', '--', 'workbench/tasks'))
const PLAN = { goal: 'Count colours.', endCondition: ['A table.'], plan: 'Write it.\n\nRun it.' }
const PARTS = ['First finding.', 'Second finding.', 'Third finding.']

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-taskown-')); repo = path.join(tmp, 'mac')
  const remote = path.join(tmp, 'r.git')
  g(tmp, 'init', '-q', '--bare', '-b', 'main', remote); g(tmp, 'clone', '-q', remote, repo)
  g(repo, 'config', 'user.name', 'Researcher'); g(repo, 'config', 'user.email', 'me@example.com')
  fs.mkdirSync(path.join(repo, 'workbench')); fs.writeFileSync(path.join(repo, 'workbench/research.yaml'), 'title: P\ntask-format: 2\n')
  g(repo, 'add', '.'); g(repo, 'commit', '-qm', 'init'); g(repo, 'push', '-q', '-u', 'origin', 'main')
  fs.mkdirSync(path.join(tmp, 'config')); fs.writeFileSync(path.join(tmp, 'config/config.yaml'), `researches:\n  - id: p\n    path: ${repo}\n`)
  app = buildApp({ configDir: path.join(tmp, 'config') }); await app.ready()
})
afterEach(async () => { await app.close(); await until(() => { try { fs.rmSync(tmp, { recursive: true, force: true }); return true } catch { return false } }) })

describe('1절의 저장과 승인 (C12)', () => {
  it('「저장」은 글만 쓰고 승인 전으로 남는다. 「저장하고 승인」은 승인한다. 승인한 뒤의 「저장」은 승인을 그대로 둔다', async () => {
    const { taskId: id } = await report({ title: 'Colours', plan: PLAN })
    const plan = (await read(id)).s.plan
    await put(id, 'plan', { text: plan.replace('A table.', 'A table and a figure.'), baseHash: (await read(id)).v2.reportHash })
    const saved = await read(id)
    expect(saved.s.plan).toContain('A table and a figure.')
    expect(saved.v2).toMatchObject({ planBy: 'agent' }); expect(saved.v2.planConfirmedAt).toBeUndefined()
    await put(id, 'plan', { text: saved.s.plan, approve: true, baseHash: saved.v2.reportHash })
    const ok = await read(id)
    expect(ok.v2.planBy).toBe('user'); expect(ok.v2.planConfirmedAt).toBeTruthy()
    await put(id, 'plan', { text: `${ok.s.plan}\n\nMore.`, baseHash: ok.v2.reportHash })
    expect((await read(id)).v2).toMatchObject({ planBy: 'user', planConfirmedAt: ok.v2.planConfirmedAt })
  })
  it('승인 전에 사용자가 고친 문단은 에이전트가 계획을 다시 내도 그대로이고 제안이 생긴다', async () => {
    const { taskId: id } = await report({ title: 'Colours', plan: PLAN })
    await committed()
    const t = await read(id)
    await put(id, 'plan', { text: t.s.plan.replace('Run it.', 'Run it twice.'), baseHash: t.v2.reportHash })
    const r = await again(id, { plan: { ...PLAN, endCondition: ['A long table.'], plan: 'Write it.\n\nRun it once more.' } })
    expect(r.suggested).toBe(1)
    const now = await read(id)
    expect(now.s.plan).toContain('A long table.'); expect(now.s.plan).toContain('Run it twice.'); expect(now.s.plan).not.toContain('once more')
    expect(now.s.plan.match(/^### /gm)).toHaveLength(3)
    expect((await suggestions()).map((s) => [s.before, s.after])).toEqual([['Run it twice.', 'Run it once more.']])
  })
})

describe('2–4절에서 사용자가 쓴 문단 (C13)', () => {
  const ready = async () => {
    const { taskId: id } = await report({ title: 'Colours', summary: PARTS.join('\n\n'), process: 'How.' })
    await committed()
    await put(id, 'section', { n: 2, text: PARTS.join('\n\n').replace('Second finding.', 'My second finding.'), was: PARTS.join('\n\n') })
    return id
  }
  it('보고가 바꾸면 그 문단은 그대로이고 제안이 생기며, 나머지는 쓴다. 승인하면 들어가고, 그 뒤에는 에이전트의 글이다', async () => {
    const id = await ready()
    const r = await again(id, { summary: 'First finding, longer.\n\nSecond finding, longer.\n\nThird finding.\n\nFourth.' })
    expect(r.suggested).toBe(1)
    expect((await read(id)).s.summary).toBe('First finding, longer.\n\nMy second finding.\n\nThird finding.\n\nFourth.')
    const [s, ...more] = await suggestions()
    expect(more).toEqual([])
    expect(s).toMatchObject({ target: { kind: 'task', rid: 'p', id }, before: 'My second finding.', after: 'Second finding, longer.', section: '2. 결론', by: 'claude-code' })
    // 같은 문단을 다시 보내면 같은 제안이 새 글로 바뀐다
    await again(id, { summary: 'First finding, longer.\n\nSecond finding, final.\n\nThird finding.\n\nFourth.' })
    expect((await suggestions()).map((x) => [x.id, x.after])).toEqual([[s!.id, 'Second finding, final.']])
    await decide(s!.id, true)
    expect((await read(id)).s.summary).toContain('Second finding, final.')
    expect((await read(id)).s.process).toBe('How.')
    expect(await suggestions()).toEqual([])
    expect((await again(id, { summary: 'Rewritten.' })).suggested).toBeUndefined()
    expect((await read(id)).s.summary).toBe('Rewritten.')
  })
  it('보고가 그 문단을 빼도 남고, 거절하면 제안만 없어진다', async () => {
    const id = await ready()
    expect((await again(id, { summary: 'First finding.' })).suggested).toBe(1)
    const [s] = await suggestions()
    expect(s).toMatchObject({ before: 'My second finding.', after: '' })
    await decide(s!.id, false)
    expect((await read(id)).s.summary).toBe('First finding.\n\nMy second finding.')
  })
  it('커밋하지 못한 에이전트의 글도, 사용자가 함께 커밋한 에이전트의 글도 에이전트의 글이다', async () => {
    const id = await ready()
    // 사용자의 고침이 커밋되지 않아 이 보고도 커밋되지 않는다
    await again(id, { summary: 'First, again.\n\nMy second finding.\n\nThird finding.' })
    g(repo, 'add', '.'); g(repo, 'commit', '-qm', 'mine')
    expect((await again(id, { summary: 'First, once more.\n\nMy second finding.\n\nThird, new.' })).suggested).toBeUndefined()
    expect((await read(id)).s.summary).toBe('First, once more.\n\nMy second finding.\n\nThird, new.')
  })
  it('사용자의 문단을 에이전트가 자기 이름으로 커밋해도 사용자의 글이다', async () => {
    const id = await ready()
    g(repo, 'add', '.'); g(repo, '-c', 'user.name=Claude', '-c', 'user.email=noreply@anthropic.com', 'commit', '-qm', 'agent commits all\n\nCo-Authored-By: Claude <noreply@anthropic.com>')
    expect((await again(id, { summary: 'First finding.\n\nAgent text.\n\nThird finding.' })).suggested).toBe(1)
    expect((await read(id)).s.summary).toBe(PARTS.join('\n\n').replace('Second finding.', 'My second finding.'))
  })
  it('닫은 작업의 제안은 승인하지 않는다. 거절은 된다', async () => {
    const id = await ready()
    await again(id, { summary: 'First finding.' })
    const [s] = await suggestions(), before = (await read(id)).s.summary
    await call('POST', `${R}/tasks/${id}/close`, { kind: 'pause' })
    await call('POST', '/api/agent-edits/suggestions', { id: s!.id, take: true }, {}, 409)
    expect((await read(id)).s.summary).toBe(before)
    await decide(s!.id, false)
    expect(await suggestions()).toEqual([])
  })
  it('옛 글을 보고 쓴 보고는 거절한다. 보는 사이 그 절이 바뀌었으면 사용자의 저장도 거절한다. 에이전트는 이 길로 쓰지 못한다', async () => {
    const id = await ready(), old = (await read(id)).v2.reportHash
    await put(id, 'section', { n: 3, text: 'How I see it.', was: 'How.' })
    await report({ taskId: id, baseHash: old, process: 'New.' }, 409)
    await put(id, 'section', { n: 3, text: 'x', was: 'How.' }, 409)
    await put(id, 'section', { n: 3, text: '## 4. x', was: 'How I see it.' }, 400)
    await put(id, 'section', { n: 3, text: 'x', was: 'How I see it.' }, 403, AGENT)
    expect((await read(id)).s.process).toBe('How I see it.')
  })
})

describe('주장의 문장 고치기 (C14)', () => {
  it('승인한 주장이면 앞의 판정이 이력에 남고 판정 대기가 된다. 에이전트가 읽고 다시 보고하면 고친 표시가 없어진다', async () => {
    const { taskId: id } = await report({ title: 'Colours', summary: 'S', claims: { add: [{ statement: 'Five suffice.', evidence: [{ kind: 'reason', note: 'Proof.' }] }] } })
    const marks = await call<{ claims: { id: string; seen: string }[] }>('GET', `${R}/tasks/${id}/marks`)
    await call('POST', `${R}/tasks/${id}/claims/C-01/verdict`, { verdict: 'approve', seen: marks.claims[0]!.seen })
    expect((await read(id)).v2.status.top).not.toBe('judge')
    await put(id, 'claims/C-01/statement', { text: 'Five always suffice.', was: 'Five suffice.' })
    const t = await read(id), c = t.v2.claims[0]!
    expect(c.statement).toBe('Five always suffice.'); expect(c.verdict).toBeUndefined(); expect(c.editedAt).toBeTruthy()
    expect(c.history).toMatchObject([{ verdict: 'approve', by: 'rejudge', edited: true }])
    expect(c.evidence).toEqual([{ kind: 'reason', note: 'Proof.' }])
    expect(t.v2.status.top).toBe('judge')
    await put(id, 'claims/C-01/statement', { text: 'x', was: 'Five suffice.' }, 409)
    await put(id, 'claims/C-01/statement', { text: 'x', was: 'Five always suffice.' }, 403, AGENT)
    // 사용자가 고친 문장은 에이전트의 보고가 바꾸지 못한다. 새 주장으로는 올릴 수 있다
    const now = (await read(id)).v2.reportHash
    await report({ taskId: id, baseHash: now, claims: { update: [{ id: 'C-01', statement: 'Agent text.' }] } }, 409)
    expect((await read(id)).v2.claims[0]!.statement).toBe('Five always suffice.')
    await again(id, { claims: { update: [{ id: 'C-01', evidence: [{ kind: 'reason', note: 'Checked again.' }] }] } })
    expect((await read(id)).v2.claims[0]!.editedAt).toBeUndefined()
    // 근거를 다시 보고한 뒤에도 문장은 사용자의 것이다
    await report({ taskId: id, baseHash: (await read(id)).v2.reportHash, claims: { update: [{ id: 'C-01', statement: 'Agent text.' }] } }, 409)
    await again(id, { claims: { add: [{ statement: 'Agent text.', replaces: 'C-01', evidence: [{ kind: 'reason', note: 'Proof.' }] }] } })
    expect((await read(id)).v2.claims.map((x) => x.statement)).toEqual(['Five always suffice.', 'Agent text.'])
  })
})
