// 라이브러리에 올리기 (명세 123 차례 6): 승인한 블록을 개념노트로 옮기고, 원래 자리에는 끼워 넣고, 새 대화에 코드 옮기기와 검사를 맡긴다
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { Task } from '@rw/core/contract/tasks'
import type { PromotePlan, VerificationBlock } from '@rw/core/contract/verification'
import type { AgentRunner } from '../../agentChats.js'
import { buildApp } from '../../app.js'
import { makeRepo, tmp, useSampleApp } from '../../testkit.js'

useSampleApp()

const LIB = '/api/researches/_library', START = { agent: 'claude-code', model: 'sonnet', effort: 'low' }
const CONCEPT = '---\ntitle: Vertex Coloring\nsubject: Math\n---\n# Vertex Coloring\n\n> [!definition] Known\n> $k$\n<!-- rw-claim: kk000 -->\n'
const NOTE = '# Facts\n\n> [!definition] Degree\n> $d$\n<!-- rw-claim: dd444 -->\n\n> [!theorem] Greedy\n> $\\chi \\le d + 1$\n> Uses: [[#^dd444]], [[Vertex Coloring#^kk000]]\n<!-- rw-claim: gg222 -->\n\n> [!corollary] Mine\n> $c$\n> Uses: [[#^gg222]]\n<!-- rw-claim: cc333 -->\n'
const prompts: string[] = []
const runner: AgentRunner = async function* (input) { prompts.push(input.prompt); yield { type: 'text' as const, text: 'ok' }; yield { type: 'result' as const, ok: true } }
const apps: ReturnType<typeof buildApp>[] = []
let a: ReturnType<typeof buildApp>, lib = '', R = '', rid = '', codeRid = '', note = '', concept = '', i = 0
const put = (at: string, text: string) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, text) }
const list = async (at = R) => (await a.inject({ method: 'GET', url: `${at}/verification` })).json().blocks as VerificationBlock[]
const plan = async (label: string) => (await a.inject({ method: 'GET', url: `${R}/verification/promote?label=${label}` })).json() as PromotePlan
const promote = (body: object, headers = {}) => a.inject({ method: 'POST', url: `${R}/verification/promote`, headers, payload: { label: 'gg222', concept: 'vertex-coloring', seen: ['dd444', 'gg222'], start: START, ...body } })
const pair = () => a.inject({ method: 'PUT', url: '/api/verification/pair', payload: { rid: codeRid } })
/** 블록을 맡긴 뒤 근거를 붙이고 승인한다 */
const approve = async (n: number) => {
  const { doc, kind, title, body } = (await list())[n]!
  const task = (await a.inject({ method: 'POST', url: `${R}/verification/hand-over`, payload: { block: { doc, n, kind, title, body }, start: START } })).json().task as Task
  await a.inject({ method: 'POST', url: `${R}/task-reports`, headers: { 'x-rw-agent': 'claude-code' }, payload: { taskId: task.id, baseHash: task.v2!.reportHash, claims: { update: [{ id: 'C-01', evidence: [{ kind: 'reason', note: 'step' }] }] } } })
  const marks = (await a.inject({ method: 'GET', url: `${R}/tasks/${task.id}/marks` })).json()
  const r = await a.inject({ method: 'POST', url: `${R}/tasks/${task.id}/claims/C-01/verdict`, payload: { verdict: 'approve', seen: marks.claims[0].seen } })
  expect(r.statusCode, r.body).toBe(200)
  return task
}

beforeEach(async () => {
  i += 1; prompts.length = 0
  const proj = makeRepo(`promote-${i}`), code = makeRepo(`promote-code-${i}`), configDir = path.join(tmp, `config-promote-${i}`)
  lib = path.join(tmp, `promote-lib-${i}`)
  concept = path.join(lib, 'concepts/vertex-coloring.md'); note = path.join(proj, 'workbench/notes/facts/note.md')
  put(concept, CONCEPT); put(note, NOTE)
  for (const p of [proj, code]) put(path.join(p, 'workbench/research.yaml'), 'title: Shared\ntask-format: 2\n')
  put(path.join(configDir, 'config.yaml'), `library: ${lib}\n`)
  a = buildApp({ configDir, agentRunner: runner, agentCommits: false }); apps.push(a)
  const add = async (p: string) => (await a.inject({ method: 'POST', url: '/api/researches', payload: { path: p } })).json().id as string
  rid = await add(proj); R = `/api/researches/${rid}`; codeRid = await add(code)
  await a.inject({ method: 'PUT', url: '/api/plugins/verification', headers: { 'x-rw-screen': '1' }, payload: { installed: true } })
})
afterAll(() => Promise.all(apps.map((x) => x.close())))

describe('라이브러리에 올리기', () => {
  it('참조하는 블록 가운데 라이브러리에 없는 것을 함께 올릴 것으로 보인다. 쓰는 것이 먼저다', async () => {
    await approve(1)
    const p = await plan('gg222')
    expect(p.moves.map((m) => [m.label, m.title, m.state])).toEqual([['dd444', 'Degree', 'none'], ['gg222', 'Greedy', 'approved']])
    expect(p.stop).toBeUndefined()
  })

  it('승인하지 않은 블록은 올리지 않는다. 사용자만 올린다', async () => {
    await pair()
    expect((await plan('gg222')).stop).toBeTruthy()
    expect((await promote({})).statusCode).toBe(409)
    await approve(1)
    expect((await promote({}, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    expect(fs.readFileSync(note, 'utf8')).toBe(NOTE)
  })

  it('개념노트 끝으로 옮기고, 원래 자리에는 끼워 넣고, 남은 참조를 고친다', async () => {
    await pair(); await approve(1)
    const r = await promote({})
    expect(r.statusCode, r.body).toBe(200)
    expect(fs.readFileSync(concept, 'utf8')).toBe(`${CONCEPT}\n> [!definition] Degree\n> $d$\n<!-- rw-claim: dd444 -->\n\n> [!theorem] Greedy\n> $\\chi \\le d + 1$\n> Uses: [[#^dd444]], [[#^kk000]]\n<!-- rw-claim: gg222 -->\n`)
    expect(fs.readFileSync(note, 'utf8')).toBe('# Facts\n\n![[Vertex Coloring#^dd444]]\n\n![[Vertex Coloring#^gg222]]\n\n> [!corollary] Mine\n> $c$\n> Uses: [[Vertex Coloring#^gg222]]\n<!-- rw-claim: cc333 -->\n')
    expect((await list()).map((b) => b.title)).toEqual(['Mine'])
  })

  it('올린 블록마다 라이브러리의 작업에 주장을 두고, 짝 저장소의 새 대화에 코드 옮기기를 맡긴다. 다시 승인하기 전에는 승인이 아니다', async () => {
    await pair(); const from = await approve(1)
    const task = (await promote({})).json().task as Task
    expect(task.v2!.claims.map((c) => [c.id, c.block])).toEqual([['C-01', 'gg222'], ['C-02', 'dd444']])
    const chat = (await a.inject({ method: 'GET', url: `/api/agent-chats/${task.v2!.chat}` })).json().chat
    expect(chat).toMatchObject({ rid: codeRid, scope: { also: ['_library', rid] } })
    expect(prompts.at(-1)).toContain(from.id)
    expect((await list(LIB)).map((b) => [b.title, b.state])).toEqual([['Known', 'none'], ['Degree', 'checking'], ['Greedy', 'checking']])
  })

  it('화면이 본 목록과 다르거나, 짝 저장소가 없거나, 이름표가 겹치면 아무것도 옮기지 않는다', async () => {
    await approve(1)
    expect((await promote({})).statusCode).toBe(409)
    await pair()
    expect((await promote({ seen: ['gg222'] })).statusCode).toBe(409)
    fs.appendFileSync(concept, '\n> [!lemma] Clash\n> $z$\n<!-- rw-claim: dd444 -->\n')
    const before = fs.readFileSync(concept, 'utf8')
    expect((await promote({})).statusCode).toBe(409)
    expect([fs.readFileSync(note, 'utf8'), fs.readFileSync(concept, 'utf8')]).toEqual([NOTE, before])
  })

  it('대화를 열지 못하면 두 노트를 되돌린다', async () => {
    await pair(); await approve(1)
    const r = await promote({ start: { ...START, account: 'no-such-account' } })
    expect(r.statusCode).toBeGreaterThanOrEqual(400)
    expect([fs.readFileSync(note, 'utf8'), fs.readFileSync(concept, 'utf8')]).toEqual([NOTE, CONCEPT])
  })

  it('잠긴 개념노트에는 올리지 않는다', async () => {
    await pair(); await approve(1)
    const locked = CONCEPT.replace('subject: Math\n', 'subject: Math\nlocked: true\n')
    fs.writeFileSync(concept, locked)
    expect((await promote({})).statusCode).toBe(423)
    expect([fs.readFileSync(note, 'utf8'), fs.readFileSync(concept, 'utf8')]).toEqual([NOTE, locked])
  })
})

describe('블록을 지우기 전에 쓰는 곳 알리기', () => {
  it('이름표를 쓰는 다른 노트를 준다. 라이브러리의 블록이면 모든 프로젝트를 본다', async () => {
    put(path.join(path.dirname(path.dirname(note)), 'other/note.md'), '# Other\n\n![[Facts#^gg222]]\n\n![[Vertex Coloring#^kk000]]\n')
    const users = async (at: string, q: string) => (await a.inject({ method: 'GET', url: `${at}/docs/blocks/users?${q}` })).json().users.map((u: { label: string; note: string }) => [u.label, u.note])
    expect(await users(R, `labels=gg222,cc333&not=${encodeURIComponent('workbench/notes/facts/note.md')}`)).toEqual([['gg222', 'other']])
    expect((await users(LIB, 'labels=kk000&not=vertex-coloring')).sort()).toEqual([['kk000', 'facts'], ['kk000', 'other']])
  })
})

describe('짝 저장소와 버전 견주기', () => {
  it('Lean과 mathlib의 판이 같은지 검사 설정에 준다', async () => {
    const roots = [note, path.join(tmp, `promote-code-${i}`, 'x')].map((f) => (f === note ? path.join(tmp, `promote-${i}`) : path.dirname(f)))
    const setup = (root: string, lean: string) => {
      put(path.join(root, 'workbench/verification.yaml'), 'check: [python3, verification/check.py]\ntools: [verification/tools]\nlean: verification/lean\n')
      put(path.join(root, 'verification/tools/check.py'), 'print(1)\n')
      put(path.join(root, 'verification/lean/lean-toolchain'), `leanprover/lean4:${lean}\n`)
    }
    setup(roots[0]!, 'v4.20.0'); setup(roots[1]!, 'v4.21.0')
    const status = async () => (await a.inject({ method: 'GET', url: `${R}/verification/check` })).json()
    expect((await status()).pair).toBeUndefined()
    await pair()
    expect((await status()).pair).toMatchObject({ same: false, lean: 'v4.20.0', theirs: 'v4.21.0' })
    setup(roots[1]!, 'v4.20.0')
    expect((await status()).pair).toMatchObject({ same: true })
  })
})
