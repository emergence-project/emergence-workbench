// 뜻 점검 (명세 123 차례 4): 검증하지 않은 새 대화가 블록의 글과 검증한 것을 견주고, 앱은 그 대화의 보고만 받는다. 에이전트는 가짜 실행기다
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { VerificationBlock } from '@rw/core/contract/verification'
import type { AgentRunner } from '../../agentChats.js'
import { buildApp } from '../../app.js'
import { invalidateProjects } from '../../projectReadCache.js'
import { makeRepo, tmp, useSampleApp } from '../../testkit.js'
import { meaningStale } from './meaning.js'

useSampleApp()

const NOTE = 'workbench/notes/facts/note.md', TASK = 'workbench/tasks/2026-12-20-ssa.md', RUNS = 'workbench/tasks/2026-12-20-ssa.runs.jsonl'
const START = { agent: 'claude-code', model: 'sonnet', effort: 'low' }
const prompts: string[] = []
const runner: AgentRunner = async function* (input) {
  prompts.push(input.prompt)
  yield { type: 'text' as const, text: 'ok' }
  yield { type: 'result' as const, ok: true }
}
let a: ReturnType<typeof buildApp>, R = '', proj = ''
const put = (rel: string, text: string) => { const f = path.join(proj, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); if (a) invalidateProjects(a.registry) }
const note = (ssa: string) => put(NOTE, `# Facts\n\n> [!definition] State\n> A state is a density matrix.\n<!-- rw-claim: dd444 -->\n\n> [!theorem] SSA\n> ${ssa}\n> Uses: [[#^dd444]]\n<!-- rw-claim: aa111 -->\n\n> [!lemma] Bare\n> Nothing yet.\n<!-- rw-claim: bb222 -->\n`)
const task = (more = '') => put(TASK, `---\nformat: 2\ntitle: SSA\nagent: claude-code\ncreated: 2026-12-20\nplan-by: user\nresult-at: "2026-12-21 10:00"\nclaims:\n  - id: C-01\n    statement: SECRET-CLAIM\n    block: aa111\n    condition: SECRET-CONDITION\n    evidence: [{ kind: run, ref: R1, note: SECRET-NOTE }]\n${more}---\n\n## 1. 요청과 계획\n\n## 2. 요약\n\n## 3. 과정\n\n## 4. 문제\n\n## 5. 의견\n`)
const list = async () => (await a.inject({ method: 'GET', url: `${R}/verification` })).json().blocks as VerificationBlock[]
const ssa = async () => (await list()).find((b) => b.label === 'aa111')!
const start = (label: string, headers: Record<string, string> = {}) => a.inject({ method: 'POST', url: `${R}/verification/meaning/start`, headers, payload: { label, start: START } })
const report = (chat: string, more: Record<string, unknown> = {}) => a.inject({ method: 'POST', url: `${R}/verification/meaning`, headers: { 'x-rw-agent': 'claude-code' }, payload: { chat, label: 'aa111', result: 'same', statement: '$S(AB)\\ge S(B)$ on 100 random states', ...more } })

beforeAll(async () => {
  proj = makeRepo('meaning')
  note('$S(AB) \\ge S(B)$')
  put('workbench/research.yaml', 'title: Meaning\ntask-format: 2\n')
  put('code/ssa.py', 'print(1)\n')
  put(RUNS, `${JSON.stringify({ format: 1, id: 'R1', at: '2026-12-21 09:00', agent: 'claude-code', requestId: 'r1', cmd: 'python code/ssa.py', result: 'SECRET-RESULT', in: ['code/ssa.py'], env: { host: 'mac', locks: [] } })}\n`)
  task()
  a = buildApp({ configDir: path.join(tmp, 'config-meaning'), agentRunner: runner, agentCommits: false })
  R = `/api/researches/${(await a.inject({ method: 'POST', url: '/api/researches', payload: { path: proj } })).json().id}`
  await a.inject({ method: 'PUT', url: '/api/plugins/verification', headers: { 'x-rw-screen': '1' }, payload: { installed: true } })
})
afterAll(() => a.close())

describe('뜻 점검', () => {
  let chat = ''
  const row = async () => (await a.inject({ method: 'GET', url: `/api/agent-chats/${chat}` })).json().chat
  it('견줄 것이 없는 블록과 에이전트의 요청은 거절한다', async () => {
    expect((await list()).map((b) => [b.label, b.checkable])).toEqual([['dd444', undefined], ['aa111', true], ['bb222', undefined]])
    expect((await start('bb222')).statusCode).toBe(409)
    expect((await start('aa111', { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    expect(prompts).toHaveLength(0)
  })

  it('새 대화는 블록의 글 · 정의 · 계산만 받고, 검증한 대화의 말은 받지 않는다', async () => {
    const r = await start('aa111')
    expect(r.statusCode, r.body).toBe(200)
    chat = r.json().chat
    await vi.waitFor(() => expect(prompts).toHaveLength(1))
    expect(await row()).toMatchObject({ asked: { kind: 'meaning', label: 'aa111' }, archived: false })
    for (const has of ['$S(AB) \\ge S(B)$', 'A state is a density matrix.', 'python code/ssa.py', 'code/ssa.py', 'aa111']) expect(prompts[0]).toContain(has)
    expect(prompts[0]).not.toContain('SECRET')
    expect(prompts[0]).not.toContain('2026-12-20-ssa')
  })

  it('다른 대화의 보고와 앞뒤가 맞지 않는 보고는 받지 않는다', async () => {
    const other = (await a.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: R.split('/').pop(), text: 'hello', ...START } })).json()
    expect((await report(other.chat?.id ?? other.id)).statusCode).toBe(403)
    expect((await report('nobody')).statusCode).toBeGreaterThanOrEqual(400)
    expect((await report(chat, { label: 'dd444' })).statusCode).toBe(403)
    expect((await report(chat, { result: 'different' })).statusCode).toBe(400)
    expect((await report(chat, { differences: ['Is it strict?'] })).statusCode).toBe(400)
    expect((await ssa()).meaning).toBeUndefined()
  })

  it('보고를 저장소에 적고, 글이나 코드가 바뀌면 다시 확인으로 보인다', async () => {
    await vi.waitFor(async () => expect((await row()).state).toBe('idle'))
    expect((await report(chat)).statusCode).toBe(200)
    // 보고를 마친 대화는 독립 검산과 같이 저절로 보관한다 (명세 110)
    expect(await row()).toMatchObject({ asked: { kind: 'meaning', label: 'aa111', reported: 'done' }, archived: true })
    expect((await ssa()).meaning).toMatchObject({ result: 'same', agent: 'claude-code', differences: [], statement: '$S(AB)\\ge S(B)$ on 100 random states' })
    expect((await ssa()).meaning?.stale).toBeUndefined()
    expect(JSON.parse(fs.readFileSync(path.join(proj, 'workbench/verification/meaning/aa111.json'), 'utf8'))).toMatchObject({ format: 1, result: 'same' })
    note('$S(AB) > S(B)$')
    expect((await ssa()).meaning?.stale).toEqual(['block'])
    note('$S(AB) \\ge S(B)$')
    put('code/ssa.py', 'print(2)\n')
    expect((await ssa()).meaning?.stale).toEqual(['runs'])
    put('code/ssa.py', 'print(1)\n')
    expect((await ssa()).meaning?.stale).toBeUndefined()
  })

  it('승인한 뒤에 다르다는 보고가 오면 다시 확인으로 돌아간다', async () => {
    task('    verdict: approve\n    judged-at: "2026-12-21 11:00"\n')
    expect((await ssa()).state).toBe('approved')
    expect((await report(chat, { result: 'different', differences: ['Is the inequality strict?'] })).statusCode).toBe(200)
    expect(await ssa()).toMatchObject({ state: 'recheck', meaning: { result: 'different', differences: ['Is the inequality strict?'] } })
    task('    verdict: approve\n    judged-at: "2099-01-01 00:00"\n')
    expect((await ssa()).state).toBe('approved')
  })

  it('실행 기록과 작업 보고는 그 대화에서 받지 않는다', async () => {
    const id = (await start('aa111')).json().chat, headers = { 'x-rw-agent': 'claude-code' }
    const run = { chat: id, taskId: '2026-12-20-ssa', requestId: 'x', cmd: 'true', result: '1' }, said = { chat: id, title: 'Another', slug: 'another', summary: 'x' }
    for (const [url, payload] of [['task-runs', run], ['task-reports', said]] as const) expect((await a.inject({ method: 'POST', url: `${R}/${url}`, headers, payload })).statusCode, url).toBe(403)
  })
})

it('다른 컴퓨터라 Lean 결과가 없으면 문장이 바뀌었다고 하지 않는다', () => {
  expect(meaningStale({ block: 'a', lean: 'x' }, { block: 'a' })).toEqual([])
  expect(meaningStale({ block: 'a', lean: 'x' }, { block: 'a', lean: 'y' })).toEqual(['lean'])
  expect(meaningStale({ block: 'a' }, { block: 'a', lean: 'y', runs: 'r' })).toEqual(['lean', 'runs'])
})
