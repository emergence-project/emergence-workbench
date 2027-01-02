// 명세 106 PR 2 (C8 · C11): 형식 2 작업의 MCP 도구. task_read가 지금 대화의 작업 · 사용자 의견 · 실행 기록을 돌려주고,
// 앱 안 연구 대화의 목록에는 task_add가 없으며, 보고와 실행 기록의 도구 표시가 다르다.
import fs from 'node:fs'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { beforeEach, describe, expect, it } from 'vitest'
import { createMcpServer, INSTRUCTIONS } from './mcp.js'
import { tasksDoc } from './mcpRuleDocs.js'
import { isResearchWrite } from './mcpToolKinds.js'
import { setOutsidePerms } from './outsideAccess.js'
import { gitTest, syncRepo } from './gitSyncTestkit.js'
import { app, repo, tmp, useSampleApp } from './testkit.js'

useSampleApp()

const project = 'sample-research'
const dir = () => path.join(repo, 'workbench/tasks')
const yaml = () => path.join(repo, 'workbench/research.yaml')
let research = ''
beforeEach(() => {
  research ||= fs.readFileSync(yaml(), 'utf8')
  fs.rmSync(dir(), { recursive: true, force: true }); fs.mkdirSync(dir(), { recursive: true })
  fs.writeFileSync(yaml(), `${research.trimEnd()}\ntask-format: 2\n`)
})

/** 실제 서버 대신 같은 요청을 시험 앱에 넣는 fetch (머리줄 · 본문 포함) */
const injectFetch = (async (input: string | URL, init?: RequestInit) => {
  const u = new URL(String(input))
  const res = await app.inject({ method: init?.method === 'POST' ? 'POST' : 'GET', url: u.pathname + u.search, headers: Object.fromEntries(new Headers(init?.headers).entries()), ...(typeof init?.body === 'string' ? { payload: init.body } : {}) })
  return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
}) as typeof fetch

async function connect(opts: Parameters<typeof createMcpServer>[0] = {}): Promise<Client> {
  if (opts.outside) setOutsidePerms(path.join(tmp, 'config'), 'anthropic', { write: true }) // 처음 접속하는 회사는 읽기만 한다 (명세 195)
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: injectFetch, ...opts }).connect(a)
  const client = new Client({ name: 'claude-code', version: '0' })
  await client.connect(b)
  return client
}
const call = async (c: Client, name: string, args: Record<string, unknown>) => {
  const r = await c.callTool({ name, arguments: { project, ...args } })
  return { text: (r.content as { type: string; text: string }[])[0]!.text, isError: r.isError === true }
}
const taskFile = (id: string) => path.join(dir(), `${id}.md`)

describe('C8 · task_read와 도구 목록', () => {
  it('앱 안 연구 대화: id 없는 task_read가 지금 대화의 작업, 5절 의견, 주장별 의견, 실행 기록을 돌려준다', async () => {
    const c = await connect({ chat: 'c-live' })
    expect(JSON.parse((await call(c, 'task_read', {})).text)).toMatchObject({ task: null })
    const made = await call(c, 'task_report', { title: 'Live task', summary: '결론', claims: { add: [{ statement: '지수가 0.23이다', evidence: [{ kind: 'run', ref: 'R1' }] }] } })
    expect(made.text).toMatch(/Reported on \S+\. New claims: C-01\. reportHash: /)
    const id = /Reported on (\S+)\./.exec(made.text)![1]!
    expect((await call(c, 'task_run_add', { requestId: 'q1', cmd: 'python run.py', result: 'eta = 0.23' })).text).toContain(`Recorded run R1 on ${id}`)
    expect((await call(c, 'task_run_add', { requestId: 'q1', cmd: 'python run.py', result: 'eta = 0.23' })).text).toContain('Already recorded run R1')
    expect(JSON.parse((await call(c, 'task_read', {})).text).attempts).toBeUndefined()
    expect((await call(c, 'task_attempt_start', { requestId: 'a1', title: '첫 격자', method: '격자', why: '기준', expect: '0.2 근처' })).text).toContain(`Started attempt A1 on ${id}`)
    expect((await call(c, 'task_attempt_end', { requestId: 'a2', of: 'A1', outcome: 'support', result: '0.23', runs: ['R1'] })).text).toContain('Recorded the end of attempt A1')
    expect((await call(c, 'task_attempt_end', { requestId: 'a3', of: 'A1', outcome: 'against', result: '0.3' })).isError).toBe(true)
    expect(JSON.parse((await call(c, 'task_read', {})).text).attempts.attempts).toMatchObject([{ id: 'A1', start: { chat: 'c-live' }, end: { runs: ['R1'] } }])
    // 사용자가 앱에서 한 일을 흉내 낸다 (5절 의견 · 의견 보내기): 쓰는 길은 명세 107
    fs.writeFileSync(taskFile(id), `${fs.readFileSync(taskFile(id), 'utf8').replace('    statement: 지수가 0.23이다', '    statement: 지수가 0.23이다\n    verdict: send-back\n    reason: 오차를 적어 주세요\n    judged-at: 2026-12-18 12:10\n    sent-at: 2026-12-18 12:11').trimEnd()}\n\n오차 막대를 넣어 주세요.\n`)
    const t = JSON.parse((await call(c, 'task_read', {})).text)
    expect(t).toMatchObject({ id, format: 2, v2: { chat: 'c-live', sections: { summary: '결론', opinion: '오차 막대를 넣어 주세요.' }, claims: [{ id: 'C-01', verdict: 'send-back', reason: '오차를 적어 주세요' }], status: { top: 'agent', note: 'rereport' } } })
    expect(t.runs.runs).toMatchObject([{ id: 'R1', cmd: 'python run.py', result: 'eta = 0.23', chat: 'c-live', agent: 'claude-code' }])
    expect(typeof t.v2.reportHash).toBe('string')
    // 다른 대화는 제 작업이 없다. id로는 읽는다
    const other = await connect({ chat: 'c-other' })
    expect(JSON.parse((await call(other, 'task_read', {})).text).task).toBeNull()
    expect(JSON.parse((await call(other, 'task_read', { id })).text).id).toBe(id)
    // 재보고: 읽은 reportHash로 주장을 고치면 판정 대기로 돌아간다
    expect((await call(c, 'task_report', { baseHash: t.v2.reportHash, claims: { update: [{ id: 'C-01', statement: '지수가 0.23±0.01이다' }] } })).isError).toBe(false)
    expect(JSON.parse((await call(c, 'task_read', {})).text).v2.claims[0]).toMatchObject({ statement: '지수가 0.23±0.01이다', history: [{ verdict: 'send-back', by: 'rereport' }] })
  })

  it('앱 밖 에이전트: id 없는 task_read는 id를 달라고 하고, task_report는 title로 새 작업을 만들며 chat을 적지 않는다', async () => {
    const c = await connect({ outside: true })
    expect((await call(c, 'task_read', {})).isError).toBe(true)
    const made = await call(c, 'task_report', { title: 'Outside task', summary: '결론' })
    const id = /Reported on (\S+)\./.exec(made.text)![1]!
    expect(fs.readFileSync(taskFile(id), 'utf8')).not.toMatch(/^chat:/m)
    expect((await call(c, 'task_run_add', { requestId: 'q', cmd: 'make', result: 'ok' })).isError).toBe(true)
    expect((await call(c, 'task_run_add', { taskId: id, requestId: 'q', cmd: 'make', result: 'ok' })).text).toContain('Recorded run R1')
    const listed = JSON.parse((await call(c, 'task_list', {})).text)
    expect(listed.tasks).toMatchObject([{ id, format: 2, status: { top: 'agent' } }])
    expect(listed.tasks[0].state).toBeUndefined()
  })

  it('도구로 보낸 level · kind · no-criterion이 파일에 남고, 틀린 값과 model은 거절한다. 앱 안 대화는 taskId를 넘겨도 대화가 적힌다', async () => {
    const c = await connect({ chat: 'c-fields' })
    const made = await call(c, 'task_report', { title: 'Fields', claims: { add: [{ statement: '문헌과 같다', evidence: [{ kind: 'lit', ref: 'paper-a', level: 'abstract' }] }] } })
    expect(made.isError, made.text).toBe(false)
    const id = fs.readdirSync(dir()).find((f) => f.endsWith('.md'))!.replace(/\.md$/, '')
    expect(fs.readFileSync(taskFile(id), 'utf8')).toContain('level: abstract')
    expect((await call(c, 'task_report', { claims: { add: [{ statement: 's', evidence: [{ kind: 'run', ref: 'R1', level: 'full' }] }] } })).isError).toBe(true)
    expect((await call(c, 'task_report', { claims: { add: [{ statement: 's', evidence: [{ kind: 'lit', level: 'partial' }] }] } })).isError).toBe(true)
    const run = { cmd: 'lake build', result: 'ok' }
    expect((await call(c, 'task_run_add', { ...run, requestId: 'r1', kind: 'formal' })).text).toContain('Recorded run R1')
    expect((await call(c, 'task_run_add', { ...run, requestId: 'r2', kind: 'review' })).isError).toBe(true)
    expect((await call(c, 'task_run_add', { ...run, requestId: 'r3', model: 'some-model' })).isError).toBe(true)
    const none = await call(c, 'task_run_add', { ...run, requestId: 'r4', taskId: id, checks: { taskId: id, runId: 'R1', result: 'match' } })
    expect(none.isError).toBe(true)
    expect(none.text).toContain('criterion')
    expect((await call(c, 'task_run_add', { ...run, requestId: 'r5', taskId: id, checks: { taskId: id, runId: 'R1', result: 'no-criterion', diff: '같은 출력' } })).text).toContain('Recorded run R2')
    const finding = { method: 'symbolic', result: 'holds', assumes: ['x > 0'], tool: 'SymPy' }
    expect((await call(c, 'task_run_add', { ...run, requestId: 'r6', finding })).text).toContain('Recorded run R3')
    expect((await call(c, 'task_run_add', { ...run, requestId: 'r7', finding: { ...finding, assumes: undefined } })).text).toContain('assumes')
    const lines = fs.readFileSync(path.join(dir(), `${id}.runs.jsonl`), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>)
    expect(lines).toHaveLength(3)
    expect(lines[2]).toMatchObject({ id: 'R3', finding })
    expect(lines[0]).toMatchObject({ id: 'R1', kind: 'formal', chat: 'c-fields' })
    expect(lines[1]).toMatchObject({ id: 'R2', chat: 'c-fields', checks: { result: 'no-criterion', diff: '같은 출력' } })
  })

  it('task_report는 판정 · 지문 · 상태 같은 모르는 칸을 조용히 버리지 않고 거절한다', async () => {
    const c = await connect({ chat: 'c-strict' })
    await call(c, 'task_report', { title: 'Strict', claims: { add: [{ statement: '주장', evidence: [] }] } })
    const before = fs.readdirSync(dir()).map((f) => fs.readFileSync(path.join(dir(), f), 'utf8'))
    for (const args of [{ state: 'done' }, { closed: { kind: 'done' } }, { planBy: 'user' }, { opinion: '좋다' }, { claims: { update: [{ id: 'C-01', verdict: 'approve' }] } }, { claims: { add: [{ statement: 's', evidence: [], mark: {} }] } }, { claims: { add: [{ statement: 's', evidence: [], from: { chat: 'x' } }] } }]) {
      expect((await call(c, 'task_report', args)).isError, JSON.stringify(args)).toBe(true)
    }
    expect((await call(c, 'task_report', { conclusion: '옛 칸', summary: 'x' })).text).toContain('format 2 report')
    expect(fs.readdirSync(dir()).map((f) => fs.readFileSync(path.join(dir(), f), 'utf8'))).toEqual(before)
  })

  it('옛 형식 작업은 kind가 있는 보고를 지금처럼 받는다', async () => {
    fs.writeFileSync(yaml(), research)
    const c = await connect({ outside: true })
    const added = await call(c, 'task_add', { title: 'Old path', task: 'Check eq 3', endCondition: 'Equal to eq 2' })
    const id = /Added task (\S+) /.exec(added.text)![1]!
    const hash = JSON.parse((await call(c, 'task_read', { id })).text).hash
    expect((await call(c, 'task_report', { id, baseHash: hash, kind: 'result', conclusion: '같다', endCheck: 'pass', summary: '요약', evidence: '근거', issues: [{ text: '남은 것' }], next: [{ task: '다음' }] })).text).toContain('The task is now result')
    expect((await call(c, 'task_report', { title: 'No switch', summary: 'x' })).text).toContain('task-format: 2')
  })

  // 주소가 없어 에이전트가 기록 화면을 「작업 목록」이라고 안내했다. 주소의 모양은 apps/web/src/router.test.ts가 같은 글로 지킨다
  it('작업 도구의 답에 그 작업 문서의 앱 주소가 있다 (새 형식 · 옛 형식 · 읽기 전용)', async () => {
    const c = await connect({ outside: true })
    const screen = (id: string) => `#/r/${project}/k/${id}`
    const read = async (id: string) => JSON.parse((await call(c, 'task_read', { id })).text)
    const made = await call(c, 'task_report', { title: 'Linked task', summary: '결론' })
    const id = /Reported on (\S+)\./.exec(made.text)![1]!
    expect(made.text.endsWith(` ${screen(id)}`), made.text).toBe(true)
    expect((await read(id)).screen).toBe(screen(id))
    fs.writeFileSync(taskFile('2026-12-01-unknown'), '---\nformat: 9\ntitle: x\n---\n')
    expect(await read('2026-12-01-unknown')).toMatchObject({ readOnly: {}, screen: screen('2026-12-01-unknown') })
    fs.writeFileSync(yaml(), research)
    const added = await call(c, 'task_add', { title: 'Old linked', task: 'Check', endCondition: 'Equal' })
    const old = /Added task (\S+) /.exec(added.text)![1]!
    expect(added.text.endsWith(` ${screen(old)}`), added.text).toBe(true)
    const { hash, screen: at } = await read(old)
    expect(at).toBe(screen(old))
    const reported = await call(c, 'task_report', { id: old, baseHash: hash, kind: 'result', conclusion: '같다', endCheck: 'pass', summary: '요약', evidence: '근거' })
    expect(reported.text.endsWith(` ${screen(old)}`), reported.text).toBe(true)
  })

  it('저장소가 기본 브랜치가 아니면 보고가 어느 브랜치에 적혔는지 알린다 (두 형식 모두)', async () => {
    const { mine } = syncRepo(tmp, 'report-branch')
    const added = await app.inject({ method: 'POST', url: '/api/researches', payload: { path: mine } })
    expect(added.statusCode, added.body).toBe(200)
    const c = await connect({ outside: true })
    const file = path.join(mine, 'workbench/research.yaml')
    const old = fs.readFileSync(file, 'utf8')
    const report = async (title: string) => {
      fs.writeFileSync(file, `${old.trimEnd()}\ntask-format: 2\n`)
      const v2 = await call(c, 'task_report', { project: 'report-branch', title, summary: '결론' })
      fs.writeFileSync(file, old)
      const id = /Added task (\S+) /.exec((await call(c, 'task_add', { project: 'report-branch', title: `${title} old`, task: 'Check', endCondition: 'Equal' })).text)![1]!
      const { hash } = JSON.parse((await call(c, 'task_read', { project: 'report-branch', id })).text)
      const v1 = await call(c, 'task_report', { project: 'report-branch', id, baseHash: hash, kind: 'result', conclusion: '같다', endCheck: 'pass', summary: '요약', evidence: '근거' })
      expect([v2.isError, v1.isError], `${v2.text}\n${v1.text}`).toEqual([false, false])
      return [v2.text, v1.text]
    }
    for (const x of await report('Before')) expect(x).not.toContain('written on')
    gitTest(mine, 'switch', '-q', '-c', 'claude/code-work')
    for (const x of await report('After')) expect(x).toContain('written on branch claude/code-work, not main')
  })

  it('앱 안 연구 대화의 목록에는 task_add가 없다. 앱 밖 입구에는 인계용으로 남는다', async () => {
    const names = async (opts: Parameters<typeof createMcpServer>[0]) => (await (await connect(opts)).listTools()).tools.map((t) => t.name)
    const chat = await names({ chat: 'c-1' })
    expect(chat).not.toContain('task_add')
    for (const name of ['task_read', 'task_report', 'task_run_add', 'task_checkpoint', 'task_list']) expect(chat).toContain(name)
    expect(await names({ outside: true })).toContain('task_add')
    expect(await names({})).toContain('task_add')
    // 앱 고치기 · 중앙 대화는 연구 쓰기 도구가 모두 없다
    for (const opts of [{ appChat: 'a-1' }, { central: true }]) {
      const hidden = await names(opts)
      for (const name of ['task_add', 'task_report', 'task_run_add']) expect(hidden).not.toContain(name)
    }
  })

  // The guide named task_add on a connection where mcpTasks.ts turns it off: the agent called a tool that is not in its list
  it('연결 안내가 적은 작업 도구는 그 연결에서 켜져 있다: 앱 안 연구 대화는 task_add 대신 task_report의 next를 안내받는다', async () => {
    const TASK_TOOLS = ['task_add', 'task_report', 'task_run_add', 'task_checkpoint', 'task_read', 'task_list']
    for (const opts of [{}, { outside: true }, { chat: 'c-1' }] satisfies Parameters<typeof createMcpServer>[0][]) {
      const c = await connect(opts)
      const names = new Set((await c.listTools()).tools.map((t) => t.name))
      const guide = c.getInstructions() ?? ''
      const named = TASK_TOOLS.filter((n) => new RegExp(`\\b${n}\\b`).test(guide))
      expect(named.length, JSON.stringify(opts)).toBeGreaterThan(3)
      for (const n of named) expect(names, `${JSON.stringify(opts)} ${n}`).toContain(n)
    }
    const chat = (await connect({ chat: 'c-1' })).getInstructions() ?? ''
    expect(chat).toContain('next of task_report')
    expect((await connect({})).getInstructions()).toContain('new work: task_add')
  })

  // An agent-made format 2 task waits for the user to confirm section 1, but its legacy state is "result": the reply said the new task was already reported
  it('형식 2 저장소의 task_add 답은 새 작업을 result로 말하지 않고, 사용자가 1절을 확인한다고 알린다', async () => {
    const c = await connect({ outside: true })
    const added = await call(c, 'task_add', { title: 'Handoff', task: 'Check eq 3' })
    expect(added.isError, added.text).toBe(false)
    expect(added.text).toMatch(/^Added task \S+ \(workbench\/tasks\/.+\.md, format 2: the user confirms section 1 first\)\. Hash: /)
    expect(added.text).not.toContain('result')
    const id = /Added task (\S+) /.exec(added.text)![1]!
    expect(JSON.parse((await call(c, 'task_read', { id })).text)).toMatchObject({ format: 2, v2: { status: { top: 'confirm' } } })
    const tools = (await c.listTools()).tools
    expect(tools.find((t) => t.name === 'task_add')!.description).toContain('no kind proposal')
  })

  it('도구 표시를 나눈다: 보고는 덮어씀(destructive), 실행 기록은 덧붙임. 둘 다 연구 쓰기다', async () => {
    const { tools } = await (await connect({ chat: 'c-1' })).listTools()
    const hints = (name: string) => tools.find((t) => t.name === name)!.annotations
    expect(hints('task_report')).toMatchObject({ readOnlyHint: false, destructiveHint: true, idempotentHint: false })
    expect(hints('task_run_add')).toMatchObject({ readOnlyHint: false, destructiveHint: false, idempotentHint: true })
    expect(hints('task_read')).toMatchObject({ readOnlyHint: true })
    expect(isResearchWrite('task_report')).toBe(true)
    expect(isResearchWrite('task_run_add')).toBe(true)
    expect(isResearchWrite('task_read')).toBe(false)
  })
})

describe('C11 · 도구 설명과 작업 규칙 글', () => {
  it('task_report · task_run_add의 설명에 보고의 규칙과 「제목이 한국어면 slug」가 있다', async () => {
    const { tools } = await (await connect({ chat: 'c-1' })).listTools()
    const report = tools.find((t) => t.name === 'task_report')!.description!
    for (const part of ['only the fields you send change', 'replaces the whole body of its section', 'claims.add', 'claims.update', 'run (ref = run id', 'lit (', 'reason (', 'user (', 'negative', 'near', 'rests', 'ccepted until the user confirms it','section 5', 'closed', 'baseHash', 'userChanged', 'if the title is Korean also pass slug', 'rules part: "tasks"', 'becomes a suggestion']) expect(report, part).toContain(part)
    const run = tools.find((t) => t.name === 'task_run_add')!.description!
    for (const part of ['append-only', 'requestId', 'supersedes', 'checks', '40-character commit', '1,000 characters', '16 KiB', 'slug when the title is Korean', 'Literature searches are not runs']) expect(run, part).toContain(part)
    expect(tools.find((t) => t.name === 'task_read')!.description).toMatch(/opinion[^]*editedAt/)
  })

  it('연결 안내에 형식 2의 길이 한 줄 있다', () => {
    expect(INSTRUCTIONS).toContain('Format 2 tasks')
    expect(INSTRUCTIONS).toContain('task_run_add')
    expect(INSTRUCTIONS).toContain('If the title is Korean, pass slug.')
  })

  it('작업 규칙 글(rules part: tasks)에 본문 규칙이 있다: 종류별 과정 · 검색 기록 · 버린 근거 · 주제 탐색 · slug', () => {
    const doc = tasksDoc()
    for (const part of ['## 5. 형식 2 작업', '정의 · 가정 · 기호', '#print axioms', '검색 기록', '확인 수준(원문 확인 / 초록만)', '버린 근거: 까닭', '주제 탐색', '검색 범위 안에서 …는 없다', '제목이 한국어면 `slug`', '`supersedes`', '`requestId`', '앱은 절 안의 모양을 검사하지 않는다']) expect(doc, part).toContain(part)
  })
})
