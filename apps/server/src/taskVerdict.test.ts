// 명세 107 PR 1 (C1 · C3 · C4 · C5 · C6 · C7 · C8의 서버 쪽): 판정과 그때의 지문, 1 · 5절 저장, 확인, 닫기, 의견 전달.
// 저장소는 진짜 git 저장소다(파일을 git이 추적하는지 본다). 에이전트는 가짜 실행기다: 실제 모델은 돌리지 않는다
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import YAML from 'yaml'
import type { ClaimMarks, Task, TaskMarks } from '@rw/core/contract/tasks'
import type { AgentRunner, RunInput } from './agentChats.js'
import { buildApp } from './app.js'
import { TaskOpinions } from './taskOpinions.js'
import { fixture } from './testkit.js'
import { savePlan } from './taskVerdict.js'
import { Workbench } from './workbench.js'

const RID = 'sample-research'; const R = `/api/researches/${RID}`
const AGENT = { 'x-rw-agent': 'claude-code' }
const WAIT = 150
let tmp: string; let repo: string; let app: ReturnType<typeof buildApp>
const prompts: string[] = []
const holds = new Map<string, () => void>()
async function* turn(input: RunInput, prompt: string) {
  prompts.push(prompt)
  if (prompt.includes('길게')) await new Promise<void>((r) => { holds.set(input.chat!, r); input.signal.addEventListener('abort', () => r()) })
  yield { type: 'text' as const, text: '네.' }
  yield { type: 'result' as const, ok: true }
}
const runner: AgentRunner = async function* (input) {
  const it = input.inbox![Symbol.asyncIterator]()
  for (let prompt: string | undefined = input.prompt; prompt !== undefined;) {
    yield* turn(input, prompt)
    const x = await it.next()
    prompt = x.done ? undefined : x.value.prompt
  }
}

const at = (p: string) => path.join(repo, p)
const put = (p: string, text: string | Buffer) => { fs.mkdirSync(path.dirname(at(p)), { recursive: true }); fs.writeFileSync(at(p), text) }
const file = (id: string) => at(`workbench/tasks/${id}.md`)
const text = (id: string) => fs.readFileSync(file(id), 'utf8')
const front = (id: string) => YAML.parse(text(id).split('---\n')[1]!) as Record<string, unknown> & { claims?: Record<string, unknown>[] }
const sha = (x: string | Buffer) => createHash('sha256').update(x).digest('hex')
const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=R', '-c', 'user.email=r@example.com', ...args], { cwd: repo, stdio: 'pipe' }).toString()
const send = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: Record<string, unknown>, headers = {}) => app.inject({ method, url: `${R}${url}`, headers, ...(payload ? { payload } : {}) })
const report = async (payload: Record<string, unknown>) => { const r = await send('POST', '/task-reports', payload, AGENT); expect(r.statusCode, r.body).toBe(200); return r.json().taskId as string }
const run = async (taskId: string, payload: Record<string, unknown> = {}) => {
  const r = await send('POST', '/task-runs', { taskId, requestId: String(Math.random()), cmd: 'python run.py', result: '0.23', ...payload }, AGENT)
  expect(r.statusCode, r.body).toBe(200)
  return r.json().runId as string
}
const read = async (id: string) => (await send('GET', `/tasks/${id}`)).json().task as Task
const marks = async (id: string) => { const r = await send('GET', `/tasks/${id}/marks`); expect(r.statusCode, r.body).toBe(200); return r.json() as TaskMarks }
const mark1 = async (id: string, cid = 'C-01'): Promise<ClaimMarks> => (await marks(id)).claims.find((c) => c.id === cid)!
const judge = async (id: string, verdict = 'approve', more: Record<string, unknown> = {}, cid = 'C-01', headers = {}) =>
  send('POST', `/tasks/${id}/claims/${cid}/verdict`, { verdict, seen: (await mark1(id, cid)).seen, ...more }, headers)
const ok = async (p: ReturnType<typeof judge>) => { const r = await p; expect(r.statusCode, r.body).toBe(200); return r.json() as { task: Task; delivery: string } }
const claim = (evidence: Record<string, unknown>[] = [], more = {}) => ({ statement: 'L=32에서 지수가 0.23이다', evidence, ...more })
const make = async (evidence: Record<string, unknown>[] = [], more: Record<string, unknown> = {}) => report({ title: 'Verdict task', summary: '결론', claims: { add: [claim(evidence)] }, ...more })
/** 실행 R1이 out 파일을 낸 작업 */
const withRun = async (o: Record<string, unknown>) => { const id = await make(); await run(id, o); await update(id, { evidence: [{ kind: 'run', ref: 'R1' }] }); return id }
const update = async (id: string, change: Record<string, unknown>, cid = 'C-01') => report({ taskId: id, baseHash: (await read(id)).v2!.reportHash, claims: { update: [{ id: cid, ...change }] } })
const notes = (m: ClaimMarks) => m.items.filter((i) => i.now !== 'match').map((i) => [i.now, i.why, i.text])
const chatOf = async (id: string) => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat as { state: string; items: { kind: string; text?: string }[] }
const chatCount = async () => (await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats.length as number
const openChat = async (first = '안녕하세요') => {
  const r = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: RID, text: first, write: 'notes' } })
  expect(r.statusCode, r.body).toBe(200)
  const id = r.json().chat.id as string
  if (!first.includes('길게')) await vi.waitFor(async () => expect((await chatOf(id)).state).toBe('idle'))
  return id
}
const quiet = () => new Promise((r) => setTimeout(r, WAIT * 3))

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-verdict-'))
  repo = path.join(tmp, RID)
  fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
  put('workbench/research.yaml', `${fs.readFileSync(at('workbench/research.yaml'), 'utf8').trimEnd()}\ntask-format: 2\n`)
  put('.gitignore', 'data-space/\nworkbench/materials/\n')
  put('results/tracked.csv', 'L,eta\n32,0.23\n')
  put('refs.bib', '@article{known2020, title={T}, doi={10.1000/xyz}, year={2020}}\n')
  execFileSync('git', ['init', '-q', '-b', 'main', repo])
  git('add', '.'); git('commit', '-qm', 'init')
  app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentCommits: false, taskOpinionMs: WAIT })
  expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
})
afterAll(async () => { for (const r of holds.values()) r(); await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })
beforeEach(() => { fs.rmSync(at('workbench/tasks'), { recursive: true, force: true }); fs.rmSync(at('data-space'), { recursive: true, force: true }); put('results/tracked.csv', 'L,eta\n32,0.23\n') })
afterEach(() => { vi.restoreAllMocks() })

describe('C1 · 1절과 5절의 저장', () => {
  it('1절을 「저장하고 승인」하면 plan-by: user와 plan-confirmed-at이 적히고, 다른 절은 그대로이고, 대화를 깨우지 않는다', async () => {
    const chat = await openChat()
    const id = await report({ chat, title: 'Plan task', summary: '결론 글', process: '### 1\n\n과정', plan: { goal: 'G', endCondition: ['E'], plan: 'P' } })
    const before = (await read(id)).v2!
    expect(before.planBy).toBe('agent')
    const n = prompts.length
    const r = await send('PUT', `/tasks/${id}/plan`, { text: '목표를 고쳤다\r\n\r\n- 하나', approve: true, baseHash: before.reportHash })
    expect(r.statusCode, r.body).toBe(200)
    const v2 = (r.json().task as Task).v2!
    expect(v2).toMatchObject({ planBy: 'user', sections: { ...before.sections, plan: '목표를 고쳤다\n\n- 하나' } })
    expect(front(id)['plan-confirmed-at']).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
    const o = await send('PUT', `/tasks/${id}/opinion`, { text: '전체 의견', baseHash: v2.reportHash })
    expect((o.json().task as Task).v2!.sections).toEqual({ ...v2.sections, opinion: '전체 의견' })
    await quiet()
    expect(prompts.length).toBe(n)
    expect((await chatOf(chat)).items.filter((i) => i.kind === 'user')).toHaveLength(1)
  })
  it('「이대로 확인」은 본문을 바꾸지 않고 잠그며, 그 뒤 에이전트의 1절 제안을 거절한다', async () => {
    const id = await report({ title: 'Confirm task', summary: 's' })
    const body = text(id).split('---\n').slice(2).join('---\n')
    const r = await send('PUT', `/tasks/${id}/plan`, { baseHash: (await read(id)).v2!.reportHash })
    expect(r.json().task.v2).toMatchObject({ planBy: 'user' })
    expect(text(id).split('---\n').slice(2).join('---\n')).toBe(body)
    expect((await send('POST', '/task-reports', { taskId: id, plan: { goal: 'G', endCondition: ['E'], plan: 'P' } }, AGENT)).statusCode).toBe(409)
  })
  it('사용자가 읽은 뒤 에이전트가 1절을 다시 내면 「이대로 확인」과 저장을 거절하고, 바뀐 글을 읽은 해시로만 확인한다 (12/28)', async () => {
    const plan = { goal: 'G', endCondition: ['E'], plan: 'P' }
    const id = await report({ title: 'Plan moves', plan })
    const read1 = (await read(id)).v2!.reportHash
    await report({ taskId: id, baseHash: read1, plan: { ...plan, plan: 'P2' } })
    const kept = text(id)
    expect((await send('PUT', `/tasks/${id}/plan`, { baseHash: read1 })).statusCode).toBe(409)
    expect((await send('PUT', `/tasks/${id}/plan`, { text: '내 글', baseHash: read1 })).statusCode).toBe(409)
    expect(text(id)).toBe(kept)
    const base = (await read(id)).v2!.reportHash
    expect((await send('PUT', `/tasks/${id}/plan`, { baseHash: base })).json().task.v2).toMatchObject({ planBy: 'user' })
    expect(front(id)['plan-from']).toBeUndefined()
    expect((await send('POST', '/task-reports', { taskId: id, baseHash: base, plan }, AGENT)).statusCode).toBe(409)
  })
  describe('「승인하고 시작」 (12/28)', () => {
    const plan = { goal: 'G', endCondition: ['E'], plan: 'P' }
    const start = async (id: string, headers?: Record<string, string>) => send('PUT', `/tasks/${id}/plan`, { baseHash: (await read(id)).v2!.reportHash, start: true }, headers)
    const asked = (n: number, id: string) => prompts.slice(n).filter((p) => p.includes('asks you to start the work now') && p.includes(id))
    it('승인을 적고 맡은 대화에 한 번 보낸다. 이미 승인한 계획이면 다시 보내지 않고, 에이전트는 하지 못한다', async () => {
      const chat = await openChat()
      const id = await report({ chat, title: 'Start plan', plan })
      const n = prompts.length, kept = text(id)
      expect((await start(id, AGENT)).statusCode).toBe(403)
      expect(text(id)).toBe(kept)
      const r = await start(id)
      expect(r.statusCode, r.body).toBe(200)
      expect(r.json()).toMatchObject({ started: true, task: { v2: { planBy: 'user' } } })
      await vi.waitFor(() => expect(asked(n, id)).toHaveLength(1))
      expect((await start(id)).statusCode).toBe(409)
      expect((await chatOf(chat)).items.filter((i) => i.kind === 'user' && i.text?.includes('시작해 주세요'))).toHaveLength(1)
    })
    it('받을 대화가 없거나, 읽은 뒤 계획이 바뀌었으면 승인도 적지 않고 보내지도 않는다', async () => {
      const lone = await report({ title: 'Start alone', plan }), kept = text(lone)
      expect((await start(lone)).statusCode).toBe(409)
      expect(text(lone)).toBe(kept)
      const id = await report({ chat: await openChat(), title: 'Start moved', plan })
      const old = (await read(id)).v2!.reportHash
      await report({ taskId: id, baseHash: old, plan: { ...plan, plan: 'P2' } })
      const n = prompts.length
      expect((await send('PUT', `/tasks/${id}/plan`, { baseHash: old, start: true })).statusCode).toBe(409)
      await quiet()
      expect(front(id)['plan-by']).toBe('agent')
      expect(asked(n, id)).toHaveLength(0)
    })
    it('사용자가 멈춘 대화도 시작한다: 사용자가 그 대화에 말한 것과 같다', async () => {
      const chat = await openChat('길게 생각해 주세요')
      await vi.waitFor(() => expect(holds.has(chat)).toBe(true))
      const id = await report({ chat, title: 'Start stopped', plan })
      await app.inject({ method: 'POST', url: `/api/agent-chats/${chat}/stop` })
      await vi.waitFor(async () => expect((await chatOf(chat)).state).toBe('stopped'))
      const n = prompts.length
      expect((await start(id)).json().started).toBe(true)
      await vi.waitFor(() => expect(asked(n, id)).toHaveLength(1))
    })
    it('승인을 적은 뒤 보내지 못했으면 started: false로 알린다', async () => {
      const chat = await openChat(), id = await report({ chat, title: 'Start fails', plan })
      const rows = (await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats
      vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      const wb = new Workbench(at('workbench')), before = (await read(id)).v2!.reportHash
      const r =new TaskOpinions(() => ({ listAll: () => rows, send: () => { throw new Error('no') }, stoppedByUser: () => false }), () => wb, WAIT)
        .startPlan(RID, id, () => savePlan(wb, id, { baseHash: before }))
      expect(r).toMatchObject({ started: false, task: { v2: { planBy: 'user' } } })
    })
  })
  it('에이전트가 그사이 보고해도 5절은 저장되고, 같은 절이 바뀌었으면 거절한다. 절을 깨는 글도 거절한다', async () => {
    const id = await report({ title: 'Opinion task', summary: 's' })
    const base = (await read(id)).v2!.reportHash
    await report({ taskId: id, process: '새 과정' })
    expect((await send('PUT', `/tasks/${id}/opinion`, { text: 'A', baseHash: base })).statusCode).toBe(200)
    expect((await send('PUT', `/tasks/${id}/opinion`, { text: 'B', baseHash: base })).statusCode).toBe(409)
    const now = (await read(id)).v2!.reportHash; const kept = text(id)
    for (const bad of ['## 2. 끼워 넣음', '```\n닫지 않은 울타리']) expect((await send('PUT', `/tasks/${id}/plan`, { text: bad, baseHash: now })).statusCode).toBe(400)
    expect(text(id)).toBe(kept)
  })
})

describe('C3 · 판정은 사용자만', () => {
  it('네 판정과 이유를 적고, 판정을 바꾸면 앞 판정이 history에 남는다', async () => {
    const id = await make([{ kind: 'reason', note: '3절' }])
    for (const v of ['approve', 'pause', 'discard', 'send-back'] as const) {
      const { task } = await ok(judge(id, v, { reason: `${v} 이유` }))
      expect(task.v2!.claims[0]).toMatchObject({ verdict: v, reason: `${v} 이유` })
      expect(front(id).claims![0]!.mark).toMatchObject({ version: 1 })
    }
    expect((await read(id)).v2!.claims[0]!.history.map((h) => [h.verdict, h.reason, h.by])).toEqual([['approve', 'approve 이유', 'rejudge'], ['pause', 'pause 이유', 'rejudge'], ['discard', 'discard 이유', 'rejudge']])
  })
  it('에이전트 연결의 요청은 모두 403이고 파일이 그대로다', async () => {
    const id = await make(); const kept = text(id); const base = (await read(id)).v2!.reportHash
    expect((await judge(id, 'approve', {}, 'C-01', AGENT)).statusCode).toBe(403)
    for (const [m, url, body] of [['PUT', 'plan', { baseHash: base }], ['PUT', 'opinion', { text: 'x', baseHash: base }], ['POST', 'send-opinions', undefined]] as const) {
      expect((await send(m, `/tasks/${id}/${url}`, body, AGENT)).statusCode).toBe(403)
    }
    expect(text(id)).toBe(kept)
  })
  it('화면이 본 지문과 지금이 다르면 409: 주장이 바뀜 · 근거 파일이 바뀜. 이유 없는 의견 보내기는 400', async () => {
    const id = await withRun({ out: ['results/tracked.csv'] })
    const { seen } = await mark1(id)
    put('results/tracked.csv', 'changed\n')
    const post = (s: string, more = {}) => send('POST', `/tasks/${id}/claims/C-01/verdict`, { verdict: 'approve', seen: s, ...more })
    expect((await post(seen)).statusCode).toBe(409)
    const again = (await mark1(id)).seen
    await update(id, { statement: '다른 문장' })
    expect((await post(again)).statusCode).toBe(409)
    expect((await read(id)).v2!.claims[0]!.verdict).toBeUndefined()
    expect((await judge(id, 'send-back')).statusCode).toBe(400)
  })
  it('다른 주장의 판정과 모르는 하위 칸은 그대로 둔다', async () => {
    const id = await report({ title: 'Two claims', claims: { add: [claim(), claim()] } })
    await ok(judge(id, 'approve', { reason: 'ok' }, 'C-02'))
    fs.writeFileSync(file(id), text(id).replace('    statement:', '    later-field: keep\n    statement:'))
    const other = front(id).claims![1]
    await ok(judge(id, 'discard'))
    expect(front(id).claims![0]).toMatchObject({ 'later-field': 'keep', verdict: 'discard' })
    expect(front(id).claims![1]).toEqual(other)
  })
  it('같은 주장의 판정이 다른 화면에서 바뀌었으면 옛 화면의 판정은 409이고 파일이 그대로다. 다시 읽으면 받는다', async () => {
    const id = await make([]); const { seen } = await mark1(id)
    const old = (verdict: string, more = {}) => send('POST', `/tasks/${id}/claims/C-01/verdict`, { verdict, seen, ...more })
    await ok(old('discard', { reason: '계산 오류' })); const kept = text(id)
    const r = await old('approve')
    expect([r.statusCode, r.json().error]).toEqual([409, expect.stringContaining('이 주장의 판정이 바뀌었습니다')])
    expect(text(id)).toBe(kept)
    // 바뀌었다가 같은 판정으로 돌아와도 그사이의 판정을 보지 못한 화면이다
    const once = (await mark1(id)).seen
    await ok(judge(id)); await ok(judge(id, 'discard', { reason: '계산 오류' }))
    expect((await send('POST', `/tasks/${id}/claims/C-01/verdict`, { verdict: 'approve', seen: once })).statusCode).toBe(409)
    await ok(judge(id))
  })
  it('두 화면이 동시에 판정하면 하나만 저장한다. 다른 주장의 판정은 막지 않는다', async () => {
    const id = await report({ title: 'Two screens', summary: '결론', claims: { add: [claim(), claim()] } })
    const [a, b] = (await marks(id)).claims.map((c) => c.seen)
    const post = (cid: string, verdict: string, seen: string | undefined) => send('POST', `/tasks/${id}/claims/${cid}/verdict`, { verdict, seen })
    const both = await Promise.all([post('C-01', 'approve', a), post('C-01', 'discard', a)])
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409])
    await ok(post('C-02', 'approve', b))
  })
})

describe('C4 · 판정 때 적는 지문', () => {
  const items = (id: string) => (front(id).claims![0]!.mark as { items: Record<string, unknown>[] }).items
  const item = (id: string, kind: string) => items(id).find((i) => i.kind === kind)
  it('주장의 칸 넷: statement · condition · question · negative', async () => {
    const id = await report({ title: 'Parts', claims: { add: [claim([], { condition: 'L ≤ 32', question: '맞나', negative: true })] } })
    await ok(judge(id))
    expect(items(id)).toEqual([{ kind: 'statement', hash: sha('L=32에서 지수가 0.23이다') }, { kind: 'condition', hash: sha('L ≤ 32') }, { kind: 'question', hash: sha('맞나') }, { kind: 'negative', hash: sha('true') }])
  })
  it('run은 runs.jsonl의 그 줄, file은 out · in 파일마다 하나이고 git이 추적했는지 적는다', async () => {
    put('data-space/raw.bin', 'raw')
    const id = await withRun({ out: ['results/tracked.csv'], in: ['data-space/raw.bin'] })
    await ok(judge(id))
    expect(item(id, 'run')).toEqual({ kind: 'run', ref: 'R1', hash: sha(fs.readFileSync(at(`workbench/tasks/${id}.runs.jsonl`), 'utf8').trim()) })
    expect(items(id).filter((i) => i.kind === 'file')).toEqual([
      { kind: 'file', path: 'results/tracked.csv', hash: sha('L,eta\n32,0.23\n'), git: true },
      { kind: 'file', path: 'data-space/raw.bin', hash: sha('raw'), git: false },
    ])
  })
  it('lit은 서지 칸, 쪽이 적힌 note, 저장소 안의 원문 파일', async () => {
    put('workbench/materials/known2020.pdf', 'pdf')
    const id = await make([{ kind: 'lit', ref: 'known2020', note: 'p. 3' }])
    await ok(judge(id))
    expect(item(id, 'lit')).toMatchObject({ ref: 'known2020', hash: expect.stringMatching(/^[0-9a-f]{64}$/) })
    expect(item(id, 'note')).toEqual({ kind: 'note', ref: '1', hash: sha('p. 3') })
    expect(item(id, 'file')).toEqual({ kind: 'file', path: 'workbench/materials/known2020.pdf', hash: sha('pdf'), git: false })
    fs.rmSync(at('workbench/materials/known2020.pdf'))
  })
  it('record는 가리키는 기록의 본문, note는 추론 근거의 글', async () => {
    put('workbench/comments/project.md', '# 기록: 프로젝트\n\n## c-20261218-0900 · 메모 · 전체\n\n사용자가 한 말\n')
    const id = await make([{ kind: 'user', ref: 'c-20261218-0900' }, { kind: 'reason', note: '2단계' }])
    await ok(judge(id))
    expect(item(id, 'record')).toEqual({ kind: 'record', ref: 'c-20261218-0900', hash: sha('사용자가 한 말') })
    expect(item(id, 'note')).toEqual({ kind: 'note', ref: '2', hash: sha('2단계') })
  })
  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('못 적은 항목은 hash 없이 skip으로 남는다: 300개를 넘는 폴더 · 읽기 권한 없음 · 저장소 밖', async () => {
    for (let i = 0; i < 301; i++) put(`data-space/many/${i}.txt`, 'x')
    put('data-space/locked.txt', 'x'); fs.chmodSync(at('data-space/locked.txt'), 0)
    const id = await withRun({ in: ['data-space/many', 'data-space/locked.txt', '../outside.txt#abcdef0'] })
    await ok(judge(id))
    expect(items(id).filter((i) => i.kind === 'file')).toEqual([
      { kind: 'file', path: 'data-space/many', skip: 'too-many', git: false },
      { kind: 'file', path: 'data-space/locked.txt', skip: 'no-access', git: false },
      { kind: 'file', path: '../outside.txt', skip: 'no-access', git: false },
    ])
  })
})

describe('C5 · 열 때의 비교', () => {
  const approved = async (o: Record<string, unknown>) => { const id = await withRun(o); await ok(judge(id)); return id }
  const top = async (id: string) => { const m = await marks(id); return [m.status.reasons.some((r) => r.kind === 'recheck'), m.status.cautions.map((c) => c.kind)] }

  it('그대로면 일치이고 차례를 만들지 않는다', async () => {
    const id = await approved({ out: ['results/tracked.csv'] })
    expect(await mark1(id)).toMatchObject({ result: 'match' })
    expect(await top(id)).toEqual([false, []])
  })
  it('파일이 바뀌면 바뀜이고 그 이름이 사유다. 판정은 남는다', async () => {
    const id = await approved({ out: ['results/tracked.csv'] }); const kept = text(id)
    put('results/tracked.csv', 'other\n')
    expect(notes(await mark1(id))).toEqual([['changed', 'edited', 'tracked.csv가 바뀜']])
    expect(await top(id)).toEqual([true, []])
    expect(text(id)).toBe(kept)
  })
  it('실행이 정정되면 「실행 R1이 정정됨」', async () => {
    const id = await approved({})
    await run(id, { supersedes: 'R1', result: '0.24' })
    expect(notes(await mark1(id))).toEqual([['changed', 'superseded', '실행 R1이 정정됨']])
  })
  it('없는 파일: git이 추적하던 것은 바뀜, git 밖은 비교 못 함(주의 태그)', async () => {
    const a = await approved({ out: ['results/tracked.csv'] })
    fs.rmSync(at('results/tracked.csv'))
    expect(notes(await mark1(a))).toEqual([['changed', 'gone', 'tracked.csv가 없어짐']])
    put('data-space/raw.bin', 'raw')
    const b = await approved({ out: ['data-space/raw.bin'] })
    fs.rmSync(at('data-space/raw.bin'))
    expect(notes(await mark1(b))).toEqual([['unable', 'absent', '이 기기에 파일 없음 · raw.bin']])
    expect(await top(b)).toEqual([false, ['mark-unable']])
  })
  it('폴더가 300개에서 301개가 되면 바뀜이 아니라 비교 못 함이다', async () => {
    for (let i = 0; i < 300; i++) put(`data-space/many/${i}.txt`, 'x')
    const id = await withRun({ in: ['data-space/many'] }); await ok(judge(id))
    expect((await mark1(id)).result).toBe('match')
    put('data-space/many/300.txt', 'x')
    expect(notes(await mark1(id)).map((n) => n.slice(0, 2))).toEqual([['unable', 'too-many']])
  })
  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('읽기 권한이 없으면 비교 못 함이다', async () => {
    put('data-space/raw.bin', 'raw')
    const id = await approved({ out: ['data-space/raw.bin'] })
    fs.chmodSync(at('data-space/raw.bin'), 0)
    expect(notes(await mark1(id)).map((n) => n.slice(0, 2))).toEqual([['unable', 'no-access']])
  })
  it('모르는 version · 지문 없는 판정은 비교 못 함이고 읽기 전용이 되지 않는다', async () => {
    const id = await approved({})
    fs.writeFileSync(file(id), text(id).replace('version: 1', 'version: 9'))
    expect(await mark1(id)).toMatchObject({ result: 'unable', text: expect.stringContaining('모르는 지문의 판') })
    expect(await top(id)).toEqual([false, ['mark-unable']])
    const fm = front(id); delete fm.claims![0]!.mark
    fs.writeFileSync(file(id), `---\n${YAML.stringify(fm)}---\n${text(id).split('---\n').slice(2).join('---\n')}`)
    expect(await mark1(id)).toMatchObject({ result: 'unable', text: expect.stringContaining('판정 때 지문 없음') })
  })
  it('승인한 주장을 에이전트가 고치면 바뀜이고, 근거를 더하거나 빼도 이름이 보인다', async () => {
    const id = await approved({})
    await update(id, { statement: '새 문장', evidence: [{ kind: 'reason', note: 'n' }] })
    expect(notes(await mark1(id)).map((n) => n[2])).toEqual(['주장 문장이 바뀜', '실행 R1이 근거에서 빠짐', '근거 1의 글이 더해짐'])
    await ok(judge(id))
    expect((await mark1(id)).result).toBe('match')
  })
  it('정정은 시각이 아니라 판정 때 알던 정정인지로 가린다: 같은 분 · 시계가 다른 기기', async () => {
    const id = await withRun({}); const runs = at(`workbench/tasks/${id}.runs.jsonl`)
    await run(id, { supersedes: 'R1' })
    // 정정을 보고 같은 분에 승인했다: 바뀐 것이 없다
    await ok(judge(id)); expect((await mark1(id)).result).toBe('match')
    // 시계가 늦은 기기(시간대가 다른 기기)에서 온 정정: 시각은 판정보다 앞서지만 사용자는 본 적이 없다
    const { seen } = await mark1(id)
    await run(id, { supersedes: 'R1' })
    fs.writeFileSync(runs, fs.readFileSync(runs, 'utf8').split('\n').map((l) => (l.includes('"id":"R3"') ? l.replace(/"at":"[^"]*"/, '"at":"2020-01-01 00:00"') : l)).join('\n'))
    expect(notes(await mark1(id))).toEqual([['changed', 'superseded', '실행 R1이 정정됨']])
    expect((await send('POST', `/tasks/${id}/claims/C-01/verdict`, { verdict: 'approve', seen })).statusCode).toBe(409)
    await ok(judge(id)); expect((await mark1(id)).result).toBe('match')
  })
  // 명세 110 C7 (규칙은 명세 102 절 10)
  const check = (id: string, result: string, more: Record<string, unknown> = {}, runId = 'R1') => run(id, { result: '0.31', checks: { taskId: id, runId, result, ...(result === 'no-criterion' ? { diff: '0.08' } : result === 'unable' ? {} : { criterion: 'rtol 0.01', diff: '0.3' }) }, ...more })
  it('검산이 불일치면 승인한 주장은 재확인이고, 나중의 일치는 지우지 않는다. 다시 판정하면 사라진다', async () => {
    const id = await approved({})
    for (const quiet of ['match', 'no-criterion', 'unable']) { await check(id, quiet); expect((await mark1(id)).result, quiet).toBe('match') }
    const before = (await mark1(id)).seen
    await check(id, 'mismatch')
    expect(notes(await mark1(id))).toEqual([['changed', 'mismatch', '검산 불일치 · R5를 R1에 대조']])
    expect(await top(id)).toEqual([true, []])
    await check(id, 'match'); expect((await mark1(id)).result).toBe('changed')
    // 불일치를 보지 못한 화면의 판정은 받지 않는다
    expect((await send('POST', `/tasks/${id}/claims/C-01/verdict`, { verdict: 'approve', seen: before })).statusCode).toBe(409)
    await ok(judge(id)); expect((await mark1(id)).result).toBe('match')
    await check(id, 'mismatch'); expect((await mark1(id)).result).toBe('changed')
  })
  it('잘못된 검산을 supersedes로 정정하면 불일치가 사라진다', async () => {
    const id = await approved({})
    await check(id, 'mismatch'); expect((await mark1(id)).result).toBe('changed')
    await check(id, 'match', { supersedes: 'R2' }); expect((await mark1(id)).result).toBe('match')
  })
  it('불일치는 그 실행을 근거로 든 승인한 주장 모두에 걸리고, 판정 대기 · 멈춤 · 폐기는 상태가 그대로다', async () => {
    const id = await withRun({}); const e = { evidence: [{ kind: 'run', ref: 'R1' }] }
    await ok(send('POST', '/task-reports', { taskId: id, claims: { add: ['나', '다', '라', '마'].map((statement) => ({ statement, ...e })) } }, AGENT))
    const say = async (cid: string, verdict: string) => ok(send('POST', `/tasks/${id}/claims/${cid}/verdict`, { verdict, seen: (await marks(id)).claims.find((c) => c.id === cid)!.seen }))
    await say('C-01', 'approve'); await say('C-02', 'approve'); await say('C-03', 'pause'); await say('C-04', 'discard')
    await check(id, 'mismatch')
    const m = await marks(id)
    expect(m.claims.map((c) => c.result)).toEqual(['changed', 'changed', undefined, undefined, undefined])
    expect(m.status.reasons.flatMap((r) => (r.claims ? [[r.kind, r.claims]] : []))).toEqual([['recheck', ['C-01', 'C-02']], ['judge', ['C-05']]])
  })
  it('닫은 작업의 불일치는 주의 태그만 단다', async () => {
    const id = await approved({})
    await ok(send('POST', `/tasks/${id}/close`, { kind: 'done' }))
    await check(id, 'mismatch')
    expect(await top(id)).toEqual([false, ['closed-changed']])
  })
  it('알던 정정을 적지 않은 옛 지문은 예전처럼 시각으로 가린다', async () => {
    const id = await withRun({}); await run(id, { supersedes: 'R1' }); await ok(judge(id))
    const fm = front(id); const mark = fm.claims![0]!.mark as Record<string, unknown>; delete mark.more
    const write = (when: string) => { mark.at = when; fs.writeFileSync(file(id), `---\n${YAML.stringify(fm)}---\n${text(id).split('---\n').slice(2).join('---\n')}`) }
    write('2099-01-01 00:00'); expect((await mark1(id)).result).toBe('match')
    write('2020-01-01 00:00'); expect(notes(await mark1(id))).toEqual([['changed', 'superseded', '실행 R1이 정정됨']])
  })
  it('계산 근거의 글과 문헌의 확인 수준이 승인 뒤 바뀌거나 더해지거나 없어지면 재확인이다', async () => {
    const cases = [
      [{ kind: 'run', ref: 'R1', note: '2σ 안에서 일치' }, { kind: 'run', ref: 'R1', note: '일치하지 않음' }, '근거 R1의 글이 바뀜'],
      [{ kind: 'run', ref: 'R1', note: '2σ 안에서 일치' }, { kind: 'run', ref: 'R1' }, '근거 R1의 글이 없어짐'],
      [{ kind: 'run', ref: 'R1' }, { kind: 'run', ref: 'R1', note: '새 글' }, '근거 R1의 글이 더해짐'],
      [{ kind: 'user', ref: 'c-1', note: '가' }, { kind: 'user', ref: 'c-1', note: '나' }, '근거 c-1의 글이 바뀜'],
      [{ kind: 'lit', ref: 'known2020', level: 'full' }, { kind: 'lit', ref: 'known2020', level: 'abstract' }, '문헌 known2020의 확인 수준이 바뀜'],
    ] as const
    put('workbench/comments/project.md', '# 기록: 프로젝트\n\n## c-1 · 메모 · 전체\n\n말\n')
    for (const [before, after, why] of cases) {
      const id = await make(); await run(id); await update(id, { evidence: [before] }); await ok(judge(id))
      const { seen } = await mark1(id)
      expect((await mark1(id)).result, why).toBe('match')
      await update(id, { evidence: [after] })
      expect(notes(await mark1(id))).toEqual([['changed', expect.any(String), why]])
      expect(await top(id)).toEqual([true, []])
      // 읽은 뒤 바뀐 것이라 앞서 본 지문으로는 판정하지 못한다
      expect((await send('POST', `/tasks/${id}/claims/C-01/verdict`, { verdict: 'approve', seen })).statusCode).toBe(409)
      await ok(judge(id)); expect((await mark1(id)).result).toBe('match')
    }
  })
  it('이 칸이 생기기 전의 지문은 바뀜이 아니라 비교 못 함이고, 견줄 글이 없으면 그대로 일치다', async () => {
    const old = (id: string) => { const fm = front(id); for (const c of fm.claims!) delete (c.mark as Record<string, unknown>).more; fs.writeFileSync(file(id), `---\n${YAML.stringify(fm)}---\n${text(id).split('---\n').slice(2).join('---\n')}`) }
    const id = await make([{ kind: 'lit', ref: 'known2020', level: 'full' }]); await run(id)
    await update(id, { evidence: [{ kind: 'lit', ref: 'known2020', level: 'full' }, { kind: 'run', ref: 'R1', note: '글' }] })
    await ok(judge(id)); expect((front(id).claims![0]!.mark as { more: unknown[] }).more).toHaveLength(2)
    old(id)
    expect(notes(await mark1(id)).map((n) => n.slice(0, 2))).toEqual([['unable', 'no-mark'], ['unable', 'no-mark']])
    expect(await top(id)).toEqual([false, ['mark-unable']])
    const plain = await approved({}); old(plain)
    expect((await mark1(plain)).result).toBe('match')
  })
  it('멈춤 · 폐기 · 의견을 보낸 주장은 근거가 바뀌어도 견주지 않고, 닫은 작업은 주의 태그로만 보인다', async () => {
    const id = await approved({ out: ['results/tracked.csv'] })
    for (const v of ['pause', 'discard', 'send-back']) {
      await ok(judge(id, v, { reason: 'r' })); put('results/tracked.csv', `${v}\n`)
      expect((await mark1(id)).result).toBeUndefined()
      expect((await marks(id)).status.reasons.some((r) => r.kind === 'recheck')).toBe(false)
    }
    await ok(judge(id)); put('results/tracked.csv', 'again\n')
    await send('POST', `/tasks/${id}/close`, { kind: 'done' })
    expect((await marks(id)).status).toMatchObject({ top: 'closed', mine: false, cautions: [{ kind: 'closed-changed', claims: ['C-01'] }] })
  })
})

describe('실행 뒤에 바뀐 파일', () => {
  it('실행이 적은 해시와 지금 파일이 다르면 그 실행의 주의로 알리고, 승인은 막지 않는다', async () => {
    put('data-space/in.txt', '입력')
    const id = await withRun({ out: ['results/tracked.csv'], in: ['data-space/in.txt'] })
    expect(await mark1(id)).not.toHaveProperty('drift')
    put('results/tracked.csv', 'L,eta\n32,0.99\n')
    expect((await mark1(id)).drift).toEqual([{ run: 'R1', text: '실행 뒤 tracked.csv가 바뀜' }])
    put('data-space/in.txt', '다른 입력')
    await ok(judge(id))
    const m = await marks(id)
    expect(m.claims[0]).toMatchObject({ result: 'match', drift: [{ run: 'R1', text: '실행 뒤 tracked.csv가 바뀜' }, { run: 'R1', text: '실행 뒤 in.txt가 바뀜' }] })
    expect(m.status.reasons.some((r) => r.kind === 'recheck')).toBe(false)
    // 다시 돌려 기록한 실행은 지금 파일과 같다. 같은 파일을 든 앞 실행에만 주의가 남는다
    await run(id, { out: ['results/tracked.csv'] })
    await update(id, { evidence: [{ kind: 'run', ref: 'R1' }, { kind: 'run', ref: 'R2' }] })
    expect((await mark1(id)).drift!.map((d) => d.run)).toEqual(['R1', 'R1'])
  })
  it('해시를 모르거나 견줄 수 없으면 바뀌었다고 하지 않는다: 폴더 · 짧은 해시 · 없는 파일', async () => {
    put('data-space/many/a.txt', 'x'); put('data-space/gone.txt', 'x')
    const id = await withRun({ in: ['data-space/many', 'results/tracked.csv#abcdef0'], out: ['data-space/gone.txt'] })
    put('data-space/many/a.txt', 'y'); fs.rmSync(at('data-space/gone.txt'))
    expect(await mark1(id)).not.toHaveProperty('drift')
  })
  it('작업물은 앱이 적은 짧은 해시로도 견준다', async () => {
    const id = await withRun({ out: ['data-space/a.txt'] })
    const runs = at(`workbench/tasks/${id}.runs.jsonl`)
    put('workbench/outputs/2026-12-20-o1/plot.txt', 'v1')
    put('workbench/outputs/2026-12-20-o1/output.yaml', YAML.stringify({ format: 1, name: 'plot.txt', versions: [{ n: 1, at: '2026-12-20 10:00', by: 'claude-code', size: 2, sha: sha('v1').slice(0, 12) }] }))
    fs.writeFileSync(runs, fs.readFileSync(runs, 'utf8').replace(/"out":\[[^\]]*\]/, `"out":[{"output":"2026-12-20-o1","version":1,"sha":"${sha('v1').slice(0, 12)}","bytes":2}]`))
    expect((await mark1(id)).items.find((i) => i.ref === '2026-12-20-o1@1')?.hash).toBe(sha('v1'))
    expect(await mark1(id)).not.toHaveProperty('drift')
    put('workbench/outputs/2026-12-20-o1/plot.txt', 'v2')
    expect((await mark1(id)).drift).toEqual([{ run: 'R1', text: '실행 뒤 작업물 2026-12-20-o1@1이 바뀜' }])
  })
})

describe('C6 · 큰 파일', () => {
  it('큰 파일을 해시하는 동안 작업 목록 요청에 답한다', async () => {
    put('data-space/seed', '')
    const id = await withRun({ in: ['data-space/seed'] })
    fs.writeFileSync(at(`workbench/tasks/${id}.runs.jsonl`), fs.readFileSync(at(`workbench/tasks/${id}.runs.jsonl`), 'utf8').replace('data-space/seed', 'data-space/big.bin'))
    put('data-space/big.bin', ''); fs.truncateSync(at('data-space/big.bin'), 1.5 * 1024 ** 3)
    let done = false
    const hashing = marks(id).then((m) => { done = true; return m })
    let answered = 0
    for (let i = 0; i < 3; i++) { expect((await send('GET', '/tasks')).statusCode).toBe(200); if (!done) answered++ }
    expect(answered).toBe(3)
    expect((await hashing).claims[0]!.items.find((i) => i.kind === 'file')!.hash).toMatch(/^[0-9a-f]{64}$/)
  }, 60_000)
  it('크기와 수정 시각이 같아도 내용이 다르면 바뀜이다 (캐시를 믿지 않는다)', async () => {
    put('data-space/a.txt', 'aaaa'); const when = new Date('2026-01-01'); fs.utimesSync(at('data-space/a.txt'), when, when)
    const id = await withRun({ out: ['data-space/a.txt'] }); await ok(judge(id))
    const { seen } = await mark1(id)
    put('data-space/a.txt', 'bbbb'); fs.utimesSync(at('data-space/a.txt'), when, when)
    expect((await mark1(id)).result).toBe('changed')
    expect((await send('POST', `/tasks/${id}/claims/C-01/verdict`, { verdict: 'approve', seen })).statusCode).toBe(409)
  })
})

describe('C7 · 의견 전달', () => {
  const two = async (chat?: string) => report({ ...(chat ? { chat } : {}), title: 'Opinions', claims: { add: [claim(), claim()] } })
  const both = async (id: string) => { await ok(judge(id, 'send-back', { reason: '첫 의견' })); return ok(judge(id, 'send-back', { reason: '둘째 의견' }, 'C-02')) }
  const sentAt = (id: string) => front(id).claims!.map((c) => c['sent-at'])

  it('두 주장의 의견을 모아 한 번에 넣고 sent-at을 적는다', async () => {
    const chat = await openChat(); const id = await two(chat); const n = prompts.length
    expect((await both(id)).delivery).toBe('waiting')
    expect(sentAt(id)).toEqual([undefined, undefined])
    await vi.waitFor(() => expect(sentAt(id).every((s) => typeof s === 'string')).toBe(true))
    await vi.waitFor(() => expect(prompts.length).toBe(n + 1))
    expect(prompts.at(-1)).toContain('첫 의견'); expect(prompts.at(-1)).toContain('둘째 의견')
    expect((await marks(id)).delivery).toBe('none')
  })
  it('보내기 전에 사용자가 그 문장을 고쳐도 의견은 고친 문장과 함께 간다', async () => {
    const chat = await openChat('길게 생각해 주세요')
    await vi.waitFor(() => expect(holds.has(chat)).toBe(true))
    const id = await two(chat); await both(id)
    const was = (await read(id)).v2!.claims[0]!.statement, n = prompts.length
    expect((await send('PUT', `/tasks/${id}/claims/C-01/statement`, { text: '고친 문장', was })).statusCode).toBe(200)
    expect((await read(id)).v2!.claims[0]).toMatchObject({ statement: '고친 문장', verdict: 'send-back', reason: '첫 의견' })
    holds.get(chat)!()
    await vi.waitFor(() => expect(prompts.slice(n).some((p) => p.includes('고친 문장') && p.includes('첫 의견') && p.includes('rewritten this statement'))).toBe(true), { timeout: 5000 })
  })
  it('대화가 일하는 중이면 차례가 끝난 뒤에 보낸다', async () => {
    const chat = await openChat('길게 생각해 주세요')
    await vi.waitFor(() => expect(holds.has(chat)).toBe(true))
    const id = await two(chat); await both(id); await quiet()
    expect(sentAt(id)).toEqual([undefined, undefined])
    holds.get(chat)!()
    await vi.waitFor(() => expect(sentAt(id).every(Boolean)).toBe(true), { timeout: 5000 })
  })
  it('보관한 대화 · 없는 대화 · 맡은 대화가 없는 작업은 깨우지 않고 「의견 전달 못 함」이다. 새 대화를 열지 않는다', async () => {
    const chat = await openChat()
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${chat}/archive`, payload: { archived: true } })).statusCode).toBe(200)
    const count = await chatCount(); const n = prompts.length
    for (const c of [chat, 'c-none', undefined]) {
      const id = await two(c)
      expect((await both(id)).delivery).toBe('no-chat')
      await quiet()
      expect(sentAt(id)).toEqual([undefined, undefined])
      expect((await read(id)).v2!.status.top).toBe('undelivered')
      expect((await read(id)).v2!.claims[0]!.reason).toBe('첫 의견')
      fs.rmSync(file(id))
    }
    expect(prompts.length).toBe(n)
    expect(await chatCount()).toBe(count)
  })
  it('맡은 대화가 없거나 보관되었으면 연 주 대화가 의견을 받는다. 아직 열지 않은 주 대화는 깨우지 않는다 (12/26)', async () => {
    const main = (await app.inject({ method: 'POST', url: '/api/agent-chats/main', payload: { rid: RID } })).json().chat.id as string
    const early = await two(); expect((await both(early)).delivery).toBe('no-chat')
    await quiet()
    await app.inject({ method: 'POST', url: `/api/agent-chats/${main}/open-main`, payload: {} })
    await vi.waitFor(async () => expect((await chatOf(main)).state).toBe('idle'))
    // 앞서 못 보낸 의견은 저절로 가지 않고 「다시 보내기」로 간다
    expect((await marks(early)).delivery).toBe('unsent')
    const chat = await openChat(); const id = await two(chat)
    await app.inject({ method: 'POST', url: `/api/agent-chats/${chat}/archive`, payload: { archived: true } })
    expect((await both(id)).delivery).toBe('waiting')
    await vi.waitFor(() => expect(sentAt(id).every(Boolean)).toBe(true), { timeout: 5000 })
    await vi.waitFor(() => expect(prompts.some((p) => p.includes('첫 의견') && p.includes(`taskId ${id}`))).toBe(true))
    expect((await read(id)).v2!.chat).toBe(chat)
    // 뒤 시험은 주 대화가 없는 데서 시작한다
    await app.inject({ method: 'POST', url: `/api/agent-chats/${main}/archive`, payload: { archived: true } })
  })
  it('에이전트가 읽지 않은 의견이 있는 주장을 고치면 409로 의견을 건네고, 읽고 다시 보내면 받는다. 의견은 어느 쪽으로도 사라지지 않는다', async () => {
    const id = await two(); const old = (await read(id)).v2!.reportHash
    await both(id)
    const post = (payload: Record<string, unknown>) => send('POST', '/task-reports', { taskId: id, ...payload }, AGENT)
    const kept = text(id)
    for (const claims of [{ update: [{ id: 'C-01', condition: 'L=32' }] }, { add: [{ ...claim(), replaces: 'C-01' }] }]) {
      const r = await post({ baseHash: old, claims })
      expect(r.statusCode, r.body).toBe(409)
      expect(r.json().error).toContain('첫 의견'); expect(r.json().error).toContain('둘째 의견')
      expect(r.json().currentHash).toBe((await read(id)).v2!.reportHash)
      expect(text(id)).toBe(kept)
    }
    // 다른 칸만 고친 보고는 받지만, 그 답의 해시로는 의견을 읽은 것이 되지 않는다 (답에 의견의 글이 없다)
    const other = await post({ baseHash: old, summary: '새 결론' })
    expect(other.statusCode).toBe(200)
    expect(other.json().userChanged).toEqual(['verdicts'])
    const noText = await post({ process: '덮기', summary: '덮기' })
    for (const hash of [other.json().hash, noText.json().currentHash]) expect((await post({ baseHash: hash, claims: { update: [{ id: 'C-01', condition: 'L=32' }] } })).statusCode).toBe(409)
    expect((await read(id)).v2!.status.top).toBe('undelivered')
    // 409가 건넨 해시로 그대로 다시 보내면 받는다: 맡은 대화가 없는 앱 밖 에이전트도 막히지 않는다
    const told = await post({ baseHash: other.json().hash, claims: { update: [{ id: 'C-01', condition: 'L=32' }] } })
    const done = await post({ baseHash: told.json().currentHash, claims: { update: [{ id: 'C-01', condition: 'L=32' }] } })
    expect(done.statusCode, done.body).toBe(200)
    const [a, b] = (await read(id)).v2!.claims
    expect(a!.history).toMatchObject([{ verdict: 'send-back', reason: '첫 의견', by: 'rereport', sentAt: expect.stringMatching(/^\d{4}-/) }])
    expect(b).toMatchObject({ verdict: 'send-back', reason: '둘째 의견' }); expect(b!.sentAt).toBeUndefined()
  })
  it('일하는 중인 대화가 읽지 않은 의견을 보고로 내리지 못하고, 차례가 끝나면 의견이 전달된다', async () => {
    const chat = await openChat('길게 생각해 주세요')
    await vi.waitFor(() => expect(holds.has(chat)).toBe(true))
    const id = await two(chat); const old = (await read(id)).v2!.reportHash; const n = prompts.length
    await both(id)
    expect((await send('POST', '/task-reports', { chat, baseHash: old, claims: { update: [{ id: 'C-01', condition: 'L=32' }] } }, AGENT)).statusCode).toBe(409)
    holds.get(chat)!()
    await vi.waitFor(() => expect(sentAt(id).every(Boolean)).toBe(true), { timeout: 5000 })
    await vi.waitFor(() => expect(prompts.slice(n).some((p) => p.includes('첫 의견') && p.includes('둘째 의견'))).toBe(true))
  })
  it('대화에 넣지 못하면 sent-at을 적지 않는다', async () => {
    const chat = await openChat(); const id = await two(chat); await both(id)
    const rows = (await app.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const tried = vi.fn(() => { throw new Error('no') })
    new TaskOpinions(() => ({ listAll: () => rows, send: tried, stoppedByUser: () => false }), () => new Workbench(at('workbench')), WAIT).send(RID, id)
    expect(tried).toHaveBeenCalledTimes(1); expect(warn).toHaveBeenCalledTimes(1)
    expect(sentAt(id)).toEqual([undefined, undefined])
  })
  it('사용자가 멈춘 대화는 깨우지 않는다. 이어 간 뒤에는 「다시 보내기」로 보낸다', async () => {
    const chat = await openChat('길게 생각해 주세요')
    await vi.waitFor(() => expect(holds.has(chat)).toBe(true))
    const id = await two(chat); await both(id)
    expect((await marks(id)).delivery).toBe('waiting')
    await app.inject({ method: 'POST', url: `/api/agent-chats/${chat}/stop` })
    await vi.waitFor(async () => expect((await chatOf(chat)).state).toBe('stopped'))
    const n = prompts.length; await quiet()
    expect((await marks(id)).delivery).toBe('stopped')
    expect((await read(id)).v2!.status.top).toBe('undelivered')
    expect((await send('POST', `/tasks/${id}/send-opinions`)).json().delivery).toBe('stopped')
    expect(prompts.length).toBe(n); expect(sentAt(id)).toEqual([undefined, undefined])
    await app.inject({ method: 'POST', url: `/api/agent-chats/${chat}/messages`, payload: { text: '이어서 해 주세요' } })
    await vi.waitFor(async () => expect((await chatOf(chat)).state).toBe('idle'))
    expect((await marks(id)).delivery).toBe('unsent')
    expect((await send('POST', `/tasks/${id}/send-opinions`)).json().delivery).toBe('none')
    expect(sentAt(id).every(Boolean)).toBe(true)
  })
  it('에이전트가 멈춘 대화는 사용자가 멈춘 것이 아니라 의견을 받는다', async () => {
    const chat = await openChat('길게 생각해 주세요')
    await vi.waitFor(() => expect(holds.has(chat)).toBe(true))
    await app.inject({ method: 'POST', url: `/api/agent-chats/${chat}/stop`, headers: AGENT })
    await vi.waitFor(async () => expect((await chatOf(chat)).state).toBe('stopped'))
    const id = await two(chat); await both(id)
    await vi.waitFor(() => expect(sentAt(id).every(Boolean)).toBe(true))
  })
  it('되살린 대화에는 「다시 보내기」로 한 번에 보낸다', async () => {
    const chat = await openChat(); const id = await two(chat)
    const archive = (archived: boolean) => app.inject({ method: 'POST', url: `/api/agent-chats/${chat}/archive`, payload: { archived } })
    await archive(true); await both(id); await quiet(); await archive(false)
    expect((await marks(id)).delivery).toBe('unsent')
    const r = await send('POST', `/tasks/${id}/send-opinions`)
    expect(r.json().delivery).toBe('none')
    expect(sentAt(id).every(Boolean)).toBe(true)
  })
})

describe('C8 · 확인과 닫기', () => {
  it('주장이 없는 작업의 완료 조건을 확인하면 끝남이 되고, 주장이 있거나 보고가 바뀌었으면 거절한다', async () => {
    const id = await report({ title: 'No claims', summary: 's' })
    await send('PUT', `/tasks/${id}/plan`, { text: '목표', approve: true, baseHash: (await read(id)).v2!.reportHash })
    const base = (await read(id)).v2!.reportHash
    const r = await send('POST', `/tasks/${id}/end-confirm`, { baseHash: base })
    expect(r.json().task.v2.status.top).toBe('done')
    await report({ taskId: id, process: '더 함' })
    expect((await send('POST', `/tasks/${id}/end-confirm`, { baseHash: base })).statusCode).toBe(409)
    const c = await make()
    expect((await send('POST', `/tasks/${c}/end-confirm`, { baseHash: (await read(c)).v2!.reportHash })).statusCode).toBe(409)
  })
  it('완료 조건 확인을 취소하면 확인한 때만 지우고 다시 내 차례가 된다. 확인하지 않았거나 닫은 작업은 거절한다 (12/28)', async () => {
    const id = await report({ title: 'Cancel end', summary: 's' })
    expect((await send('DELETE', `/tasks/${id}/end-confirm`)).statusCode).toBe(409)
    await send('PUT', `/tasks/${id}/plan`, { text: '목표', approve: true, baseHash: (await read(id)).v2!.reportHash })
    const before = text(id)
    await send('POST', `/tasks/${id}/end-confirm`, { baseHash: (await read(id)).v2!.reportHash })
    const r = await send('DELETE', `/tasks/${id}/end-confirm`)
    expect(r.json().task.v2.status).toMatchObject({ top: 'confirm', reasons: [{ kind: 'end-confirm' }] })
    expect(text(id)).toBe(before)
    await send('POST', `/tasks/${id}/end-confirm`, { baseHash: (await read(id)).v2!.reportHash })
    await send('POST', `/tasks/${id}/close`, { kind: 'pause' })
    const kept = text(id)
    expect((await send('DELETE', `/tasks/${id}/end-confirm`)).statusCode).toBe(409)
    expect(text(id)).toBe(kept)
  })
  it('닫은 작업을 다른 상태로 바로 바꿀 수 있다 (12/28 상태 메뉴)', async () => {
    const id = await report({ title: 'Change kind', summary: 's' })
    await send('POST', `/tasks/${id}/close`, { kind: 'pause', note: '잠시' })
    const r = await send('POST', `/tasks/${id}/close`, { kind: 'drop' })
    expect(r.json().task.v2.closed.kind).toBe('drop')
    expect(r.json().task.v2.closed.note).toBeUndefined()
  })
  it('닫기 셋과 다시 열기는 claims를 바꾸지 않고, 닫은 동안 판정을 거절하고, 열면 상태를 다시 계산한다', async () => {
    const id = await report({ title: 'Close', claims: { add: [claim(), claim()] } })
    await ok(judge(id, 'approve', { reason: 'ok' }))
    const claims = front(id).claims; const status = (await read(id)).v2!.status
    for (const kind of ['pause', 'drop', 'done']) {
      const r = await send('POST', `/tasks/${id}/close`, { kind, note: '메모' })
      expect(r.json().task.v2).toMatchObject({ closed: { kind, note: '메모' }, status: { top: 'closed', note: kind } })
      expect(front(id).claims).toEqual(claims)
      expect((await judge(id, 'approve', {}, 'C-02')).statusCode).toBe(409)
      expect((await send('POST', `/tasks/${id}/close`, { kind })).statusCode).toBe(409)
      expect((await send('POST', `/tasks/${id}/reopen`)).json().task.v2.status).toEqual(status)
      expect(front(id).claims).toEqual(claims)
    }
  })
  it('에이전트의 같은 요청은 403이고 파일이 그대로다', async () => {
    const id = await report({ title: 'Agent close', summary: 's' }); const kept = text(id)
    for (const [url, body] of [['end-confirm', { baseHash: (await read(id)).v2!.reportHash }], ['close', { kind: 'done' }], ['reopen', {}]] as const) {
      expect((await send('POST', `/tasks/${id}/${url}`, body, AGENT)).statusCode).toBe(403)
    }
    expect((await send('DELETE', `/tasks/${id}/end-confirm`, undefined, AGENT)).statusCode).toBe(403)
    expect((await send('PUT', `/tasks/${id}/title`, { title: '바꿈', was: 'Agent close' }, AGENT)).statusCode).toBe(403)
    expect(text(id)).toBe(kept)
  })
})

describe('제목 고치기 (12/28)', () => {
  const title = (id: string, next: string, was: string) => send('PUT', `/tasks/${id}/title`, { title: next, was })
  it('머리말의 제목만 바꾸고 파일 이름과 id는 그대로다. 본 제목이 지금과 다르면 409이고 덮어쓰지 않는다', async () => {
    const id = await report({ title: 'First title', summary: 's' })
    const before = text(id)
    const r = await title(id, '  고친\n 제목: 둘 ', 'First title')
    expect(r.json().task).toMatchObject({ id, title: '고친 제목: 둘' })
    expect({ ...front(id), title: 0 }).toEqual({ ...YAML.parse(before.split('---\n')[1]!), title: 0 })
    expect(text(id).split('---\n').slice(2)).toEqual(before.split('---\n').slice(2))
    const kept = text(id)
    expect((await title(id, '늦은 제목', 'First title')).statusCode).toBe(409)
    expect((await title(id, ' ', '고친 제목: 둘')).statusCode).toBe(400)
    expect((await title(id, '가'.repeat(81), '고친 제목: 둘')).statusCode).toBe(400)
    expect(text(id)).toBe(kept)
  })
  it('에이전트의 다음 보고는 사용자가 고친 제목을 되돌리지 않는다. 읽은 판이 옛 것이어도 보고를 막지 않는다', async () => {
    const id = await report({ title: 'Agent title', summary: 's' })
    const baseHash = (await read(id)).v2!.reportHash
    await title(id, '사용자가 고친 제목', 'Agent title')
    await report({ taskId: id, title: 'Agent title', summary: '새 결론', baseHash })
    expect(await read(id)).toMatchObject({ title: '사용자가 고친 제목', v2: { sections: { summary: '새 결론' } } })
  })
})

describe('스위치 (task-format: 2)', () => {
  it('켜지 않은 저장소는 옛 길이 그대로이고 새 길은 거절한다', async () => {
    const id = await make(); const yaml = fs.readFileSync(at('workbench/research.yaml'), 'utf8'); const seen = (await mark1(id)).seen; const kept = text(id)
    put('workbench/research.yaml', yaml.replace('task-format: 2\n', ''))
    try {
      // 옛 형식의 판단 · 답 · 다음 지시도 사용자만 한다. 에이전트의 요청은 파일을 바꾸지 않는다
      const mine = (await send('POST', '/tasks', { title: 'Mine', task: '대조', endCondition: '표 하나' })).json().task as Task
      await send('POST', `/tasks/${mine.id}/report`, { kind: 'result', conclusion: '됨', endCheck: 'pass', summary: 's', evidence: 'e', ask: ['맞나요?'], next: [{ task: '다음 일' }], baseHash: mine.hash }, AGENT)
      const result = await read(mine.id); expect(result.state).toBe('result'); const was = text(mine.id)
      const baseHash = result.hash
      const calls = [['judge', { verdict: 'approve', baseHash }], ['next', { i: 1, action: 'drop', baseHash }], ['answer', { n: 1, answer: '네', baseHash }]] as const
      for (const [url, body] of calls) expect((await send('POST', `/tasks/${mine.id}/${url}`, body, AGENT)).statusCode, url).toBe(403)
      expect(text(mine.id)).toBe(was)
      for (const [url, body] of [...calls].reverse()) { const { hash } = await read(mine.id); expect((await send('POST', `/tasks/${mine.id}/${url}`, { ...body, baseHash: hash })).statusCode, url).toBe(200) }
      const old = (await send('POST', '/tasks', { title: 'Old task', task: '대조', endCondition: '표 하나' })).json().task as Task
      expect(old.format).toBeUndefined()
      const done = await send('POST', `/tasks/${old.id}/judge`, { verdict: 'pause', note: 'n', baseHash: old.hash })
      expect(done.json().task).toMatchObject({ state: 'paused', judged: [{ verdict: 'pause' }] })
      const bytes = text(old.id)
      expect((await send('POST', `/tasks/${old.id}/close`, { kind: 'done' })).statusCode).toBe(409)
      expect(text(old.id)).toBe(bytes)
      expect((await send('POST', `/tasks/${id}/claims/C-01/verdict`, { verdict: 'approve', seen })).statusCode).toBe(409)
      expect(text(id)).toBe(kept)
    } finally { put('workbench/research.yaml', yaml) }
  })
  it('작업 목록은 저장소가 켠 때만 format2를 싣는다: 화면이 옛 형식을 읽기 화면으로 바꾸는 스위치다 (C17)', async () => {
    expect((await send('GET', '/tasks')).json().format2).toBe(true)
    const yaml = fs.readFileSync(at('workbench/research.yaml'), 'utf8')
    put('workbench/research.yaml', yaml.replace('task-format: 2\n', ''))
    try { expect((await send('GET', '/tasks')).json()).not.toHaveProperty('format2') } finally { put('workbench/research.yaml', yaml) }
  })
})
