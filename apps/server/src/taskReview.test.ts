// 명세 180 PR 3 (C3 · C6): 유형, 물음의 답, 점검한 때, 기각과 폐기 이유, 근거의 오류로 폐기했을 때의 「재검토」.
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import YAML from 'yaml'
import type { Task, TaskMarks } from '@rw/core/contract/tasks'
import { suspectsOf } from './taskSuspects.js'
import { app, R, repo, useSampleApp } from './testkit.js'

useSampleApp()

const AGENT = { 'x-rw-agent': 'claude-code' }
const send = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object, agent = false) => app.inject({ method, url: `${R}${url}`, headers: agent ? AGENT : {}, ...(payload ? { payload } : {}) })
const report = async (payload: object) => send('POST', '/task-reports', payload, true)
const file = (id: string) => path.join(repo, 'workbench/tasks', `${id}.md`)
const text = (id: string) => fs.readFileSync(file(id), 'utf8')
const front = (id: string) => YAML.parse(text(id).split('---\n')[1]!) as Record<string, unknown> & { claims: Record<string, unknown>[] }
const read = async (id: string) => (await send('GET', `/tasks/${id}`)).json().task as Task
const marks = async (id: string) => (await send('GET', `/tasks/${id}/marks`)).json() as TaskMarks
/** 계획 확인처럼 이 시험과 상관없는 까닭은 뺀다 */
const rechecks = (m: TaskMarks) => m.status.reasons.filter((r) => r.kind === 'recheck')
const mark = async (id: string, cid: string) => (await marks(id)).claims.find((c) => c.id === cid)!
const judge = async (id: string, cid: string, verdict: string, more: object = {}, agent = false) => send('POST', `/tasks/${id}/claims/${cid}/verdict`, { verdict, seen: (await mark(id, cid)).seen, ...more }, agent)
const good = async (p: ReturnType<typeof send>) => { const r = await p; expect(r.statusCode, r.body).toBe(200); return r.json() }
const run = (id: string, n: number) => good(send('POST', '/task-runs', { taskId: id, requestId: `r${n}`, cmd: `run ${n}`, result: String(n) }, true))
let n = 0
const make = async (claims: object[] = [], more: object = {}) => (await good(report({ title: `Review ${++n}`, summary: '결론', ...(claims.length ? { claims: { add: claims } } : {}), ...more }))).taskId as string
const by = (...runs: string[]) => ({ statement: `문장 ${runs.join()}`, evidence: runs.map((ref) => ({ kind: 'run', ref })) })

beforeEach(() => {
  fs.rmSync(path.join(repo, 'workbench/tasks'), { recursive: true, force: true })
  const yaml = path.join(repo, 'workbench/research.yaml'), was = fs.readFileSync(yaml, 'utf8')
  if (!was.includes('task-format: 2')) fs.writeFileSync(yaml, `${was.trimEnd()}\ntask-format: 2\n`)
})

describe('유형', () => {
  it('에이전트가 제안하고 사용자가 정한다. 정한 뒤에는 보고가 바꾸지 못하고 파일이 그대로다', async () => {
    const id = await make([], { types: ['verify'] })
    expect((await read(id)).v2).toMatchObject({ types: ['verify'] })
    await good(report({ taskId: id, types: ['explore', 'verify'] }))
    expect((await send('PUT', `/tasks/${id}/types`, { types: ['improve'], was: ['verify'] })).statusCode).toBe(409)
    expect((await send('PUT', `/tasks/${id}/types`, { types: ['improve'], was: ['explore', 'verify'] }, true)).statusCode).toBe(403)
    await good(send('PUT', `/tasks/${id}/types`, { types: ['improve'], was: ['explore', 'verify'] }))
    expect((await read(id)).v2).toMatchObject({ types: ['improve'], typesBy: 'user' })
    const was = text(id)
    expect((await report({ taskId: id, types: ['explain'] })).statusCode).toBe(409)
    expect(text(id)).toBe(was)
    expect((await report({ taskId: id, types: ['improve', 'improve'] })).statusCode).toBe(400)
  })
})

describe('물음', () => {
  const ask = async () => { const r = await good(report({ title: `Ask ${++n}`, questions: { add: [{ text: '넓힐까요?', options: ['넓힘', '그대로'] }, { text: '기준은?' }] } })); expect(r.questionIds).toEqual(['Q1', 'Q2']); return r.taskId as string }
  const answer = (id: string, q: string, body: object, agent = false) => send('PUT', `/tasks/${id}/questions/${q}`, { was: {}, ...body }, agent)
  const questions = async (id: string) => (await read(id)).v2!.questions!

  it('C3 점검만 적으면 물음과 판정이 그대로 남는다', async () => {
    const id = await ask(); const was = await questions(id)
    expect((await send('POST', `/tasks/${id}/checked`, undefined, true)).statusCode).toBe(403)
    const { task } = await good(send('POST', `/tasks/${id}/checked`))
    expect(task.v2.checkedAt).toMatch(/^\d{4}-/)
    expect(await questions(id)).toEqual(was)
  })
  it('답은 사용자만 적고, 미룸 · 근거 요청 · 정하지 않음도 남는다. 거두면 다시 기다린다', async () => {
    const id = await ask()
    expect((await answer(id, 'Q1', { state: 'answered', answer: '넓힘' }, true)).statusCode).toBe(403)
    expect((await answer(id, 'Q1', { state: 'answered' })).statusCode).toBe(400)
    expect((await answer(id, 'Q1', { state: 'later', answer: '글' })).statusCode).toBe(400)
    expect((await answer(id, 'Q9', { state: 'later' })).statusCode).toBe(404)
    await good(answer(id, 'Q1', { state: 'answered', answer: '넓힘' }))
    await good(answer(id, 'Q2', { state: 'more', answer: '오차를 더' }))
    expect(await questions(id)).toMatchObject([{ state: 'answered', answer: '넓힘' }, { state: 'more', answer: '오차를 더' }])
    // 다른 창이 본 옛 처리로는 덮지 않는다
    expect((await answer(id, 'Q1', { state: 'skip' })).statusCode).toBe(409)
    await good(answer(id, 'Q1', { state: 'open', was: { state: 'answered', answer: '넓힘' } }))
    const [q] = await questions(id)
    expect(q).not.toHaveProperty('state'); expect(q).not.toHaveProperty('answer'); expect(q).not.toHaveProperty('answeredAt')
  })
  it('에이전트는 더하기만 한다: 답이 남고, 번호가 이어지고, 기다리는 같은 물음은 거절한다', async () => {
    const id = await ask()
    await good(answer(id, 'Q1', { state: 'answered', answer: '넓힘' }))
    expect((await report({ taskId: id, questions: { add: [{ text: '기준은?' }] } })).statusCode).toBe(409)
    expect((await good(report({ taskId: id, questions: { add: [{ text: '새 물음' }] } }))).questionIds).toEqual(['Q3'])
    expect((await questions(id))[0]).toMatchObject({ state: 'answered', answer: '넓힘' })
    expect((await report({ taskId: id, questions: { add: [{ text: 'x', state: 'answered' }] } })).statusCode).toBe(400)
  })
  it('물음만 올린 것은 보고로 치지 않는다', async () => {
    const id = await ask()
    expect((await read(id)).resultAt).toBeUndefined()
  })
})

describe('기각과 폐기 이유', () => {
  it('기각은 근거를 보고 답한 판정이다: 근거가 바뀌면 재확인이 되고 모두 폐기로 세지 않는다', async () => {
    const id = await make([by('R1')]); await run(id, 1)
    await good(judge(id, 'C-01', 'reject', { reason: '반례' }))
    expect((await marks(id)).status.top).not.toBe('held')
    expect((await mark(id, 'C-01')).result).toBe('match')
    await good(send('POST', '/task-runs', { taskId: id, requestId: 'fix', cmd: 'x', result: 'y', supersedes: 'R1' }, true))
    expect((await marks(id)).status.top).toBe('recheck')
  })
  it('폐기 이유는 폐기에만 적고, 다시 판정하면 이력으로 내려간다', async () => {
    const id = await make([by('R1')]); await run(id, 1)
    expect((await judge(id, 'C-01', 'approve', { discardWhy: 'direction' })).statusCode).toBe(400)
    await good(judge(id, 'C-01', 'discard', { discardWhy: 'duplicate' }))
    expect(front(id).claims[0]).toMatchObject({ verdict: 'discard', 'discard-why': 'duplicate' })
    await good(judge(id, 'C-01', 'approve'))
    expect(front(id).claims[0]).not.toHaveProperty('discard-why')
    expect((await read(id)).v2!.claims[0]!.history).toMatchObject([{ verdict: 'discard', discardWhy: 'duplicate' }])
  })
})

describe('C6 재검토', () => {
  const start = (id: string, k: number, uses: string[] = []) => good(send('POST', '/task-attempts', { kind: 'start', taskId: id, requestId: `s${k}`, title: `시도 ${k}`, method: '격자', why: '까닭', uses }, true))
  const end = (id: string, k: number, runs: string[]) => good(send('POST', '/task-attempts', { kind: 'end', taskId: id, requestId: `e${k}`, of: `A${k}`, outcome: 'support', result: '끝', runs }, true))

  it('근거의 오류로 폐기하면 그 근거와, 그 시도에 기댄 결론이 재확인이 된다. 상관없는 결론은 그대로다', async () => {
    const id = await make([by('R1'), by('R1'), by('R2'), by('R3')])
    for (const k of [1, 2, 3]) { await run(id, k); await start(id, k, k === 2 ? ['A1'] : []); await end(id, k, [`R${k}`]) }
    for (const c of ['C-02', 'C-03', 'C-04']) await good(judge(id, c, 'approve'))
    await good(judge(id, 'C-01', 'discard', { discardWhy: 'method-error' }))
    const m = await marks(id)
    const of = (c: string) => m.claims.find((x) => x.id === c)!
    expect(rechecks(m)).toMatchObject([{ kind: 'recheck', claims: ['C-02', 'C-03'] }])
    expect(of('C-02').items.find((i) => i.why === 'discarded')?.text).toBe('실행 R1의 계산 방법에 오류가 있음 · C-01 폐기')
    expect(of('C-03').suspect).toMatchObject([{ ref: 'R2', claim: 'C-01', why: 'method-error' }])
    expect(of('C-04')).toMatchObject({ result: 'match' }); expect(of('C-04').suspect).toBeUndefined()
    expect(of('C-01').suspect).toBeUndefined()
    expect(m.suspectAttempts).toEqual([{ id: 'A1', claims: ['C-01'] }, { id: 'A2', claims: ['C-01'] }])
    // 폐기한 것을 알고 다시 승인하면 내 차례는 사라지고, 근거가 의심스럽다는 표시는 남는다
    await good(judge(id, 'C-02', 'approve'))
    expect(await mark(id, 'C-02')).toMatchObject({ result: 'match', suspect: [{ claim: 'C-01' }] })
    // 폐기를 거두면 모두 사라진다
    await good(judge(id, 'C-01', 'approve'))
    const after = await marks(id)
    expect(rechecks(after)).toEqual([]); expect(after.suspectAttempts).toBeUndefined()
    expect(after.claims.every((c) => !c.suspect)).toBe(true)
  })
  it('방향이 바뀌어 폐기한 것은 근거를 의심하지 않는다', async () => {
    const id = await make([by('R1'), by('R1')]); await run(id, 1)
    await good(judge(id, 'C-02', 'approve'))
    for (const why of ['direction', 'off-question', 'duplicate', undefined]) {
      await good(judge(id, 'C-01', 'discard', why ? { discardWhy: why } : {}))
      expect(rechecks(await marks(id))).toEqual([])
    }
  })
  it('문헌도 본다. 아직 판정하지 않은 결론에도 보이고, 폐기 전의 화면으로는 판정하지 못한다', async () => {
    const lit = { statement: '문헌', evidence: [{ kind: 'lit', ref: 'doi:10.1/x' }] }
    const id = await make([lit, lit])
    const { seen } = await mark(id, 'C-02')
    await good(judge(id, 'C-01', 'discard', { discardWhy: 'bad-data' }))
    expect((await mark(id, 'C-02')).suspect).toMatchObject([{ ref: 'doi:10.1/x', why: 'bad-data' }])
    expect((await send('POST', `/tasks/${id}/claims/C-02/verdict`, { verdict: 'approve', seen })).statusCode).toBe(409)
  })
  it('시도가 서로를 근거로 적어도 끝난다', () => {
    const a = (id: string, uses: string[], runs: string[]) => ({ id, uses, end: { runs } }) as unknown as Parameters<typeof suspectsOf>[1][number]
    const c = { id: 'C-01', verdict: 'discard', discardWhy: 'method-error', evidence: [{ kind: 'run', ref: 'R1' }], history: [], statement: 's' } as unknown as Parameters<typeof suspectsOf>[0][number]
    expect([...suspectsOf([c], [a('A1', ['A2'], []), a('A2', ['A1'], ['R1', 'R2'])]).runs.keys()].sort()).toEqual(['R1', 'R2'])
  })
})
