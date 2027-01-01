// 라이브러리의 블록 (명세 123 차례 6): 개념노트의 블록도 검증하고, 프로젝트의 노트가 끼워 쓴다. 기록은 라이브러리에, 코드는 짝 저장소에 둔다
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { DocBlock } from '@rw/core/contract/docs'
import type { Task } from '@rw/core/contract/tasks'
import type { VerificationAll, VerificationBlock } from '@rw/core/contract/verification'
import type { AgentRunner } from '../../agentChats.js'
import { buildApp } from '../../app.js'
import { withBlocks } from '../../noteBlocks.js'
import { Registry } from '../../registry.js'
import { makeRepo, tmp, useSampleApp } from '../../testkit.js'

useSampleApp()

const LIB = '/api/researches/_library', START = { agent: 'claude-code', model: 'sonnet', effort: 'low' }
const CONCEPT = '---\ntitle: Strong Subadditivity\nsubject: Physics\n---\n# Strong Subadditivity\n\n> [!theorem] SSA\n> $S(AB) + S(BC) \\ge S(B) + S(ABC)$\n> Uses: [[#^dd444]]\n<!-- rw-claim: aa111 -->\n\n> [!definition] Entropy\n> $S = -\\mathrm{Tr}\\rho\\log\\rho$\n<!-- rw-claim: dd444 -->\n\n> [!lemma] Local\n> No label.\n'
const NOTE = '# Facts\n\n![[Strong Subadditivity#^aa111]]\n\n> [!corollary] Mine\n> A corollary.\n> Uses: [[Strong Subadditivity#^aa111]]\n<!-- rw-claim: cc333 -->\n'
const prompts: string[] = []
const runner: AgentRunner = async function* (input) {
  prompts.push(input.prompt)
  yield { type: 'text' as const, text: 'ok' }
  yield { type: 'result' as const, ok: true }
}
let a: ReturnType<typeof buildApp>, proj = '', code = '', lib = '', configDir = '', R = '', codeRid = ''
const put = (at: string, text: string) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, text) }
const list = async (at = LIB) => (await a.inject({ method: 'GET', url: `${at}/verification` })).json().blocks as VerificationBlock[]
const hand = async (n: number) => {
  const { doc, kind, title, body } = (await list())[n]!
  return a.inject({ method: 'POST', url: `${LIB}/verification/hand-over`, payload: { block: { doc, n, kind, title, body }, start: START } })
}

beforeAll(async () => {
  proj = makeRepo('shared-user'); code = makeRepo('shared-code'); lib = path.join(tmp, 'shared-verify-lib'); configDir = path.join(tmp, 'config-shared-verify')
  put(path.join(lib, 'concepts/strong-subadditivity.md'), CONCEPT)
  put(path.join(proj, 'workbench/notes/facts/note.md'), NOTE)
  for (const p of [proj, code]) put(path.join(p, 'workbench/research.yaml'), 'title: Shared\ntask-format: 2\n')
  put(path.join(configDir, 'config.yaml'), `library: ${lib}\n`)
  a = buildApp({ configDir, agentRunner: runner, agentCommits: false })
  const add = async (p: string) => (await a.inject({ method: 'POST', url: '/api/researches', payload: { path: p } })).json().id as string
  R = `/api/researches/${await add(proj)}`; codeRid = await add(code)
  await a.inject({ method: 'PUT', url: '/api/plugins/verification', headers: { 'x-rw-screen': '1' }, payload: { installed: true } })
})
afterAll(() => a.close())

describe('개념노트의 블록', () => {
  it('프로젝트의 블록처럼 상태와 함께 준다. 자리는 개념노트의 id다', async () => {
    expect((await list()).map((b) => [b.doc, b.note, b.title, b.label, b.state, b.at > 0])).toEqual([
      ['strong-subadditivity', 'Strong Subadditivity', 'SSA', 'aa111', 'none', true],
      ['strong-subadditivity', 'Strong Subadditivity', 'Entropy', 'dd444', 'none', true],
      ['strong-subadditivity', 'Strong Subadditivity', 'Local', undefined, 'none', true],
    ])
  })

  it('범위 「모두」와 노트의 블록 목록에 나온다. 이 프로젝트의 목록에는 섞지 않는다', async () => {
    const all = (await a.inject({ method: 'GET', url: '/api/verification/all' })).json() as VerificationAll
    expect(all.blocks.filter((b) => b.rid === '_library').map((b) => b.title)).toEqual(['SSA', 'Entropy', 'Local'])
    const blocks = async (at: string) => ((await a.inject({ method: 'GET', url: `${at}/docs/blocks` })).json().blocks as DocBlock[]).map((b) => b.title)
    expect([await blocks(R), await blocks(LIB)]).toEqual([['Mine'], ['SSA', 'Entropy', 'Local']])
    expect((await list(R)).map((b) => b.title)).toEqual(['Mine'])
  })

  it('프로젝트의 노트에 끼워 넣은 라이브러리의 블록을 PDF에서도 원래 글로 펼친다', () => {
    const wb = new Registry(configDir).get(R.split('/').at(-1)!)
    expect(withBlocks(wb, path.join(proj, 'workbench/notes/facts/note.md'), NOTE)).toContain('S(ABC)')
  })

  it('쓰는 곳은 라이브러리 안과 모든 프로젝트를 함께 센다', async () => {
    const [ssa, entropy, local] = await list()
    expect(ssa).toMatchObject({ uses: 2, usedIn: [{ rid: R.split('/').at(-1), note: 'facts' }] })
    expect([entropy!.uses, local!.uses]).toEqual([1, 0])
  })

  it('이름표를 개념노트에 붙이고, 머리말은 그대로 둔다', async () => {
    const { doc, n, kind, title, body } = (await list())[2]!
    const r = await a.inject({ method: 'POST', url: `${LIB}/docs/blocks/label`, payload: { doc, n, kind, title, body } })
    expect(r.statusCode, r.body).toBe(200)
    const text = fs.readFileSync(path.join(lib, 'concepts/strong-subadditivity.md'), 'utf8')
    expect(text).toBe(`${CONCEPT}<!-- rw-claim: ${r.json().label} -->\n`)
  })
})

describe('개념노트의 블록 맡기기', () => {
  it('짝 저장소를 고르지 않았으면 거절한다. 짝은 등록한 프로젝트만, 사용자만 고른다', async () => {
    expect((await hand(0)).statusCode).toBe(409)
    const pick = (rid: string | null, headers = {}) => a.inject({ method: 'PUT', url: '/api/verification/pair', headers, payload: { rid } })
    expect((await pick('nowhere')).statusCode).toBe(404)
    expect((await pick(codeRid, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    expect((await pick(codeRid)).json()).toEqual({ rid: codeRid })
  })

  it('작업은 라이브러리에 두고, 대화는 짝 저장소에서 연다. 두 곳을 함께 고칠 수 있다', async () => {
    const r = await hand(0)
    expect(r.statusCode, r.body).toBe(200)
    const task = r.json().task as Task
    expect(fs.existsSync(path.join(lib, '.workbench/tasks', `${task.id}.md`))).toBe(true)
    expect(fs.existsSync(path.join(code, 'workbench/tasks'))).toBe(false)
    const chat = (await a.inject({ method: 'GET', url: `/api/agent-chats/${task.v2!.chat}` })).json().chat
    expect(chat).toMatchObject({ rid: codeRid, scope: { also: ['_library'] } })
    expect(prompts.at(-1)).toContain('_library')
    expect((await list())[0]).toMatchObject({ state: 'checking', claim: { task: task.id, id: 'C-01' } })
  })

  it('실행 기록의 파일은 짝 저장소에서 읽고, 보고와 판정은 라이브러리의 작업에 남는다', async () => {
    const { claim } = (await list())[0]!, agent = { 'x-rw-agent': 'claude-code' }
    put(path.join(code, 'check.py'), 'print(1)\n')
    const run = await a.inject({ method: 'POST', url: `${LIB}/task-runs`, headers: agent, payload: { taskId: claim!.task, requestId: 'r1', cmd: 'python check.py', result: 'ok', in: ['check.py'] } })
    expect(run.statusCode, run.body).toBe(200)
    const before = (await a.inject({ method: 'GET', url: `${LIB}/tasks/${claim!.task}` })).json().task as Task
    const report = await a.inject({ method: 'POST', url: `${LIB}/task-reports`, headers: agent, payload: { taskId: claim!.task, baseHash: before.v2!.reportHash, claims: { update: [{ id: 'C-01', evidence: [{ kind: 'run', ref: 'R1' }] }] } } })
    expect(report.statusCode, report.body).toBe(200)
    expect((await list())[0]!.state).toBe('judge')
    const marks = (await a.inject({ method: 'GET', url: `${LIB}/tasks/${claim!.task}/marks` })).json()
    const judged = await a.inject({ method: 'POST', url: `${LIB}/tasks/${claim!.task}/claims/C-01/verdict`, payload: { verdict: 'approve', seen: marks.claims[0].seen } })
    expect(judged.statusCode, judged.body).toBe(200)
    expect((await list())[0]!.state).toBe('approved')
    // 코드가 바뀌면 다시 확인한다
    put(path.join(code, 'check.py'), 'print(2)\n')
    expect((await list())[0]!.state).toBe('recheck')
  })

  it('뜻 점검은 짝 저장소에서 열고, 그 대화의 보고만 라이브러리에 적는다', async () => {
    const started = await a.inject({ method: 'POST', url: `${LIB}/verification/meaning/start`, payload: { label: 'aa111', start: START } })
    expect(started.statusCode, started.body).toBe(200)
    const chat = started.json().chat as string
    expect((await a.inject({ method: 'GET', url: `/api/agent-chats/${chat}` })).json().chat).toMatchObject({ rid: codeRid, scope: { also: ['_library'] }, asked: { kind: 'meaning', label: 'aa111' } })
    const report = (url: string, id: string) => a.inject({ method: 'POST', url: `${url}/verification/meaning`, headers: { 'x-rw-agent': 'claude-code' }, payload: { chat: id, label: 'aa111', result: 'same', statement: 'SSA' } })
    // 검증한 대화는 자기 일을 점검하지 못한다
    const maker = ((await a.inject({ method: 'GET', url: `${LIB}/tasks/${(await list())[0]!.claim!.task}` })).json().task as Task).v2!.chat!
    expect((await report(LIB, maker)).statusCode).toBe(403)
    expect((await report(R, chat)).statusCode).toBe(403)
    expect((await report(LIB, chat)).statusCode).toBe(200)
    expect(fs.existsSync(path.join(lib, '.workbench/verification/meaning/aa111.json'))).toBe(true)
    // 점검하라고 연 대화는 라이브러리의 작업에도 실행을 적지 못한다
    const run = { chat, taskId: (await list())[0]!.claim!.task, requestId: 'm1', cmd: 'true', result: '1' }
    expect((await a.inject({ method: 'POST', url: `${LIB}/task-runs`, headers: { 'x-rw-agent': 'claude-code' }, payload: run })).statusCode).toBe(403)
  })

  it('라이브러리 작업은 독립 검산과 증명 검토를 받지 않는다', async () => {
    const at = `${LIB}/tasks/${(await list())[0]!.claim!.task}`
    for (const [url, payload] of [['runs/R1/check', { start: START }], ['review', { claim: 'C-01', start: START }]] as const) {
      const r = await a.inject({ method: 'POST', url: `${at}/${url}`, payload })
      expect([r.statusCode, r.body.includes('라이브러리의 작업')], url).toEqual([409, true])
    }
  })
})
