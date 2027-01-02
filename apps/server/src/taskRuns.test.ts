// 명세 106 PR 2 (C7 · C12): 실행 기록을 작업 옆 runs.jsonl에 덧붙이고, 에이전트가 MCP로 만든 형식 2 파일이 커밋된다.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import type { AgentRunner } from './agentChats.js'
import { RUN_OVERFLOW_DIR } from './taskId.js'
import { app, R, repo, tmp, useSampleApp } from './testkit.js'

useSampleApp()

const dir = () => path.join(repo, 'workbench/tasks')
const runsFile = (id: string) => path.join(dir(), `${id}.runs.jsonl`)
const lines = (id: string) => fs.readFileSync(runsFile(id), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>)
const yaml = () => path.join(repo, 'workbench/research.yaml')
let research = ''
beforeEach(() => {
  research ||= fs.readFileSync(yaml(), 'utf8')
  fs.rmSync(dir(), { recursive: true, force: true }); fs.mkdirSync(dir(), { recursive: true })
  fs.writeFileSync(yaml(), `${research.trimEnd()}\ntask-format: 2\n`)
})

const AGENT = { 'x-rw-agent': 'claude-code' }
const post = (url: string, payload: Record<string, unknown>) => app.inject({ method: 'POST', url: `${R}${url}`, headers: AGENT, payload })
const run = (payload: Record<string, unknown>) => post('/task-runs', { cmd: 'python run.py --seed 1', result: 'eta = 0.23', ...payload })
const task = async (title = 'Runs') => (await post('/task-reports', { title, summary: '결론' })).json().taskId as string
const runsOf = async (id: string) => (await app.inject({ method: 'GET', url: `${R}/tasks/${id}/runs` })).json()

describe('C7 · task_run_add', () => {
  it('실행 id는 서버가 R1부터 매기고, 줄마다 format: 1과 서버가 채운 칸을 적는다', async () => {
    const id = await task()
    fs.mkdirSync(path.join(repo, 'data-space'), { recursive: true })
    fs.writeFileSync(path.join(repo, 'data-space/eta.csv'), 'L,eta\n32,0.23\n')
    const a = await run({ taskId: id, requestId: 'a', out: ['data-space/eta.csv', 'data-space/none.csv'], in: ['data-space/eta.csv'], compare: { rtol: 0.01 }, chat: 'c-1' })
    const b = await run({ taskId: id, requestId: 'b', result: 'eta = 0.24', compare: '그림을 눈으로 견준다' })
    expect([a.json(), b.json()]).toEqual([{ taskId: id, runId: 'R1' }, { taskId: id, runId: 'R2' }])
    const [r1, r2] = lines(id)
    expect(r1).toMatchObject({ format: 1, id: 'R1', agent: 'claude-code', chat: 'c-1', requestId: 'a', cmd: 'python run.py --seed 1', result: 'eta = 0.23', compare: { rtol: 0.01 } })
    expect(r1!.at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
    expect(r1!.env).toMatchObject({ host: `${process.platform} ${process.arch}` })
    const out = r1!.out as { path: string; sha?: string; bytes?: number; missing?: boolean }[]
    expect(out[0]).toMatchObject({ path: 'data-space/eta.csv', bytes: 14 })
    expect(out[0]!.sha).toMatch(/^[0-9a-f]{64}$/)
    expect(out[1]).toEqual({ path: 'data-space/none.csv', missing: true })
    expect(r1!.in).toEqual([`data-space/eta.csv#${out[0]!.sha}`])
    expect(r2).toMatchObject({ id: 'R2', compare: '그림을 눈으로 견준다' })
    expect(r2!.chat).toBeUndefined()
    const read = await runsOf(id)
    expect(read.runs.map((r: { id: string }) => r.id)).toEqual(['R1', 'R2'])
    expect(read).toMatchObject({ duplicates: [], skipped: 0 })
  })

  it('잠금 파일은 맨 위와, 실행이 가리킨 파일의 폴더에서 맨 위까지 찾아 적는다. 가리키지 않은 폴더와 저장소 밖은 보지 않는다', async () => {
    const id = await task()
    const put = (f: string, text = 'x\n') => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), text) }
    const made = ['analysis/uv.lock', 'analysis/fit/run.py', 'analysis/fit/Manifest.toml', 'sim/in/a.csv', 'sim/Cargo.lock', 'other/poetry.lock']
    for (const f of made) put(f)
    const outside = fs.mkdtempSync(path.join(tmp, 'locks-out-'))
    fs.writeFileSync(path.join(outside, 'uv.lock'), 'x\n'); fs.symlinkSync(outside, path.join(repo, 'linked'))
    try {
      const names = async (n: string, payload: Record<string, unknown>) => { expect((await run({ taskId: id, requestId: n, ...payload })).statusCode).toBe(200); return (lines(id).at(-1)!.env as { locks: string[] }).locks.map((l) => l.replace(/#[0-9a-f]{64}$/, '')) }
      const top = await names('a', {})
      expect(top.some((l) => l.includes('/'))).toBe(false)
      // 명령에 적힌 경로: 그 파일의 폴더와 그 위 폴더
      expect(await names('b', { cmd: 'python "analysis/fit/run.py" --seed 1' })).toEqual([...top, 'analysis/fit/Manifest.toml', 'analysis/uv.lock'])
      // 입력 파일과 폴더로 적은 낱말
      expect(await names('c', { cmd: 'cargo run', in: ['sim/in/a.csv'] })).toEqual([...top, 'sim/Cargo.lock'])
      expect(await names('d', { cmd: 'cd analysis && uv run fit.py' })).toEqual([...top, 'analysis/uv.lock'])
      // 저장소 밖(.. · 밖을 가리키는 링크)과 없는 경로는 건너뛴다
      expect(await names('e', { cmd: `python linked/run.py ../x.py ${outside} none/run.py linked` })).toEqual(top)
    } finally { fs.rmSync(path.join(repo, 'linked'), { force: true }); for (const f of ['analysis', 'sim', 'other']) fs.rmSync(path.join(repo, f), { recursive: true, force: true }) }
  })

  it('수치 · 기호 결과는 근거의 세기를 함께 적어야 받고, 앞 판의 줄과 모르는 결과도 실행으로 읽는다', async () => {
    const id = await task()
    const found = (n: string, finding: unknown, kind?: string) => run({ taskId: id, requestId: n, finding, ...(kind ? { kind } : {}) })
    const good = [
      { method: 'numeric', result: 'none-found', coverage: 'sample', range: '600 random states, d = 2..4', tool: 'NumPy' },
      { method: 'numeric', result: 'counterexample', at: 'x = 0.3: gap 0.1, error 1e-12', tool: 'NumPy' },
      { method: 'symbolic', result: 'holds', assumes: ['x > 0'], tool: 'SymPy' },
      { method: 'symbolic', result: 'differs', at: 'x = -1', tool: 'SymPy' },
      { method: 'symbolic', result: 'undecided', tool: 'SymPy' },
    ]
    for (const [i, f] of good.entries()) expect((await found(`g${i}`, f)).statusCode, JSON.stringify(f)).toBe(200)
    expect((await runsOf(id)).runs.map((r: { finding: unknown }) => r.finding)).toEqual(good)
    const bad: [unknown, string][] = [
      [{ method: 'numeric', result: 'none-found', range: 'x in [0,1]', tool: 'NumPy' }, 'coverage'],
      [{ method: 'numeric', result: 'none-found', coverage: 'whole', tool: 'Arb' }, 'range'],
      [{ method: 'numeric', result: 'counterexample', tool: 'NumPy' }, 'at'],
      [{ method: 'symbolic', result: 'holds', tool: 'SymPy' }, 'assumes'],
      [{ method: 'symbolic', result: 'differs', tool: 'SymPy' }, 'undecided'],
      [{ method: 'symbolic', result: 'none-found', coverage: 'sample', range: 'x', tool: 'SymPy' }, 'result'],
      [{ method: 'numeric', result: 'holds', assumes: [], tool: 'NumPy' }, 'result'],
      [{ method: 'symbolic', result: 'undecided' }, 'tool'],
    ]
    for (const [i, [f, says]] of bad.entries()) { const r = await found(`b${i}`, f); expect(r.statusCode, JSON.stringify(f)).toBe(400); expect(r.body).toContain(says) }
    expect((await found('formal', good[2], 'formal')).statusCode).toBe(400)
    // 같은 requestId에 결과만 다르면 다른 내용이다
    expect((await found('g0', { ...good[0], coverage: 'whole' })).statusCode).toBe(409)
    const line = { ...lines(id)[0]!, id: 'R6', requestId: 'later', finding: { method: 'quantum', result: 'maybe' } }
    fs.appendFileSync(runsFile(id), `${JSON.stringify(line)}\n`)
    const read = await runsOf(id)
    expect(read).toMatchObject({ skipped: 0 })
    expect(read.runs[5].id).toBe('R6')
    expect(read.runs[5].finding).toBeUndefined()
  })

  it('out이 작업물 id면 지금 판 번호와 sha를 적는다', async () => {
    const id = await task()
    fs.mkdirSync(path.join(repo, 'data-space'), { recursive: true })
    fs.writeFileSync(path.join(repo, 'data-space/table.csv'), 'a,b\n1,2\n')
    const made = await app.inject({ method: 'POST', url: `${R}/outputs`, headers: AGENT, payload: { path: 'data-space/table.csv' } })
    expect(made.statusCode).toBe(200)
    const output = made.json().output
    expect((await run({ taskId: id, requestId: 'o', out: [output.id] })).statusCode).toBe(200)
    const out = (lines(id)[0]!.out as Record<string, unknown>[])[0]!
    expect(out).toMatchObject({ output: output.id, version: output.versions.at(-1).n })
    expect(out.bytes).toBe(8)
  })

  it('작업 파일만 지워져도 같은 이름의 새 작업은 남은 실행 기록 · 넘친 결과의 이름을 다시 쓰지 않는다', async () => {
    const id = await task('Reused')
    await run({ taskId: id, requestId: 'a', result: 'x'.repeat(1001) })
    fs.rmSync(path.join(dir(), `${id}.md`))
    const kept = fs.readFileSync(runsFile(id), 'utf8')
    const again = await task('Reused')
    expect(again).toBe(`${id}-2`)
    // 첫 실행 기록이 작업을 만드는 길도 같다
    const made = (await run({ requestId: 'b', chat: 'c-new', title: 'Reused' })).json()
    expect(made).toEqual({ taskId: `${id}-3`, runId: 'R1' })
    expect((await runsOf(again)).runs).toEqual([])
    expect(fs.readFileSync(runsFile(id), 'utf8')).toBe(kept)
    // 실행 기록까지 지워지고 넘친 결과만 남아도 그 폴더를 섞어 쓰지 않는다
    fs.rmSync(runsFile(id))
    expect(await task('Reused')).toBe(`${id}-4`)
  })

  it('작업 스캐너는 runs.jsonl을 작업으로 읽지 않는다', async () => {
    const id = await task()
    await run({ taskId: id, requestId: 'a' })
    const scan = (await app.inject({ method: 'GET', url: `${R}/tasks` })).json()
    expect(scan.tasks.map((t: { id: string }) => t.id)).toEqual([id])
    expect(scan.diagnostics ?? []).toEqual([])
  })

  it('같은 requestId 같은 내용은 앞의 id를 돌려주고 줄을 더하지 않는다. 내용이 다르면 거절한다', async () => {
    const id = await task()
    const a = await run({ taskId: id, requestId: 'same' })
    const again = await run({ taskId: id, requestId: 'same' })
    expect(again.json()).toEqual({ taskId: id, runId: a.json().runId, existing: true })
    expect(lines(id)).toHaveLength(1)
    const other = await run({ taskId: id, requestId: 'same', result: 'eta = 0.99' })
    expect(other.statusCode).toBe(409)
    expect(lines(id)).toHaveLength(1)
    expect((await run({ taskId: id })).statusCode).toBe(400)
  })

  it('덧붙이기만 한다: 앞 줄의 바이트는 바뀌지 않고, 정정은 supersedes로 잇는다', async () => {
    const id = await task()
    await run({ taskId: id, requestId: 'a' })
    const first = fs.readFileSync(runsFile(id), 'utf8')
    expect((await run({ taskId: id, requestId: 'b', result: 'eta = 0.21 (고침)', supersedes: 'R1' })).statusCode).toBe(200)
    expect(fs.readFileSync(runsFile(id), 'utf8').startsWith(first)).toBe(true)
    expect(lines(id)[1]).toMatchObject({ id: 'R2', supersedes: 'R1' })
    expect((await run({ taskId: id, requestId: 'c', supersedes: 'R9' })).statusCode).toBe(400)
    expect(lines(id)).toHaveLength(2)
  })

  it('ext는 주소@40자 커밋만 받는다 (브랜치 · 태그 · 짧은 해시 거절)', async () => {
    const id = await task()
    const sha = 'a'.repeat(40)
    expect((await run({ taskId: id, requestId: 'ok', ext: [`https://example.com/lab/code.git@${sha}`] })).statusCode).toBe(200)
    for (const ext of ['https://example.com/lab/code.git@main', 'https://example.com/lab/code.git@v1.2.0', `https://example.com/lab/code.git@${sha.slice(0, 7)}`, 'https://example.com/lab/code.git']) {
      expect((await run({ taskId: id, requestId: ext, ext: [ext] })).statusCode, ext).toBe(400)
    }
    expect(lines(id)).toHaveLength(1)
  })

  it('1,000자를 넘는 결과와 16KiB를 넘는 Lean 출력은 data-space/에 두고 경로 · sha · 크기만 적는다', async () => {
    const id = await task()
    const long = 'x'.repeat(1001); const lean = `#print axioms t\n${'a'.repeat(16 * 1024)}`
    expect((await run({ taskId: id, requestId: 'edge', result: 'y'.repeat(1000), lean: 'b'.repeat(16 * 1024) })).statusCode).toBe(200)
    expect((await run({ taskId: id, requestId: 'big', result: long, lean })).statusCode).toBe(200)
    const [edge, big] = lines(id)
    expect(edge).toMatchObject({ result: 'y'.repeat(1000), lean: 'b'.repeat(16 * 1024) })
    expect(edge!.resultFile).toBeUndefined()
    expect(big!.result).toBeUndefined(); expect(big!.lean).toBeUndefined()
    const rf = big!.resultFile as { path: string; sha: string; bytes: number }; const lf = big!.leanFile as { path: string; sha: string; bytes: number }
    expect(rf).toMatchObject({ path: `${RUN_OVERFLOW_DIR}/${id}/R2-result.txt`, bytes: 1001 })
    expect(fs.readFileSync(path.join(repo, rf.path), 'utf8')).toBe(long)
    expect(fs.readFileSync(path.join(repo, lf.path), 'utf8')).toBe(lean)
    expect(lf.bytes).toBe(Buffer.byteLength(lean))
    expect(rf.sha).toMatch(/^[0-9a-f]{64}$/)
  })

  it('checks는 taskId가 필요하고, 같은 프로젝트의 있는 실행만 가리킨다. 검산 대화의 새 작업을 만들지 않는다', async () => {
    const id = await task()
    await run({ taskId: id, requestId: 'orig', chat: 'c-1' })
    const checks = { taskId: id, runId: 'R1', result: 'match', criterion: 'rtol 0.01', diff: 0.002 }
    const none = await run({ chat: 'c-check', title: 'Check', requestId: 'k1', checks })
    expect(none.statusCode).toBe(400)
    expect(fs.readdirSync(dir()).filter((f) => f.endsWith('.md'))).toHaveLength(1)
    expect((await run({ taskId: id, chat: 'c-check', requestId: 'k2', checks })).json()).toEqual({ taskId: id, runId: 'R2' })
    expect(lines(id)[1]).toMatchObject({ chat: 'c-check', checks })
    expect((await run({ taskId: id, requestId: 'k3', checks: { ...checks, runId: 'R7' } })).statusCode).toBe(400)
    expect((await run({ taskId: id, requestId: 'k4', checks: { ...checks, taskId: '2026-12-18-other' } })).statusCode).toBe(404)
    expect((await run({ taskId: id, requestId: 'k5', checks: { ...checks, result: 'ok' } })).statusCode).toBe(400)
    expect(lines(id)).toHaveLength(2)
  })

  it('checks.result: match · mismatch는 criterion이 없으면 거절하고, 기준 없이 다시 돌린 검산은 no-criterion으로 받되 diff가 없으면 거절한다', async () => {
    const id = await task()
    await run({ taskId: id, requestId: 'a' })
    const base = { taskId: id, runId: 'R1' }
    for (const checks of [{ ...base, result: 'match' }, { ...base, result: 'mismatch', diff: 0.3 }, { ...base, result: 'match', criterion: '  ' }, { ...base, result: 'no-criterion' }, { ...base, result: 'no-criterion', criterion: 'rtol 0.01' }, { ...base, result: 'no-criterion', diff: ' ' }]) {
      const r = await run({ taskId: id, requestId: `bad-${JSON.stringify(checks)}`, checks })
      expect(r.statusCode, JSON.stringify(checks)).toBe(400)
    }
    expect((await run({ taskId: id, requestId: 'x', checks: { ...base, result: 'match' } })).json().error).toContain('criterion')
    expect(lines(id)).toHaveLength(1)
    const ok = [{ ...base, result: 'match', criterion: 'rtol 0.01', diff: 0.002 }, { ...base, result: 'mismatch', criterion: 'rtol 0.01' }, { ...base, result: 'no-criterion', diff: '0.23 → 0.26' }, { ...base, result: 'no-criterion', diff: 0 }, { ...base, result: 'unable' }]
    for (const [i, checks] of ok.entries()) expect((await run({ taskId: id, requestId: `ok-${i}`, checks })).statusCode, JSON.stringify(checks)).toBe(200)
    expect(lines(id).slice(1).map((l) => l.checks)).toEqual(ok)
    expect((await runsOf(id)).runs).toHaveLength(6)
  })

  it('kind는 calc · formal · build만 받고, 비우면 줄에 적지 않고 calc로 읽는다. 종류가 다르면 같은 requestId의 다른 내용이다', async () => {
    const id = await task()
    expect((await run({ taskId: id, requestId: 'a' })).statusCode).toBe(200)
    expect((await run({ taskId: id, requestId: 'b', kind: 'formal', cmd: 'lake build', lean: '#print axioms' })).statusCode).toBe(200)
    expect((await run({ taskId: id, requestId: 'c', kind: 'build', cmd: 'make' })).statusCode).toBe(200)
    expect((await run({ taskId: id, requestId: 'd', kind: 'calc' })).statusCode).toBe(200)
    for (const kind of ['review', 'run', 'proof', '']) expect((await run({ taskId: id, requestId: `bad-${kind}`, kind })).statusCode, kind).toBe(400)
    expect(lines(id).map((l) => l.kind)).toEqual([undefined, 'formal', 'build', 'calc'])
    expect((await runsOf(id)).runs.map((r: { kind: string }) => r.kind)).toEqual(['calc', 'formal', 'build', 'calc'])
    // 비운 것과 calc는 같은 내용이다(다시 보내면 앞의 id). 다른 종류는 다른 내용이라 거절한다
    expect((await run({ taskId: id, requestId: 'a', kind: 'calc' })).json()).toEqual({ taskId: id, runId: 'R1', existing: true })
    expect((await run({ taskId: id, requestId: 'a', kind: 'build' })).statusCode).toBe(409)
  })

  it('model은 에이전트에게서 받지 않는다. 앱이 그 대화의 모델을 모르면 비운다', async () => {
    const id = await task()
    expect((await run({ taskId: id, requestId: 'a', model: 'some-model' })).statusCode).toBe(400)
    expect(fs.existsSync(runsFile(id))).toBe(false)
    // 앱 밖 에이전트(대화 없음)와 앱이 모르는 대화
    expect((await run({ taskId: id, requestId: 'b' })).statusCode).toBe(200)
    expect((await run({ taskId: id, requestId: 'c', chat: 'no-such-chat' })).statusCode).toBe(200)
    expect(lines(id).map((l) => 'model' in l)).toEqual([false, false])
    expect((await runsOf(id)).runs.map((r: { model?: string }) => r.model)).toEqual([undefined, undefined])
  })

  it('앱 안 대화의 실행에는 앱이 그 대화에 정해 둔 모델을 적는다 (원래 실행 · 검산 모두)', async () => {
    const top = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-run-model-'))
    const dir2 = path.join(top, 'repo')
    fs.mkdirSync(path.join(dir2, 'workbench'), { recursive: true }); fs.mkdirSync(path.join(dir2, '.git'))
    fs.writeFileSync(path.join(dir2, 'workbench/research.yaml'), 'title: Sample\ntask-format: 2\n')
    const quiet: AgentRunner = async function* () { yield { type: 'result', ok: true, cost: 0 } }
    const own = buildApp({ configDir: path.join(top, 'config'), agentRunner: quiet })
    try {
      const rid = (await own.inject({ method: 'POST', url: '/api/researches', payload: { path: dir2 } })).json().id as string
      const chatOf = async (model?: string) => {
        const made = await own.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid, text: 'x' } })
        expect(made.statusCode, made.body).toBe(200)
        const chat = made.json().chat.id as string
        if (model) expect((await own.inject({ method: 'POST', url: `/api/agent-chats/${chat}/settings`, payload: { model } })).statusCode).toBe(200)
        return { chat, model: (await own.inject({ method: 'GET', url: `/api/agent-chats/${chat}` })).json().chat.model as string | undefined }
      }
      const send = (payload: Record<string, unknown>) => own.inject({ method: 'POST', url: `/api/researches/${rid}/task-runs`, headers: AGENT, payload: { cmd: 'python run.py', result: 'eta = 0.23', ...payload } })
      const a = await chatOf('sonnet'); const b = await chatOf('haiku')
      expect(a.model).toBeTruthy(); expect(b.model).toBeTruthy(); expect(a.model).not.toBe(b.model)
      const first = await send({ chat: a.chat, title: 'Model task', requestId: 'r1' })
      expect(first.statusCode, first.body).toBe(200)
      const taskId = first.json().taskId as string
      // 검산: 다른 대화가 taskId를 넘겨 같은 작업에 적는다
      expect((await send({ chat: b.chat, taskId, requestId: 'r2', checks: { taskId, runId: 'R1', result: 'no-criterion', diff: '0.23 → 0.23' } })).statusCode).toBe(200)
      const read = (await own.inject({ method: 'GET', url: `/api/researches/${rid}/tasks/${taskId}/runs` })).json()
      expect(read.runs.map((r: { model?: string; chat?: string }) => [r.chat, r.model])).toEqual([[a.chat, a.model], [b.chat, b.model]])
    } finally { await own.close(); fs.rmSync(top, { recursive: true, force: true }) }
  })

  it('taskId가 있으면 그 작업에 덧붙이고 작업을 만들지 않는다 (담당 대화가 아니어도 받는다). 없는 작업은 거절한다', async () => {
    const id = (await post('/task-reports', { chat: 'c-owner', title: 'Owner', summary: 's' })).json().taskId
    expect((await run({ taskId: id, chat: 'c-other', requestId: 'x' })).json().taskId).toBe(id)
    expect((await run({ taskId: '2026-12-18-no-such', requestId: 'y' })).statusCode).toBe(404)
    expect(fs.readdirSync(dir()).filter((f) => f.endsWith('.md'))).toHaveLength(1)
  })

  it('taskId가 없으면 지금 대화의 작업에 적고, 작업이 없으면 그때 만든다', async () => {
    const made = await run({ chat: 'c-new', title: 'From a run', requestId: 'r1' })
    expect(made.statusCode).toBe(200)
    const id = made.json().taskId
    const t = (await app.inject({ method: 'GET', url: `${R}/tasks/${id}` })).json().task
    expect(t).toMatchObject({ format: 2, title: 'From a run', v2: { chat: 'c-new', planBy: 'none', status: { top: 'agent', note: 'first-report' } } })
    expect(/^result-at:/m.test(fs.readFileSync(path.join(dir(), `${id}.md`), 'utf8'))).toBe(false)
    expect((await run({ chat: 'c-new', requestId: 'r2' })).json()).toEqual({ taskId: id, runId: 'R2' })
    expect((await run({ requestId: 'r3' })).statusCode).toBe(400)
    expect((await run({ chat: 'c-untitled', requestId: 'r4' })).statusCode).toBe(400)
    expect(fs.readdirSync(dir())).toHaveLength(2)
  })

  it('닫은 작업에도 덧붙인다', async () => {
    const id = await task()
    const file = path.join(dir(), `${id}.md`)
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('plan-by:', 'closed: { kind: done, at: 2026-12-18 14:00 }\nplan-by:'))
    expect((await run({ taskId: id, requestId: 'late' })).json()).toEqual({ taskId: id, runId: 'R1' })
  })

  it('옛 형식 작업 · 읽기 전용 작업에는 적지 않는다. 저장소 밖 경로는 거절한다', async () => {
    fs.writeFileSync(path.join(dir(), '2026-12-18-old.md'), '---\ntitle: 옛 작업\nstate: working\ntask: 한다\ncreated: 2026-12-18 09:00\n---\n\n본문\n')
    fs.writeFileSync(path.join(dir(), '2026-12-18-broken.md'), '---\nformat: 3\ntitle: 모르는 형식\n---\n')
    expect((await run({ taskId: '2026-12-18-old', requestId: 'a' })).statusCode).toBe(409)
    expect((await run({ taskId: '2026-12-18-broken', requestId: 'a' })).statusCode).toBe(422)
    const id = await task()
    expect((await run({ taskId: id, requestId: 'o', out: ['../outside.csv'] })).statusCode).toBe(400)
    expect((await run({ taskId: id, requestId: 'o2', out: ['/etc/hosts'] })).statusCode).toBe(400)
    expect(fs.existsSync(runsFile(id))).toBe(false)
  })

  it('실행 기록 파일이나 넘친 결과의 폴더가 저장소 밖을 가리키는 링크면 읽지도 쓰지도 않는다', async () => {
    const id = await task()
    const outside = path.join(tmp, 'outside.txt')
    fs.writeFileSync(outside, 'mine\n')
    fs.symlinkSync(outside, runsFile(id))
    expect((await run({ taskId: id, requestId: 'a' })).statusCode).toBe(409)
    expect((await app.inject({ method: 'GET', url: `${R}/tasks/${id}/runs` })).statusCode).toBe(409)
    expect(fs.readFileSync(outside, 'utf8')).toBe('mine\n')
    fs.rmSync(runsFile(id))
    // 넘친 결과: data-space/task-runs가 저장소 밖 폴더로 가는 링크
    const away = path.join(tmp, 'away'); fs.mkdirSync(away, { recursive: true })
    fs.mkdirSync(path.join(repo, 'data-space'), { recursive: true })
    fs.rmSync(path.join(repo, RUN_OVERFLOW_DIR), { recursive: true, force: true })
    fs.symlinkSync(away, path.join(repo, RUN_OVERFLOW_DIR))
    try {
      expect((await run({ taskId: id, requestId: 'big', result: 'x'.repeat(1001) })).statusCode).toBe(409)
      expect(fs.readdirSync(away)).toEqual([])
      expect(fs.existsSync(runsFile(id))).toBe(false)
    } finally { fs.rmSync(path.join(repo, RUN_OVERFLOW_DIR)) }
  })

  it('읽을 때: 모르는 판의 줄 · 깨진 줄은 건너뛰고 수만 센다. 다른 종류의 줄(검토)은 실행이 아니다. 두 기기가 같은 id를 만들면 알린다. 새 id는 모든 줄 뒤로 매긴다', async () => {
    const id = await task()
    await run({ taskId: id, requestId: 'a' })
    const [r1] = lines(id)
    fs.appendFileSync(runsFile(id), [JSON.stringify({ ...r1, requestId: 'other-mac' }), JSON.stringify({ format: 2, id: 'R5', cmd: 'new' }), '{ not json', JSON.stringify({ format: 1, kind: 'review', id: 'R6', at: 'x', agent: 'codex', requestId: 'v', claim: 'C-01', seen: { statement: 'a'.repeat(64), condition: 'a'.repeat(64), proof: 'a'.repeat(64) }, result: 'no-objection', note: 'x' }), JSON.stringify({ ...r1, kind: 'later-kind', id: 'R6', requestId: 'later' })].join('\n') + '\n')
    const read = await runsOf(id)
    expect(read.runs.map((r: { id: string }) => r.id)).toEqual(['R1', 'R1'])
    expect(read.duplicates).toEqual(['R1'])
    expect(read.skipped).toBe(2)
    expect((await run({ taskId: id, requestId: 'next' })).json().runId).toBe('R7')
  })
})

describe('C7 · C12 · git 저장소에서', () => {
  const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  const until = async (ok: () => boolean) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 100)) }

  it('커밋과 dirty를 적고, 에이전트가 보고 · 실행 기록으로 만든 새 파일을 에이전트 이름으로 커밋해 올린다', async () => {
    const top = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-runs-'))
    const remote = path.join(top, 'r.git'); const mac = path.join(top, 'mac')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    execFileSync('git', ['clone', '-q', remote, mac], { stdio: 'ignore' })
    g(mac, 'config', 'user.name', 'Researcher'); g(mac, 'config', 'user.email', 'me@example.com')
    fs.mkdirSync(path.join(mac, 'workbench'), { recursive: true })
    fs.writeFileSync(path.join(mac, 'workbench/research.yaml'), 'title: Sample\ntask-format: 2\n')
    fs.writeFileSync(path.join(mac, 'run.py'), 'print(1)\n'); fs.writeFileSync(path.join(mac, 'uv.lock'), 'lock\n')
    g(mac, 'add', '.'); g(mac, 'commit', '-qm', 'init'); g(mac, 'push', '-q', '-u', 'origin', 'main')
    const own = buildApp({ configDir: path.join(tmp, 'runs-config') })
    try {
      const rid = (await own.inject({ method: 'POST', url: '/api/researches', payload: { path: mac } })).json().id
      const head = g(mac, 'rev-parse', 'HEAD')
      const made = await own.inject({ method: 'POST', url: `/api/researches/${rid}/task-reports`, headers: AGENT, payload: { title: 'Committed task', summary: '결론' } })
      expect(made.statusCode).toBe(200)
      const id = made.json().taskId
      await until(() => g(remote, 'rev-parse', 'main') !== head)
      expect(g(remote, 'log', '-1', '--format=%an|%s', 'main')).toMatch(new RegExp(`^Claude\\|Claude: report task workbench/tasks/${id}\\.md`))

      const second = g(remote, 'rev-parse', 'main')
      const clean = await own.inject({ method: 'POST', url: `/api/researches/${rid}/task-runs`, headers: AGENT, payload: { taskId: id, requestId: 'a', cmd: 'python run.py', result: '1' } })
      expect(clean.statusCode).toBe(200)
      await until(() => g(remote, 'rev-parse', 'main') !== second)
      expect(g(remote, 'log', '-1', '--format=%s', 'main')).toMatch(new RegExp(`^Claude: record run workbench/tasks/${id}\\.runs\\.jsonl`))
      await until(() => g(mac, 'status', '--porcelain') === '')

      fs.writeFileSync(path.join(mac, 'run.py'), 'print(2)\n')
      expect((await own.inject({ method: 'POST', url: `/api/researches/${rid}/task-runs`, headers: AGENT, payload: { taskId: id, requestId: 'b', cmd: 'python run.py', result: '2' } })).statusCode).toBe(200)
      const recs = fs.readFileSync(path.join(mac, 'workbench/tasks', `${id}.runs.jsonl`), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { commit: string; dirty: boolean; env: { locks: string[] } })
      expect(recs[0]!.commit).toMatch(/^[0-9a-f]{40}$/)
      expect(recs.map((r) => r.dirty)).toEqual([false, true])
      expect(recs[0]!.env.locks).toHaveLength(1)
      expect(recs[0]!.env.locks[0]).toMatch(/^uv\.lock#[0-9a-f]{64}$/)
      // 받아 둔 하위 저장소가 있으면 그 안의 고침을 보지 않으므로 깨끗하다고 적지 않는다
      g(mac, 'checkout', '-q', '--', 'run.py'); await until(() => g(mac, 'status', '--porcelain') === ''); g(mac, 'init', '-q', 'in'); g(path.join(mac, 'in'), '-c', 'user.name=a', '-c', 'user.email=a@example.org', 'commit', '-q', '--allow-empty', '-m', 'in'); g(mac, 'add', 'in'); g(mac, 'commit', '-q', '-m', 'in')
      expect((await own.inject({ method: 'POST', url: `/api/researches/${rid}/task-runs`, headers: AGENT, payload: { taskId: id, requestId: 'c', cmd: 'python run.py', result: '3' } })).statusCode).toBe(200)
      expect(JSON.parse(fs.readFileSync(path.join(mac, 'workbench/tasks', `${id}.runs.jsonl`), 'utf8').trim().split('\n').at(-1)!)).not.toHaveProperty('dirty')
      fs.writeFileSync(path.join(mac, 'run.py'), 'print(1000)\n') // 길이를 바꾼다: 같은 초에 같은 길이로 고치면 git이 그대로로 본다
      // 사람이 고치던 파일은 에이전트 커밋에 섞이지 않는다
      await new Promise((r) => setTimeout(r, 1500))
      expect(g(mac, 'status', '--porcelain')).toContain('run.py')
    } finally { await own.close(); fs.rmSync(top, { recursive: true, force: true }) }
  }, 60_000)
})
