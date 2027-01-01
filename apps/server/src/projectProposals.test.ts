// 프로젝트 제안 (명세 164 PR 1, C1 · C2 · C3 · C5 · C6 · C8의 서버 쪽). 에이전트는 가짜 실행기다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { Proposal, ProposalList } from '@rw/core/contract/projectProposals'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AskedChats } from './agentAsked.js'
import { checkWorkbench } from './agentCheck.js'
import { checkout } from './runCheck.js'
import { app, repo, tmp, useSampleApp } from './testkit.js'
import { Workbench } from './workbench.js'

type Make = (appChat?: string, central?: boolean, chat?: string) => McpServer
const got: { make?: Make } = {}
vi.mock('./agentMcpHttp.js', async (orig) => {
  const real = await orig<typeof import('./agentMcpHttp.js')>()
  return { ...real, registerChatMcp: (a: Parameters<typeof real.registerChatMcp>[0], make: Make) => { got.make = make; return real.registerChatMcp(a, make) } }
})

useSampleApp()
const RID = 'sample-research', R = `/api/researches/${RID}`, AGENT = { 'x-rw-agent': 'codex' }
const dir = () => path.join(repo, 'workbench/proposals')
let writer: string, screener: string
const screens = new Set<string>()
const inject = (method: 'POST' | 'PUT', url: string, payload: Record<string, unknown>, headers = {}) => app.inject({ method, url, payload, headers })
const turn = async (on: boolean, headers = {}) => inject('PUT', '/api/settings/agents', { proposals: { [RID]: on } }, { 'x-rw-screen': '1', ...headers })
const list = async (): Promise<ProposalList> => (await app.inject({ url: `${R}/proposals` })).json()
const body = (more: Record<string, unknown> = {}) => ({
  what: '경계 항을 따로 확인한다', slug: 'boundary term', evidence: [{ kind: 'file', ref: 'workbench/research.yaml#title', says: '물음이 열려 있다' }],
  expect: '가정 하나를 줄인다', firstCheck: 'n = 2에서 계산한다', done: '값이 0이면 그만둔다', chat: writer, ...more,
})
const add = (more: Record<string, unknown> = {}) => inject('POST', `${R}/proposals`, body(more), AGENT)
const made = async (more: Record<string, unknown> = {}): Promise<Proposal> => { const r = await add(more); expect(r.statusCode, r.body).toBe(200); return r.json().proposal }
const screen = (items: Record<string, unknown>[], chat = screener) => inject('POST', `${R}/proposals/screen`, { chat, items }, AGENT)
const answer = (p: Proposal, b: Record<string, unknown>, headers = {}) => inject('POST', `${R}/proposals/${p.id}/answer`, { baseHash: p.hash, ...b }, headers)
const now = async (id: string) => (await list()).proposals.find((p) => p.id === id)!
const newChat = async () => (await inject('POST', '/api/agent-chats', { rid: RID, text: 'hi' })).json().chat.id as string
const toolsOf = async (chat: string) => {
  const [a, b] = InMemoryTransport.createLinkedPair()
  await got.make!(undefined, false, chat).connect(a)
  const c = new Client({ name: 'codex', version: '0' })
  await c.connect(b)
  return { c, names: (await c.listTools()).tools.map((x) => x.name).filter((x) => x.startsWith('proposal_')).sort(), brief: c.getInstructions() ?? '' }
}
const call = async (c: Client, name: string, args: Record<string, unknown>) => {
  const r = await c.callTool({ name, arguments: { project: RID, ...args } })
  return { text: (r.content as { text: string }[])[0]!.text, isError: r.isError === true }
}

beforeAll(async () => {
  const asked = AskedChats.prototype.askedOf
  vi.spyOn(AskedChats.prototype, 'askedOf').mockImplementation(function (this: AskedChats, id) { return screens.has(id) ? { kind: 'proposals' } : asked.call(this, id) })
  writer = await newChat(); screener = await newChat(); screens.add(screener)
})
beforeEach(async () => { fs.rmSync(dir(), { recursive: true, force: true }); expect((await turn(true)).statusCode).toBe(200) })

describe('C1 · 제안 하나가 파일 하나', () => {
  it('여섯 칸을 적고, 나온 곳은 앱이 적는다', async () => {
    const p = await made()
    expect(p).toMatchObject({ state: 'waiting', from: { chat: writer }, expect: '가정 하나를 줄인다', firstCheck: 'n = 2에서 계산한다' })
    expect(p.id).toMatch(/^\d{4}-\d{2}-\d{2}-boundary-term$/)
    expect(fs.readdirSync(dir())).toEqual([`${p.id}.md`])
    expect((await made({ what: '다른 것' })).id).toBe(`${p.id}-2`)
    // 도구가 보낸 나온 곳은 받지 않는다
    expect((await add({ what: 'x', from: { chat: 'c-9' } })).statusCode).toBe(400)
  })
  it.each([
    [{ evidence: [] }], [{ firstCheck: '' }], [{ evidence: [{ kind: 'file', says: 'x' }] }],
    [{ evidence: [{ kind: 'file', ref: 'workbench/none.md', says: 'x' }] }], [{ evidence: [{ kind: 'file', ref: '../outside.md', says: 'x' }] }],
    [{ evidence: [{ kind: 'task', ref: '2026-01-01-none', says: 'x' }] }], [{ evidence: [{ kind: 'lit', ref: 'no-such-key', says: 'x' }] }],
    [{ again: { id: '2026-01-01-none', changed: 'x' } }],
  ])('빠진 칸이나 열리지 않는 자리는 거절하고 파일을 만들지 않는다: %j', async (more) => {
    expect((await add(more)).statusCode).toBe(400)
    expect(fs.existsSync(dir())).toBe(false)
  })
  it('문헌은 DOI나 주소로도 적고, 열지 않은 근거는 추정으로 남는다', async () => {
    const p = await made({ evidence: [{ kind: 'lit', ref: '10.1000/xyz123', says: 'x', guess: true }] })
    expect(p.evidence[0]).toMatchObject({ guess: true })
  })
  it('개념노트는 라이브러리에 있는 것만 근거로 받고, 라이브러리가 없으면 받지 않는다', async () => {
    const lib = path.join(tmp, 'proposal-library'), cite = (ref: string) => add({ evidence: [{ kind: 'concept', ref, says: 'x' }] })
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    const at = vi.spyOn(app.registry, 'libraryPath', 'get').mockReturnValue(undefined)
    try {
      expect((await cite('area-law')).statusCode).toBe(400)
      at.mockReturnValue(lib)
      fs.writeFileSync(path.join(lib, 'concepts/area-law.md'), '---\ntitle: Area law\n---\nText\n')
      expect((await cite('no-such-note')).statusCode).toBe(400)
      const r = await cite('area-law')
      expect(r.statusCode, r.body).toBe(200)
    } finally { at.mockRestore() }
  })
  it('같은 제안은 거절하고, 달라진 것을 적으면 다시 받는다', async () => {
    const p = await made()
    const r = await add({ what: '경계  항을 따로 확인한다.' })
    expect([r.statusCode, r.body]).toEqual([409, expect.stringContaining(p.id)])
    expect((await made({ again: { id: p.id, changed: '새 계산이 있다' } })).again).toEqual({ id: p.id, changed: '새 계산이 있다' })
  })
  it('읽지 못하는 파일은 까닭을 알리고 나머지를 읽는다. 모르는 칸은 답해도 남는다', async () => {
    const p = await made(), file = path.join(dir(), `${p.id}.md`)
    fs.writeFileSync(path.join(dir(), '2026-01-01-broken.md'), '---\nwhat: x\n---\n')
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('---\n', '---\nfuture: 1 # 남길 말\n') + '\n본문\n')
    const l = await list()
    expect([l.proposals.map((x) => x.id), l.broken.map((x) => x.file)]).toEqual([[p.id], ['workbench/proposals/2026-01-01-broken.md']])
    expect(checkWorkbench(new Workbench(path.join(repo, 'workbench'))).diagnostics.map((d) => d.file)).toContain('workbench/proposals/2026-01-01-broken.md')
    expect((await answer(await now(p.id), { answer: 'no' })).statusCode).toBe(200)
    const text = fs.readFileSync(file, 'utf8')
    for (const s of ['future: 1 # 남길 말', '본문', 'answer: no']) expect(text).toContain(s)
    expect((await now(p.id)).state).toBe('no')
  })
})

it('C2 · 제안이 늘어도 작업과 내 차례는 그대로다', async () => {
  const look = async () => Promise.all([`${R}/tasks`, '/api/agent-overview', '/api/record-turns', '/api/researches'].map(async (url) => { const r = await app.inject({ url }); expect(r.statusCode, url).toBe(200); return r.json() }))
  const before = await look()
  await made(); await made({ what: '둘째' })
  expect(await look()).toEqual(before)
})

describe('C3 · C5 · 답은 사용자만 한다', () => {
  it('에이전트의 답은 거절하고, 쓰지 않는 까닭은 다음 제안하는 대화가 읽는다', async () => {
    const p = await made()
    expect((await answer(p, { answer: 'no' }, AGENT)).statusCode).toBe(403)
    expect((await now(p.id)).answers).toEqual([])
    expect((await answer(p, { answer: 'no', reason: '이미 해 보았다' })).json().proposal).toMatchObject({ state: 'no', answers: [{ answer: 'no', reason: '이미 해 보았다' }] })
    for (const chat of [writer, screener]) {
      const { c } = await toolsOf(chat)
      expect((await call(c, 'proposal_list', { query: '경계' })).text).toContain('reason: 이미 해 보았다')
    }
    // 읽은 뒤 바뀐 제안에는 답하지 않는다
    expect((await answer(p, { answer: 'restore' })).statusCode).toBe(409)
    expect((await answer(await now(p.id), { answer: 'restore' })).json().proposal.state).toBe('kept')
  })
  it('나중에: 날까지 숨고, 지난 날은 고르지 못한다', async () => {
    const p = await made()
    expect((await answer(p, { answer: 'later', until: '2020-01-01' })).statusCode).toBe(400)
    expect((await answer(p, { answer: 'later', until: '2999-01-01' })).json().proposal.state).toBe('later')
  })
})

describe('C6 · 거르기', () => {
  it('앱이 거르라고 연 대화만 판정하고, 제안한 대화는 자기 제안을 거르지 못한다', async () => {
    const p = await made(), keep = { id: p.id, verdict: 'keep', reasons: ['맞다'] }
    expect((await screen([keep], writer)).statusCode).toBe(403)
    screens.add(writer)
    try { const r = await screen([keep], writer); expect([r.statusCode, r.body]).toEqual([403, expect.stringContaining('자기 제안')]) } finally { screens.delete(writer) }
    expect((await add({ what: '거르는 대화의 제안', chat: screener })).statusCode).toBe(403)
    expect((await add({ what: '없는 대화', chat: 'c-none' })).statusCode).toBe(403)
    expect((await screen([keep])).json()).toEqual({ saved: 1 })
    expect((await now(p.id)).state).toBe('kept')
  })
  it('하나라도 틀리면 적지 않는다. 거른 제안은 까닭과 함께 남고 되살린다', async () => {
    const p = await made(), q = await made({ what: '둘째' }), drop = { id: p.id, verdict: 'drop', criterion: 2, reasons: ['그 자리에 그런 말이 없다'] }
    for (const bad of [{ id: q.id, verdict: 'drop', reasons: ['x'] }, { id: q.id, verdict: 'merge', reasons: ['x'] }, { id: q.id, verdict: 'merge', into: q.id, reasons: ['x'] }, drop]) expect((await screen([drop, bad])).statusCode).toBe(400)
    expect((await now(p.id)).verdicts).toEqual([])
    expect((await screen([drop, { id: q.id, verdict: 'merge', into: p.id, reasons: ['같다'] }])).statusCode).toBe(200)
    const dropped = await now(p.id)
    expect([dropped.state, dropped.verdicts[0]?.criterion, (await now(q.id)).state]).toEqual(['dropped', 2, 'merged'])
    expect((await answer(dropped, { answer: 'restore' })).json().proposal.state).toBe('kept')
    expect((await screen([drop])).statusCode).toBe(409)
  })
})

describe('C8 · 켠 프로젝트에서만', () => {
  it('켜면 제안하는 대화는 둘, 거르는 대화는 판정 도구를 받는다', async () => {
    const w = await toolsOf(writer), s = await toolsOf(screener)
    expect([w.names, s.names]).toEqual([['proposal_add', 'proposal_list'], ['proposal_list', 'proposal_screen']])
    expect(w.brief).toContain('proposal_add')
    const { chat: _, ...args } = body()
    expect((await call(w.c, 'proposal_add', args)).isError).toBe(false)
    const text = (await call(s.c, 'proposal_list', { waiting: true })).text
    expect(text).toContain('First check: n = 2에서 계산한다')
  })
  it('끄면 도구도 안내도 없고 제안을 받지 않지만 파일은 남는다. 에이전트는 켜지 못한다', async () => {
    const p = await made()
    await turn(false)
    const w = await toolsOf(writer)
    expect([w.names, w.brief.includes('proposal_')]).toEqual([[], false])
    expect(await list()).toEqual({ on: false, proposals: [], broken: [] })
    expect((await add({ what: '꺼진 뒤' })).statusCode).toBe(403)
    expect((await turn(true, AGENT)).statusCode).toBe(403)
    expect((await list()).on).toBe(false)
    expect(fs.existsSync(path.join(dir(), `${p.id}.md`))).toBe(true)
  })
})

describe('C4 · 작업으로 만들기', () => {
  const make = (p: Proposal, more: Record<string, unknown> = {}, headers = {}) => inject('POST', `${R}/tasks`, { title: '경계 항 확인', task: 'n = 2에서 계산한다', slug: 'boundary-task', references: ['workbench/research.yaml'], proposal: { id: p.id, baseHash: p.hash }, ...more }, headers)
  const tasks = async () => (await app.inject({ url: `${R}/tasks` })).json().tasks.length as number
  const chats = async () => (await app.inject({ url: '/api/agent-chats' })).json().chats.length as number

  it('작업은 하나만 생기고 대화는 열리지 않는다. 둘이 서로를 가리킨다', async () => {
    const p = await made(), had = await tasks(), open = await chats()
    const [a, b] = await Promise.all([make(p), make(p)])
    expect(a.statusCode, a.body).toBe(200); expect(b.statusCode, b.body).toBe(200)
    const task = a.json().task
    expect(b.json().task.id).toBe(task.id)
    expect(await tasks()).toBe(had + 1); expect(await chats()).toBe(open)
    expect(task.references).toEqual([p.file, 'workbench/research.yaml'])
    expect(await now(p.id)).toMatchObject({ state: 'task', answers: [{ answer: 'task', task: task.id }] })
  })
  it('답을 적지 못하고 작업만 남았으면 다시 눌러도 그 작업에 잇는다', async () => {
    const p = await made(), file = path.join(dir(), `${p.id}.md`), before = fs.readFileSync(file, 'utf8')
    const first = (await make(p)).json().task.id, had = await tasks()
    fs.writeFileSync(file, before)
    const again = await make(await now(p.id))
    expect(again.json().task.id).toBe(first); expect(await tasks()).toBe(had)
    expect((await now(p.id)).state).toBe('task')
  })
  it('에이전트의 요청 · 바뀐 제안 · 대화를 여는 요청 · 꺼진 프로젝트에서는 만들지 않는다', async () => {
    const p = await made(), had = await tasks()
    expect((await make(p, {}, AGENT)).statusCode).toBe(403)
    expect((await make(p, { proposal: { id: p.id, baseHash: 'old' } })).statusCode).toBe(409)
    expect((await make(p, { start: {} })).statusCode).toBe(400)
    await turn(false)
    expect((await make(p)).statusCode).toBe(403)
    expect(await tasks()).toBe(had)
  })
})

it('독립 검산의 사본에는 제안이 없다: 제안의 근거에 원래 대화의 결과가 적힐 수 있다', async () => {
  await made()
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...a], { cwd: repo, stdio: 'pipe' }).toString().trim()
  git('init', '-q')
  git('add', 'workbench'); git('commit', '-qm', 'x')
  const copy = await checkout(new Workbench(path.join(repo, 'workbench')), git('rev-parse', 'HEAD'))
  expect([fs.existsSync(path.join(copy, 'workbench/research.yaml')), fs.existsSync(path.join(copy, 'workbench/proposals'))]).toEqual([true, false])
})
