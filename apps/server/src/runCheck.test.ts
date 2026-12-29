// 독립 검산 (명세 110 C1–C6 · C11의 서버 쪽): 여는 길, 가림, 쓰기 제한, 사본, 기준과 커밋, 저절로 보관. 불일치 규칙(C7)은 taskVerdict.test.ts.
// 저장소는 진짜 git 저장소이고, 에이전트는 가짜 실행기다: 실제 모델은 돌리지 않는다
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { Chat } from '@rw/core/contract/agentChats'
import type { RunRecord, TaskMarks, TaskRuns } from '@rw/core/contract/tasks'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunInput } from './agentChats.js'
import { buildApp } from './app.js'
import { codexBoxFor, CODEX_TESTED } from './codexBox.js'
import { wallFor, wallsHere } from './envFolders.js'
import { isInside } from './fsutil.js'
import { fixture } from './testkit.js'

type Make = (appChat?: string, central?: boolean, chat?: string) => McpServer
const got: { make?: Make } = {}
vi.mock('./agentMcpHttp.js', async (orig) => {
  const real = await orig<typeof import('./agentMcpHttp.js')>()
  return { ...real, registerChatMcp: (app: Parameters<typeof real.registerChatMcp>[0], make: Make) => { got.make = make; return real.registerChatMcp(app, make) } }
})

/** 벽이 선 맥처럼 돌릴 때만 켠다 (CI는 리눅스): 대화의 임시 폴더는 시험 폴더 안에 만들고, Codex의 벽을 짜는 곳이 청한 이름을 적는다 */
const mac = vi.hoisted(() => ({ on: false, dir: '', walled: [] as string[] }))
vi.mock('./envFolders.js', async (orig) => {
  const real = await orig<typeof import('./envFolders.js')>()
  const over: Pick<typeof real, 'wallsHere' | 'walls' | 'ownTemp' | 'wallForRun'> = {
    wallsHere: () => mac.on || real.wallsHere(), walls: (...a) => mac.on || real.walls(...a),
    ownTemp: (s) => { if (!mac.on) return real.ownTemp(s); const d = path.join(mac.dir, s); fs.mkdirSync(d, { recursive: true }); return d },
    wallForRun: async (...a) => { if (!mac.on) return real.wallForRun(...a); mac.walled.push(a[2]); return undefined },
  }
  return { ...real, ...over }
})

const RID = 'sample-research', R = `/api/researches/${RID}`, AGENT = { 'x-rw-agent': 'claude-code' }
const SECRETS = ['비밀 결론', '비밀 풀이', 'wrote-by-agent', '비밀 의견', '앞선 검산의 말', 'c-original']
let tmp: string, repo: string, app: ReturnType<typeof buildApp>, taskId: string, first: string
const prompts = new Map<string, string[]>(), holds = new Map<string, () => void>()
async function* turn(input: RunInput, prompt: string) {
  prompts.set(input.chat!, [...(prompts.get(input.chat!) ?? []), prompt])
  await new Promise<void>((r) => { holds.set(input.chat!, r); input.signal.addEventListener('abort', () => r()) })
  yield { type: 'text' as const, text: '네.' }
  yield { type: 'result' as const, ok: true }
}
const briefs = new Map<string, string>()
const runner: AgentRunner = async function* (input) {
  briefs.set(input.chat!, input.brief)
  const it = input.inbox![Symbol.asyncIterator]()
  for (let prompt: string | undefined = input.prompt; prompt !== undefined;) { yield* turn(input, prompt); const x = await it.next(); prompt = x.done ? undefined : x.value.prompt }
}
const at = (p: string) => path.join(repo, p)
const put = (p: string, text: string) => { fs.mkdirSync(path.dirname(at(p)), { recursive: true }); fs.writeFileSync(at(p), text) }
const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=R', '-c', 'user.email=r@example.com', ...args], { cwd: repo, stdio: 'pipe' }).toString()
const post = (url: string, payload: Record<string, unknown>, headers = {}) => app.inject({ method: 'POST', url: `${R}${url}`, headers, payload })
const ok = async (p: ReturnType<typeof post>) => { const r = await p; expect(r.statusCode, r.body).toBe(200); return r.json() }
let n = 0
/** 앱은 사본을 지우지 않는다: 시험이 만든 것은 시험이 치운다 */
const copies: string[] = []
const run = async (payload: Record<string, unknown> = {}) => (await ok(post('/task-runs', { taskId, requestId: `r${++n}`, cmd: 'python run.py --seed 1', result: '0.23', ...payload }, AGENT))).runId as string
const runs = async () => (await app.inject({ method: 'GET', url: `${R}/tasks/${taskId}/runs` })).json() as TaskRuns
const runOf = async (id: string) => (await runs()).runs.find((r) => r.id === id) as RunRecord
const chatOf = async (id: string): Promise<Chat> => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
const check = (id: string, body: Record<string, unknown> = {}, headers = {}) => post(`/tasks/${taskId}/runs/${id}/check`, { start: {}, ...body }, headers)
const opened = async (id: string, body: Record<string, unknown> = {}) => {
  const chat = (await ok(check(id, body))).chat as string
  await vi.waitFor(() => expect(prompts.get(chat)?.length).toBe(1))
  const prompt = prompts.get(chat)![0]!
  const dir = /in (\/\S*rw-check-\S*)/.exec(prompt)![1]!
  copies.push(path.dirname(dir))
  return { chat, prompt, dir }
}
const endTurn = async (chat: string) => { holds.get(chat)!(); await vi.waitFor(async () => expect((await chatOf(chat)).state).toBe('idle')) }
const report = (chat: string, checks: Record<string, unknown>, more: Record<string, unknown> = {}) =>
  post('/task-runs', { taskId, chat, requestId: `c${++n}`, cmd: 'python run.py --seed 1', result: '0.231', checks: { taskId, runId: first, ...checks }, ...more }, AGENT)
const client = async (chat: string) => {
  const [a, b] = InMemoryTransport.createLinkedPair()
  await got.make!(undefined, undefined, chat).connect(a)
  const c = new Client({ name: 'claude-code', version: '0' })
  await c.connect(b)
  return c
}
/** 프로젝트 폴더의 모든 파일 (git 폴더도. 색인의 시각까지 그대로인지 보려고) */
const shot = () => {
  const out: Record<string, string> = {}
  const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.isFile()) out[path.relative(repo, p)] = createHash('sha256').update(fs.readFileSync(p)).digest('hex') } }
  walk(repo)
  return out
}

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-runcheck-'))
  repo = path.join(tmp, RID)
  fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
  put('workbench/research.yaml', `${fs.readFileSync(at('workbench/research.yaml'), 'utf8').trimEnd()}\ntask-format: 2\n`)
  put('.gitignore', 'data-space/\n')
  put('run.py', 'print(0.23)\n'); put('uv.lock', 'old\n'); put('results/out.csv', 'eta\n0.23\n'); put('한글 폴더/입력.csv', '1\n')
  put('workbench/tasks/2026-01-01-old.md', '비밀 결론\n')
  execFileSync('git', ['init', '-q', '-b', 'main', repo])
  git('add', '.'); git('commit', '-qm', 'init')
  put('data-space/big.h5', 'BIG')
  app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentCommits: false })
  expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
  taskId = (await ok(post('/task-reports', { title: 'Check task', summary: '비밀 결론', process: '### 1) 유도\n\n비밀 풀이', claims: { add: [{ statement: '지수가 0.23이다', condition: 'L=32', evidence: [] }] } }, { 'x-rw-agent': 'wrote-by-agent' }))).taskId
  first = await run({ in: ['data-space/big.h5', '한글 폴더/입력.csv'], out: ['results/out.csv'], compare: 'rtol 1e-2' })
  const base = (await app.inject({ method: 'GET', url: `${R}/tasks/${taskId}` })).json().task.v2.reportHash
  await ok(post('/task-reports', { taskId, baseHash: base, claims: { update: [{ id: 'C-01', evidence: [{ kind: 'run', ref: first }] }] } }, AGENT))
  await run({ checks: { taskId, runId: first, result: 'match', criterion: 'x', diff: '앞선 검산의 말' }, result: '앞선 검산의 말' })
  // 검산 전에 코드가 앞으로 갔다
  put('run.py', 'print(9)\n'); put('uv.lock', 'new\n'); git('add', 'run.py', 'uv.lock'); git('commit', '-qm', 'next')
})
// 함께 도는 대화 수에 한도가 있다: 시험마다 연 차례를 끝낸다
afterEach(async () => { for (const [chat, done] of holds) { done(); await vi.waitFor(async () => expect((await chatOf(chat)).state).toBe('idle')) } holds.clear() })
afterAll(async () => {
  for (const r of holds.values()) r()
  await app.close()
  for (const d of [tmp, ...copies]) fs.rmSync(d, { recursive: true, force: true })
})

describe('독립 검산 (명세 110)', () => {
  it('C1 첫 말과 task_read에 자료만 있고 원래 대화 · 작성자 · 판정 · 앞선 검산 · 3절이 없다', async () => {
    const { chat, prompt } = await opened(first, { criterion: 'rtol 1e-2' })
    for (const x of ['지수가 0.23이다', 'L=32', 'python run.py --seed 1', '0.23', 'rtol 1e-2', 'results/out.csv']) expect(prompt).toContain(x)
    const c = await client(chat), r = JSON.stringify((await c.callTool({ name: 'task_read', arguments: { project: RID, id: taskId } })).content)
    expect(r).toContain('지수가 0.23이다')
    const seen = JSON.stringify((await chatOf(chat)).items)
    for (const s of SECRETS) { expect(prompt).not.toContain(s); expect(r).not.toContain(s); expect(seen).not.toContain(s) }
    // 다른 작업을 물어도 맡은 것만
    expect(JSON.stringify((await c.callTool({ name: 'task_read', arguments: { project: RID, id: '2026-01-01-old' } })).content)).not.toContain('비밀 결론')
    // 누를 때마다 새 대화, 부모 없음, 사용자만
    const again = await opened(first)
    expect(again.chat).not.toBe(chat)
    expect((await chatOf(chat)).parent).toBeUndefined()
    expect((await check(first, {}, AGENT)).statusCode).toBe(403)
  })

  it('C2 도구는 task_run_add · wake_later · chat_title과 읽기만 남고', async () => {
    const { chat } = await opened(first), c = await client(chat), tools = (await c.listTools()).tools
    expect(tools.filter((t) => !t.annotations?.readOnlyHint).map((t) => t.name).filter((x) => !['wake_later', 'chat_title'].includes(x))).toEqual(['task_run_add'])
    expect(tools.map((t) => t.name)).not.toContain('task_list')
    expect(c.getInstructions()).not.toContain('task_report')
    const row = await chatOf(chat)
    expect(row.asked).toEqual({ kind: 'run-check', task: taskId, run: first })
  })

  it('C2 다른 대상 · 보고 · 다른 칸의 기록을 거절한다', async () => {
    const { chat } = await opened(first), before = (await runs()).runs.length
    const other = await run()
    const bad = [
      report(chat, { runId: other, result: 'no-criterion', diff: '0' }),
      report(chat, { taskId: '2026-01-01-old', result: 'no-criterion', diff: '0' }),
      post('/task-runs', { taskId, chat, requestId: 'plain', cmd: 'x', result: '1' }, AGENT),
      post('/task-runs', { chat, requestId: 'mine', cmd: 'x', result: '1' }, AGENT),
      report(chat, { result: 'no-criterion', diff: '0' }, { out: ['results/out.csv'] }),
      report(chat, { result: 'no-criterion', diff: '0' }, { kind: 'formal' }),
      report(chat, { result: 'no-criterion', diff: '0' }, { supersedes: first }),
      post('/task-reports', { taskId, chat, summary: '덮어쓰기' }, AGENT),
      post('/task-reports', { chat, title: 'New', summary: '새 작업' }, AGENT),
    ]
    for (const r of await Promise.all(bad)) expect([400, 403], r.body).toContain(r.statusCode)
    expect((await runs()).runs.length).toBe(before + 1)
    // 자기가 적은 검산은 정정한다
    const mine = (await ok(report(chat, { result: 'no-criterion', diff: '0.001' }))).runId as string
    await ok(report(chat, { result: 'no-criterion', diff: '0.002' }, { supersedes: mine }))
  })

  it('C3 · C5 앱이 정한 기준과 다시 돌린 커밋을 적는다', async () => {
    const { chat } = await opened(first, { criterion: '  rtol 1e-2 ' })
    expect((await report(chat, { result: 'no-criterion', diff: '0' })).statusCode).toBe(400)
    const id = (await ok(report(chat, { result: 'match', criterion: 'rtol 1', diff: '4e-3' }))).runId as string
    const old = git('rev-parse', 'HEAD~1').trim(), r = await runOf(id)
    expect(r).toMatchObject({ commit: old, dirty: false, checks: { result: 'match', criterion: 'rtol 1e-2', diff: '4e-3' } })
    expect(r.env.locks).toEqual((await runOf(first)).env.locks)
    const bare = await opened(first)
    expect(bare.prompt).toContain('no criterion')
    for (const result of ['match', 'mismatch']) expect((await report(bare.chat, { result, criterion: '내 기준', diff: '0' })).statusCode).toBe(400)
    const none = await runOf((await ok(report(bare.chat, { result: 'no-criterion', criterion: '내 기준', diff: '4e-3' }))).runId)
    expect(none.checks?.criterion).toBeUndefined()
  })

  it('C4 프로젝트 폴더와 git은 그대로이고, 사본은 그 커밋이며 작업 문서가 없다', async () => {
    const before = shot()
    const { chat, dir, prompt } = await opened(first)
    expect(shot()).toEqual(before)
    // 검산 대화가 읽고 쓰는 자리: 벽이 서면 벽이 여는 폴더 안, 아니면 격리가 쓰기를 여는 /tmp/claude
    if (wallsHere()) {
      const wall = wallFor({ cwd: repo, configDir: path.join(tmp, 'config'), folders: { read: [], write: [], files: [] }, tools: [], readOnly: false })!
      for (const open of [wall.dirs, wall.opened]) expect(open.some((d) => isInside(d, fs.realpathSync(dir))), dir).toBe(true)
      expect(dir).toMatch(/^\/tmp\//) // 명령 판정이 임시 폴더로 보는 꼴
    } else if (process.platform !== 'win32') expect(dir).toMatch(/^\/tmp\/claude\/rw-check-/)
    expect(fs.readFileSync(path.join(dir, 'run.py'), 'utf8')).toBe('print(0.23)\n')
    expect(fs.readFileSync(path.join(dir, '한글 폴더/입력.csv'), 'utf8')).toBe('1\n')
    expect(fs.existsSync(path.join(dir, 'workbench/tasks'))).toBe(false)
    expect(prompt).toContain(`한글 폴더/입력.csv: in the copy`)
    expect(prompt).toContain(`is at ${at('data-space/big.h5')}`)
    // 다시 돌린 결과가 사본의 파일을 바꿔도, 승인한 주장은 그대로다
    const seen = async () => ((await app.inject({ method: 'GET', url: `${R}/tasks/${taskId}/marks` })).json() as TaskMarks).claims[0]!
    await ok(post(`/tasks/${taskId}/claims/C-01/verdict`, { verdict: 'approve', seen: (await seen()).seen }))
    fs.writeFileSync(path.join(dir, 'results/out.csv'), 'eta\n0.99\n')
    await ok(report(chat, { result: 'no-criterion', diff: '0.76' }))
    expect((await seen()).items.filter((i) => i.now !== 'match')).toEqual([])
  })

  it.skipIf(process.platform === 'win32')('C4 벽이 선 맥의 Codex 대화는 사본을 자기 임시 폴더에 받는다 (12/26)', async () => {
    mac.on = true; mac.dir = path.join(tmp, 'temps')
    try {
      const { chat, dir } = await opened(first, { start: { agent: 'codex' } })
      expect((await chatOf(chat)).agent).toBe('codex')
      expect(fs.readFileSync(path.join(dir, 'run.py'), 'utf8')).toBe('print(0.23)\n')
      // Codex의 벽을 짜는 곳이 같은 이름의 임시 폴더를 연다: 이름이 어긋나면 사본을 읽지 못한다
      const bin = path.join(tmp, 'codex'); fs.writeFileSync(bin, `#!/bin/sh\necho "codex-cli ${CODEX_TESTED[0]}0"\n`, { mode: 0o755 })
      await codexBoxFor({ cwd: repo, chat, write: 'notes', mode: 'edit', extraDirs: [], folders: { read: [], write: [], files: [] } }, path.join(tmp, 'config'), bin, process.env)
      expect(mac.walled).toHaveLength(1)
      expect(isInside(path.join(fs.realpathSync(mac.dir), mac.walled[0]!), fs.realpathSync(dir)), dir).toBe(true)
      // Claude 대화의 자리는 그대로 (임시 폴더의 이름이 세션 id라 열기 전에는 모른다)
      expect(isInside(mac.dir, (await opened(first)).dir)).toBe(false)
    } finally { mac.on = false }
  })

  it('C4 해시가 다르거나 없는 입력은 검산 불가로 적게 알린다', async () => {
    put('data-space/big.h5', 'CHANGED')
    expect((await opened(first)).prompt).toMatch(/big\.h5: changed since the run/)
    fs.rmSync(at('data-space/big.h5'))
    expect((await opened(first)).prompt).toMatch(/big\.h5: missing on this computer/)
    put('data-space/big.h5', 'BIG')
  })

  it('C6 커밋하지 않은 코드 · 이 컴퓨터에 없는 커밋 · 검산 줄 · Lean은 열지 못하고 까닭을 준다', async () => {
    put('run.py', 'print(1)\n')
    const dirty = await run()
    git('checkout', '-q', 'run.py')
    const formal = await run({ kind: 'formal' }), checked = (await runs()).runs.find((r) => r.checks)!.id
    const file = at(`workbench/tasks/${taskId}.runs.jsonl`), lines = fs.readFileSync(file, 'utf8').trimEnd().split('\n')
    const last = JSON.parse(lines.find((l) => JSON.parse(l).id === first)!)
    const { commit: _c, ...bare } = last
    fs.appendFileSync(file, `${JSON.stringify({ ...last, id: 'R900', requestId: 'far', commit: 'f'.repeat(40) })}\n${JSON.stringify({ ...bare, id: 'R901', requestId: 'none' })}\n`)
    for (const id of [dirty, formal, checked, 'R900', 'R901']) { const r = await check(id); expect(r.statusCode, id).toBe(409); expect(r.json().error).toBeTruthy() }
    expect((await runs()).lost).toEqual(['f'.repeat(40)])
    expect((await check('R999')).statusCode).toBe(404)
  })

  it('C11 보고를 마치고 쉬는 대화만 한 번 보관한다. 검산 불가 · 보고 없음 · 확인 예약이 남은 대화는 두고 본다', async () => {
    const one = async (what?: Record<string, unknown>, alarm = false) => {
      const x = await opened(first)
      if (what) await ok(report(x.chat, what))
      if (alarm) await ok(app.inject({ method: 'POST', url: `/api/agent-chats/${x.chat}/alarm`, headers: AGENT, payload: { minutes: 30, check: 'x' } }))
      expect((await chatOf(x.chat)).archived).toBe(false)
      await endTurn(x.chat)
      return x
    }
    const done = await one({ result: 'no-criterion', diff: '0' }), unable = await one({ result: 'unable' }), silent = await one(), later = await one({ result: 'no-criterion', diff: '0' }, true)
    await vi.waitFor(async () => expect((await chatOf(done.chat)).archived).toBe(true))
    for (const c of [unable, silent, later]) expect((await chatOf(c.chat)).archived).toBe(false)
    expect((await chatOf(unable.chat)).asked?.reported).toBe('unable')
    // 꺼내 이야기해도 다시 넣지 않는다
    await ok(app.inject({ method: 'POST', url: `/api/agent-chats/${done.chat}/archive`, payload: { archived: false } }))
    await ok(app.inject({ method: 'POST', url: `/api/agent-chats/${done.chat}/messages`, payload: { text: '왜?' } }))
    await vi.waitFor(() => expect(prompts.get(done.chat)?.length).toBe(2))
    await endTurn(done.chat)
    expect((await chatOf(done.chat)).archived).toBe(false)
  })
})
