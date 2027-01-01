// 시작 자료와 막힌 길 (명세 123 C13): 막힌 길이 있는 블록을 새 에이전트에게 맡기면 그 기록이 들고, 조건이 맞지 않는 정리는 근거로 받지 않는다
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Task } from '@rw/core/contract/tasks'
import type { VerificationBlock } from '@rw/core/contract/verification'
import type { AgentRunner } from '../../agentChats.js'
import { buildApp } from '../../app.js'
import { makeRepo, tmp, useSampleApp } from '../../testkit.js'

useSampleApp()

const NOTE = 'workbench/notes/facts/note.md', START = { agent: 'claude-code', model: 'sonnet', effort: 'low' }
const block = (kind: string, title: string, body: string, label: string, more = '') => `> [!${kind}] ${title}\n> ${body}\n${more}<!-- rw-claim: ${label} -->\n\n`
const TEXT = `# Facts\n\n${block('definition', 'State', 'DEF-STATE', 'dd444')}${block('lemma', 'Klein', 'LEMMA-KLEIN', 'kk111', '> #entropy\n')}${block('lemma', 'Open', 'LEMMA-OPEN', 'oo222', '> #entropy\n')}${block('lemma', 'Far', 'LEMMA-FAR', 'ff333', '> #topology\n')}`
  + `${block('theorem', 'SSA', 'SSA-TEXT', 'aa111', '> Uses: [[#^dd444]]\n> #entropy\n')}${block('corollary', 'After', 'COR-AFTER', 'cc555', '> Uses: [[#^aa111]]\n> #entropy\n')}`
const prompts: string[] = []
const runner: AgentRunner = async function* (input) {
  prompts.push(input.prompt)
  yield { type: 'text' as const, text: 'ok' }
  yield { type: 'result' as const, ok: true }
}
let a: ReturnType<typeof buildApp>, R = '', proj = ''
const put = (rel: string, text: string) => { const f = path.join(proj, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text) }
const list = async () => (await a.inject({ method: 'GET', url: `${R}/verification` })).json().blocks as VerificationBlock[]
const hand = async (more: Record<string, unknown> = {}): Promise<{ task: Task; prompt: string }> => {
  const all = await list(), n = all.findIndex((b) => b.label === 'aa111'), { doc, kind, title, body } = all[n]!, before = prompts.length
  const r = await a.inject({ method: 'POST', url: `${R}/verification/hand-over`, payload: { block: { doc, n: all[n]!.n, kind, title, body }, start: START, ...more } })
  expect(r.statusCode, r.body).toBe(200)
  await vi.waitFor(() => expect(prompts).toHaveLength(before + 1))
  return { task: r.json().task, prompt: prompts.at(-1)! }
}
const read = async (id: string) => (await a.inject({ method: 'GET', url: `${R}/tasks/${id}` })).json().task as Task
const update = async (id: string, fields: Record<string, unknown>) => a.inject({ method: 'POST', url: `${R}/task-reports`, headers: { 'x-rw-agent': 'claude-code' }, payload: { taskId: id, baseHash: (await read(id)).v2!.reportHash, claims: { update: [{ id: 'C-01', ...fields }] } } })
const close = (id: string) => a.inject({ method: 'POST', url: `${R}/tasks/${id}/close`, payload: { kind: 'pause' } })

beforeAll(async () => {
  proj = makeRepo('material')
  put(NOTE, TEXT)
  put('workbench/research.yaml', 'title: Material\ntask-format: 2\n')
  put('workbench/tasks/2026-12-19-klein.md', '---\nformat: 2\ntitle: Klein\nagent: claude-code\ncreated: 2026-12-19\nplan-by: user\nclaims:\n  - id: C-01\n    statement: LEMMA-KLEIN\n    block: kk111\n    condition: FINITE-DIM\n    evidence: []\n    verdict: approve\n    judged-at: "2026-12-19 10:00"\n---\n\n## 1. 요청과 계획\n\n## 2. 요약\n\n## 3. 과정\n\nPROOF-OF-KLEIN\n\n## 4. 문제\n\n## 5. 의견\n')
  a = buildApp({ configDir: path.join(tmp, 'config-material'), agentRunner: runner, agentCommits: false })
  R = `/api/researches/${(await a.inject({ method: 'POST', url: '/api/researches', payload: { path: proj } })).json().id}`
  await a.inject({ method: 'PUT', url: '/api/plugins/verification', headers: { 'x-rw-screen': '1' }, payload: { installed: true } })
})
afterAll(() => a.close())

describe('시작 자료', () => {
  let id = ''
  it('참조와 태그로 고른 정의와 정리를 조건과 함께 주고, 증명과 이 블록에 기대는 것은 주지 않는다', async () => {
    const { task, prompt } = await hand()
    id = task.id
    const part = (from: string) => prompt.slice(prompt.indexOf(from)).split('\n## ')[0]!
    expect(part('Definitions it uses')).toContain('DEF-STATE')
    expect(part('Verified results that may help')).toContain('LEMMA-KLEIN')
    expect(part('Verified results that may help')).toContain('FINITE-DIM')
    expect(part('Related statements not verified yet')).toContain('LEMMA-OPEN')
    for (const no of ['LEMMA-FAR', 'COR-AFTER', 'PROOF-OF-KLEIN']) expect(prompt).not.toContain(no)
  })

  it('조건이 맞지 않는 정리는 근거로 받지 않고, 아무것도 쓰지 않는다', async () => {
    const uses = (holds: boolean) => [{ theorem: 'kk111', conditions: [{ condition: 'FINITE-DIM', holds, why: 'dim is 4' }] }]
    const bad = await update(id, { uses: uses(false), evidence: [{ kind: 'reason', note: 'by Klein' }] })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error).toContain('kk111')
    expect((await read(id)).v2!.claims[0]).toMatchObject({ evidence: [] })
    expect((await update(id, { uses: [{ theorem: 'kk111', conditions: [] }] })).statusCode).toBe(400)
    expect((await update(id, { uses: uses(true) })).statusCode).toBe(200)
    expect((await read(id)).v2!.claims[0]!.uses).toEqual([{ theorem: 'kk111', conditions: [{ condition: 'FINITE-DIM', why: 'dim is 4' }] }])
  })

  it('막힌 길은 더하기만 하고, 주장의 상태와 사용자 차례를 바꾸지 않는다', async () => {
    await close(id)
    const next = await hand()
    id = next.task.id
    const before = await read(id)
    expect((await update(id, { tried: [{ method: 'TRY-CONVEX', why: 'not convex', evidence: 'R1' }] })).statusCode).toBe(200)
    expect((await update(id, { tried: [{ method: 'TRY-CONVEX', why: 'not convex', evidence: 'R1' }, { method: 'TRY-SDP', why: 'too slow' }] })).statusCode).toBe(200)
    const after = await read(id)
    expect(after.v2!.claims[0]!.tried?.map((x) => [x.method, x.evidence])).toEqual([['TRY-CONVEX', 'R1'], ['TRY-SDP', undefined]])
    expect(after.v2!.status).toEqual(before.v2!.status)
    expect(after.resultAt).toBe(before.resultAt)
    expect((await list()).find((b) => b.label === 'aa111')!.state).toBe('checking')
  })

  it('다시 맡기면 막힌 길이 확인한 것과 그만둔 것으로 나뉘어 들고, 끄면 들지 않는다', async () => {
    await close(id)
    const { task, prompt } = await hand()
    const part = (from: string) => prompt.slice(prompt.indexOf(from)).split('\n## ')[0]!
    expect(part('Methods that failed')).toContain('TRY-CONVEX')
    expect(part('Methods given up')).toContain('TRY-SDP')
    const tool = (await a.inject({ method: 'GET', url: `${R}/verification/material?label=aa111` })).json().text
    expect(tool).toContain('TRY-CONVEX')
    await close(task.id)
    const off = await hand({ material: false })
    for (const no of ['TRY-CONVEX', 'LEMMA-KLEIN', 'DEF-STATE']) expect(off.prompt).not.toContain(no)
  })
})
