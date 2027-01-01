// 블록 맡기기 (명세 123의 C4): 작업에 주장이 하나 생기고, 고른 에이전트의 새 대화가 받는다. 에이전트는 가짜 실행기다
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
const TEXT = '# Facts\n\n> [!theorem] SSA\n> $S(AB) \\ge S(B)$\n\n> [!definition]\n> A state is pure.\n<!-- rw-claim: dd444 -->\n'
const prompts: string[] = []
const runner: AgentRunner = async function* (input) {
  prompts.push(input.prompt)
  yield { type: 'text' as const, text: 'ok' }
  yield { type: 'result' as const, ok: true }
}
let a: ReturnType<typeof buildApp>, R = '', proj = ''
const at = (rel: string) => path.join(proj, rel)
const yaml = (more = '') => fs.writeFileSync(at('workbench/research.yaml'), `title: Hand over\n${more}`)
const list = async () => (await a.inject({ method: 'GET', url: `${R}/verification` })).json().blocks as VerificationBlock[]
const chats = async () => (await a.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats as { id: string; title: string }[]
const hand = async (n: number, more: Record<string, unknown> = {}, headers: Record<string, string> = {}) => {
  const { doc, kind, title, body } = (await list())[n]!
  return a.inject({ method: 'POST', url: `${R}/verification/hand-over`, headers, payload: { block: { doc, n, kind, title, body }, start: START, ...more } })
}

beforeAll(async () => {
  proj = makeRepo('hand-over')
  fs.mkdirSync(path.dirname(at(NOTE)), { recursive: true })
  fs.writeFileSync(at(NOTE), TEXT)
  yaml()
  a = buildApp({ configDir: path.join(tmp, 'config-hand-over'), agentRunner: runner, agentCommits: false })
  R = `/api/researches/${(await a.inject({ method: 'POST', url: '/api/researches', payload: { path: proj } })).json().id}`
  await a.inject({ method: 'PUT', url: '/api/plugins/verification', headers: { 'x-rw-screen': '1' }, payload: { installed: true } })
})
afterAll(() => a.close())

describe('블록 맡기기', () => {
  it('작업 형식 2를 켜지 않은 프로젝트와 에이전트의 요청은 거절하고, 노트를 고치지 않는다', async () => {
    expect((await hand(0)).statusCode).toBe(409)
    yaml('task-format: 2\n')
    expect((await hand(0, {}, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    expect(fs.readFileSync(at(NOTE), 'utf8')).toBe(TEXT)
    expect(await chats()).toHaveLength(0)
  })

  it('이름표를 붙이고, 주장 하나가 든 작업을 만들어 새 대화에 맡긴다', async () => {
    const r = await hand(0, { note: '유한 차원만 봐 주세요' })
    expect(r.statusCode, r.body).toBe(200)
    const task = r.json().task as Task
    const b = (await list())[0]!
    expect(b.label).toMatch(/^[a-z0-9]{5}$/)
    expect(task).toMatchObject({ title: 'Theorem: SSA', v2: { planBy: 'user', chat: expect.any(String), claims: [{ id: 'C-01', statement: '$S(AB) \\ge S(B)$', block: b.label, evidence: [] }] } })
    expect(task.v2?.sections?.plan).toContain('유한 차원만 봐 주세요')
    expect(task.v2?.status).toMatchObject({ top: 'agent', mine: false }) // 막 맡긴 작업은 사용자 차례가 아니다
    expect(b).toMatchObject({ state: 'checking', claim: { task: task.id, id: 'C-01' } })
    expect((await chats()).map((c) => c.title)).toEqual(['Theorem: SSA'])
    await vi.waitFor(() => expect(prompts).toHaveLength(1))
    expect(prompts[0]).toContain('$S(AB) \\ge S(B)$')
    expect(prompts[0]).toContain('claims.update')
  })

  it('이미 맡긴 블록은 다시 맡기지 않고, 그 작업을 닫으면 다시 맡긴다', async () => {
    expect((await hand(0)).statusCode).toBe(409)
    expect(await chats()).toHaveLength(1)
    const old = (await list())[0]!.claim!.task
    expect((await a.inject({ method: 'POST', url: `${R}/tasks/${old}/close`, payload: { kind: 'pause' } })).statusCode).toBe(200)
    const r = await hand(0)
    expect(r.statusCode, r.body).toBe(200)
    expect((await list())[0]).toMatchObject({ state: 'checking', claim: { task: r.json().task.id } })
    expect(r.json().task.id).not.toBe(old)
  })

  it('정의는 답을 아는 예로 확인하게 맡기고, 있는 이름표를 그대로 쓴다', async () => {
    const r = await hand(1)
    expect(r.json().task.v2).toMatchObject({ claims: [{ block: 'dd444' }] })
    expect(r.json().task.v2.sections.plan).toContain('답을 아는 예')
  })

  it('그 사이 블록이 바뀌었으면 맡기지 않는다', async () => {
    const before = (await chats()).length
    const r = await a.inject({ method: 'POST', url: `${R}/verification/hand-over`, payload: { block: { doc: NOTE, n: 9, kind: 'lemma', title: '', body: 'x' }, start: START } })
    expect(r.statusCode).toBe(409)
    expect(await chats()).toHaveLength(before)
  })
})
