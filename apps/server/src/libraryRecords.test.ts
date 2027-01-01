import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { LIBRARY_RID } from '@rw/core'
import type { AgentRunner } from './agentChats.js'
import { buildApp } from './app.js'
import { createMcpServer } from './mcp.js'
import { applyMemoMigration, planMemoMigration } from './conceptMemoMigrate.js'
import { readComments } from './comments.js'

// 지식 라이브러리도 연구 저장소와 같은 기록 장치로 (10/18 결정): 개념노트 기록은 <라이브러리>/.workbench/comments/concept-<id>.md
describe('지식 라이브러리 기록', () => {
  let tmp: string
  let lib: string
  let app: ReturnType<typeof buildApp>
  const url = (rest = '') => `/api/researches/${LIBRARY_RID}/comments${rest}`

  beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-librecords-'))
    lib = path.join(tmp, 'library')
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'concepts', 'planar-graph.md'), '---\ntitle: Planar graph\n---\n\n## Definition\n\nA graph is planar when it can be drawn without crossings.\n')
    fs.writeFileSync(path.join(lib, 'concepts', 'planar-graph.memo.md'), '## 할 일\n\n- [ ] add Kuratowski\n- [x] cite Euler\n\n## To Develop in C#\n\n- dual graph\n- coloring\n')
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'config', 'config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config') })
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('기록 API의 rid 자리에 _library를 넣으면 라이브러리 .workbench/comments/에 쓰고 읽는다', async () => {
    const add = await app.inject({ method: 'POST', url: url('/concept-planar-graph'), payload: { kind: '할 일', title: '개념노트 Planar graph', source: 'concepts/planar-graph.md', text: 'prove the 5-color theorem', quote: 'without crossings' } })
    expect(add.statusCode).toBe(200)
    expect(fs.existsSync(path.join(lib, '.workbench', 'comments', 'concept-planar-graph.md'))).toBe(true)
    const file = (await app.inject({ method: 'GET', url: url('/concept-planar-graph') })).json()
    expect(file.comments).toHaveLength(1)
    expect(file.comments[0]).toMatchObject({ kind: '할 일', quote: 'without crossings', state: '대기' })
    // 인용은 개념노트 본문에서 다시 찾는다 (머리말을 센 파일 줄 번호)
    expect(file.comments[0].line).toBe(7)
    const records = (await app.inject({ method: 'GET', url: `/api/researches/${LIBRARY_RID}/records` })).json()
    // 라이브러리에는 프로젝트가 없어 빈 "project" 묶음을 더하지 않는다
    expect(records.files.map((f: { target: string }) => f.target)).toEqual(['concept-planar-graph'])
  })

  it('다른 컴퓨터의 옛 앱이 옛 자리 workbench/comments/에 쓴 기록도 읽을 때 .workbench/로 옮겨 보인다 (명세 86)', async () => {
    fs.mkdirSync(path.join(lib, 'workbench', 'comments'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'workbench', 'comments', 'concept-old-note.md'), '# 기록 · 개념노트 old-note\n\n## c-20261201-0900 · 메모 · 전체\n\nfrom the old app\n')
    const file = (await app.inject({ method: 'GET', url: url('/concept-old-note') })).json()
    expect(file.comments.map((c: { body: string }) => c.body)).toEqual(['from the old app'])
    expect(fs.existsSync(path.join(lib, '.workbench', 'comments', 'concept-old-note.md'))).toBe(true)
    expect(fs.existsSync(path.join(lib, 'workbench'))).toBe(false)
    fs.rmSync(path.join(lib, '.workbench', 'comments', 'concept-old-note.md'))
  })

  it('연구가 아닌 다른 API에 _library를 넣으면 등록되지 않은 연구로 거절한다', async () => {
    expect((await app.inject({ method: 'GET', url: `/api/researches/${LIBRARY_RID}/notes` })).statusCode).toBe(404)
  })

  it('메모 파일을 카드로 옮긴다: 할 일 · 완료 · 제목 아래 절(제목은 굵게, 제목만 있는 절은 버림), 원래 파일은 휴지통으로', () => {
    const plans = planMemoMigration(lib)
    expect(plans).toHaveLength(1)
    expect(plans[0]!.cards.map((c) => [c.input.kind, c.done, c.input.text])).toEqual([
      ['할 일', false, 'add Kuratowski'],
      ['할 일', true, 'cite Euler'],
      ['메모', false, '**To Develop in C#**\n\n- dual graph\n- coloring'],
    ])
    expect(applyMemoMigration(lib, plans)).toEqual({ files: 1, cards: 3 })
    const file = readComments(path.join(lib, '.workbench'), 'concept-planar-graph')
    expect(file.comments.map((c) => [c.kind, c.state])).toEqual([['할 일', '대기'], ['할 일', '대기'], ['할 일', '끝냄'], ['메모', null]])
    expect(fs.existsSync(path.join(lib, 'concepts', 'planar-graph.memo.md'))).toBe(false)
    expect(fs.existsSync(path.join(lib, '.workbench', 'log'))).toBe(false)
    expect(fs.existsSync(path.join(lib, '.workbench', '.trash', 'concept-memos', 'planar-graph.memo.md'))).toBe(true)
    expect(planMemoMigration(lib)).toEqual([])
  })
})

// 개념노트의 질문 · 지시도 그 기록의 에이전트 대화로 (11/8 14:17 제안 진행): 대화는 _library 묶음, 지시는 개념노트를 고칠 수 있다
describe('지식 라이브러리 기록의 에이전트 대화', () => {
  let tmp: string
  let app: ReturnType<typeof buildApp>
  const seen: { write: string; prompt: string; allowed: boolean }[] = []
  const runner: AgentRunner = async function* (input) {
    const d = await input.canUseTool('mcp__workbench__concept_edit', { id: 'planar-graph', old: 'a', new: 'b' })
    seen.push({ write: input.write, prompt: input.prompt, allowed: d.allow })
    yield { type: 'text', text: '결론: 평면 그래프입니다.' }
    yield { type: 'result', ok: true }
  }
  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-libchats-'))
    const lib = path.join(tmp, 'library')
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'concepts', 'planar-graph.md'), '---\ntitle: Planar graph\n---\n\nA graph is planar when it can be drawn without crossings.\n')
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'config', 'config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner })
    await app.inject({ method: 'PUT', url: '/api/settings/agents', headers: { 'x-rw-screen': '1' }, payload: { instructions: 'instant', questions: 'instant' } })
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('지시는 _library 대화를 열어 개념노트를 고칠 수 있고, 마지막 글을 기록의 답으로 적는다', async () => {
    const url = `/api/researches/${LIBRARY_RID}/comments/concept-planar-graph`
    const id = (await app.inject({ method: 'POST', url, payload: { kind: '지시', title: '개념노트 Planar graph', source: 'concepts/planar-graph.md', text: '정의를 다듬어 줘' } })).json().entry.id as string
    await vi.waitFor(async () => expect((await app.inject({ method: 'GET', url })).json().comments.find((c: { id: string }) => c.id === id).answers).toHaveLength(1))
    const chats = (await app.inject({ method: 'GET', url: `/api/agent-chats?rid=${LIBRARY_RID}` })).json().chats
    expect(chats).toHaveLength(1)
    expect(chats[0]).toMatchObject({ rid: LIBRARY_RID, write: 'notes', record: { target: 'concept-planar-graph', id } })
    expect(seen[0]).toMatchObject({ write: 'notes', allowed: true })
    expect(seen[0]!.prompt).toContain('concept_edit')
  })
})

// 12/2 피드백 「지식 라이브러리 프로젝트」: 지식 화면의 대화가 안내대로 rules · project_status를 _library로 불렀다가 404를 받았다
describe('지식 라이브러리의 에이전트 규칙 · 현황', () => {
  let tmp: string
  let app: ReturnType<typeof buildApp>
  beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-libstatus-'))
    const lib = path.join(tmp, 'library')
    fs.mkdirSync(path.join(lib, 'concepts'), { recursive: true })
    fs.writeFileSync(path.join(lib, 'concepts', 'planar-graph.md'), '---\ntitle: Planar graph\n---\n\nA graph is planar.\n')
    fs.writeFileSync(path.join(lib, 'AGENTS.md'), '# Library rules\n\nKeep one concept per file.\n')
    fs.mkdirSync(path.join(tmp, 'config'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'config', 'config.yaml'), `library: ${lib}\nresearches: []\n`)
    app = buildApp({ configDir: path.join(tmp, 'config') })
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('라이브러리 폴더의 AGENTS.md와 짧은 현황(답할 질문 포함)으로 답한다', async () => {
    await app.inject({ method: 'POST', url: `/api/researches/${LIBRARY_RID}/comments/concept-planar-graph`, payload: { kind: '질문', title: '개념노트 Planar graph', source: 'concepts/planar-graph.md', text: 'Is K5 planar?' } })
    const rules = await app.inject({ method: 'GET', url: `/api/researches/${LIBRARY_RID}/agent-rules` })
    expect(rules.statusCode).toBe(200)
    expect(rules.json()).toMatchObject({ files: [{ file: 'AGENTS.md' }], decisions: [] })
    const status = await app.inject({ method: 'GET', url: `/api/researches/${LIBRARY_RID}/agent-status?view=summary` })
    expect(status.statusCode).toBe(200)
    const md: string = status.json().markdown
    expect(md).toContain('# 지식 라이브러리 (project _library')
    expect(md).toContain('답할 질문 1')
    expect(md).toContain('Is K5 planar?')
    expect(md).not.toContain(tmp)
  })

  // The status said the library has no tasks, while the task routes accept _library and block hand-offs create tasks there
  it('현황은 라이브러리의 작업 도구를 알리고, 끝나지 않은 작업을 「지금 할 것」에 센다', async () => {
    const read = async (): Promise<string> => (await app.inject({ method: 'GET', url: `/api/researches/${LIBRARY_RID}/agent-status?view=summary` })).json().markdown
    const before = await read()
    expect(before).not.toMatch(/맡긴 일|작업 · 흐름이 없다/)
    expect(before).toContain('작업: task_list · task_read · task_report (project _library)')
    expect(before).toContain('진행 중 작업 0 · 사용자가 판단할 작업 0')
    const made = await app.inject({ method: 'POST', url: `/api/researches/${LIBRARY_RID}/tasks`, payload: { title: 'Tidy planar graph', task: 'Check the definition', endCondition: 'Matches the textbook' } })
    expect(made.statusCode, made.body).toBe(200)
    const [, working, judging] = /진행 중 작업 (\d+) · 사용자가 판단할 작업 (\d+)/.exec(await read())!
    expect(Number(working) + Number(judging)).toBe(1)
  })

  /** 시험 앱에 붙은 앱 MCP */
  const mcpClient = async (): Promise<Client> => {
    const f = (async (input: string | URL, init?: RequestInit) => {
      const u = new URL(String(input))
      const res = await app.inject({ method: (init?.method ?? 'GET') as 'GET' | 'POST', url: u.pathname + u.search, ...(init?.body && { payload: JSON.parse(String(init.body)) }) })
      return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const [a, b] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: f }).connect(a)
    const client = new Client({ name: 'test', version: '0' })
    await client.connect(b)
    return client
  }

  // 12/28 피드백: #/r/_library/…는 열리는 화면이 없다. 프로젝트 작업의 주소는 mcpTasks2.test.ts가 지킨다
  it('라이브러리 작업의 답에는 앱 주소가 없다', async () => {
    const client = await mcpClient()
    const call = async (name: string, args: object) => (await client.callTool({ name, arguments: { project: LIBRARY_RID, ...args } }) as { content: { text: string }[] }).content[0]!.text
    const added = await call('task_add', { title: 'Library task', task: 'Check', endCondition: 'Equal' })
    const id = /Added task (\S+) /.exec(added)?.[1]
    expect(id, added).toBeTruthy()
    expect(added).not.toContain('#/r/')
    const read = await call('task_read', { id })
    expect(JSON.parse(read)).toMatchObject({ id })
    expect(read).not.toContain('#/r/')
  })

  // 12/23 피드백: 라이브러리 대화가 안내대로 journal_add를 부르면 「등록되지 않은 프로젝트」(404)로 거절됐다
  it('journal_add는 _library의 일지를 라이브러리 .workbench/log/에 쓰고, 모르는 프로젝트는 그대로 거절한다', async () => {
    const client = await mcpClient()
    const add = async (project: string) => JSON.stringify((await client.callTool({ name: 'journal_add', arguments: { project, text: 'concepts/planar-graph.md를 다듬음' } })).content)
    expect(await add(LIBRARY_RID)).toContain('Added to the journal')
    expect(await add('ghost')).toContain('404')
    const lib = path.join(tmp, 'library')
    const [file, ...rest] = fs.readdirSync(path.join(lib, '.workbench', 'log'))
    expect(rest).toEqual([])
    expect(fs.readFileSync(path.join(lib, '.workbench', 'log', file!), 'utf8')).toContain('concepts/planar-graph.md를 다듬음')
    expect(fs.existsSync(path.join(lib, 'workbench'))).toBe(false)
    const { entries } = (await app.inject({ method: 'GET', url: `/api/researches/${LIBRARY_RID}/journal` })).json()
    expect(entries).toMatchObject([{ kind: 'memo', text: 'concepts/planar-graph.md를 다듬음' }])
  })
})
