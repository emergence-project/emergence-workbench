// 명세 136 고침 (2026-12-25 사용자 「추천대로」): 앱이 새로 만드는 프로젝트는 처음부터 새 보고 양식(task-format: 2)을 켠다. 있는 프로젝트의 파일은 바꾸지 않는다
import fs from 'node:fs'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { createMcpServer } from './mcp.js'
import { app, makeRepo, tmp, useSampleApp } from './testkit.js'
import { Workbench } from './workbench.js'

useSampleApp()

const yamlOf = (dir: string) => path.join(dir, 'workbench/research.yaml')
const read = (f: string) => fs.readFileSync(f, 'utf8')
const register = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/researches', payload })

/** 실제 서버 대신 같은 요청을 시험 앱에 넣는 fetch */
const injectFetch = (async (input: string | URL, init?: RequestInit) => {
  const u = new URL(String(input))
  const res = await app.inject({ method: init?.method === 'POST' ? 'POST' : 'GET', url: u.pathname + u.search, headers: Object.fromEntries(new Headers(init?.headers).entries()), ...(typeof init?.body === 'string' ? { payload: init.body } : {}) })
  return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
}) as typeof fetch

/** 그 프로젝트의 앱 안 대화처럼 도구를 부른다 */
async function chatOf(project: string, chat: string) {
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: injectFetch, chat }).connect(a)
  const client = new Client({ name: 'claude-code', version: '0' })
  await client.connect(b)
  return {
    tools: (await client.listTools()).tools.map((t) => t.name),
    call: async (name: string, args: Record<string, unknown>) => {
      const r = await client.callTool({ name, arguments: { project, ...args } })
      return { text: (r.content as { text: string }[])[0]!.text, isError: r.isError === true }
    },
  }
}

/** 앱이 새 프로젝트를 만드는 길: 「새로 만들기」, workbench/가 없는 폴더(GitHub에서 받은 것 포함)의 등록 */
const ways: [string, () => Promise<{ id: string; dir: string }>][] = [
  ['새로 만들기', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/researches/new', payload: { title: 'Brand New', parent: tmp } })
    expect(r.statusCode, r.body).toBe(200)
    return { id: r.json().id, dir: r.json().path }
  }],
  ['workbench/가 없는 폴더', async () => {
    const dir = makeRepo('plain-folder', false)
    const r = await register({ path: dir, createWorkbench: true })
    expect(r.statusCode, r.body).toBe(200)
    return { id: r.json().id, dir }
  }],
]

describe('새 프로젝트는 처음부터 새 보고 양식을 켠다', () => {
  it.each(ways)('%s: research.yaml에 적고, 첫 보고와 첫 실행 기록이 거절되지 않는다', async (name, make) => {
    const { id, dir } = await make()
    expect(YAML.parse(read(yamlOf(dir)))['task-format']).toBe(2)
    const report = await (await chatOf(id, 'c-report')).call('task_report', { title: 'First task', summary: '결론', claims: { add: [{ statement: '감쇠 시간은 2.1초다', evidence: [] }] } })
    expect(report.isError, `${name}: ${report.text}`).toBe(false)
    // 보고보다 실행 기록이 먼저인 대화도 된다
    const run = await (await chatOf(id, 'c-run')).call('task_run_add', { requestId: 'q1', title: 'First run', cmd: 'python fit.py', result: 'tau = 2.1' })
    expect(run.isError, `${name}: ${run.text}`).toBe(false)
  })
})

describe('있는 프로젝트의 파일은 바꾸지 않는다', () => {
  it('등록하고 열어도 research.yaml은 바이트까지 그대로다. createWorkbench를 보내도 같다', async () => {
    const dir = makeRepo('already-here')
    const before = read(yamlOf(dir))
    expect(before).not.toContain('task-format')
    const { id } = (await register({ path: dir, createWorkbench: true })).json()
    for (const at of ['', '/tasks', '/notes']) expect((await app.inject({ method: 'GET', url: `/api/researches/${id}${at}` })).statusCode, at).toBe(200)
    expect(read(yamlOf(dir))).toBe(before)
  })
  it('research.yaml이 이미 있으면 scaffold도 고치지 않는다', () => {
    const root = path.join(tmp, 'has-yaml/workbench')
    fs.mkdirSync(root, { recursive: true })
    fs.writeFileSync(path.join(root, 'research.yaml'), 'title: Mine\n')
    Workbench.scaffold(root, { title: 'Other' })
    expect(read(path.join(root, 'research.yaml'))).toBe('title: Mine\n')
  })
  it('켜지 않은 프로젝트의 거절은 이 대화에 있는 길만 말한다', async () => {
    const dir = makeRepo('switched-off')
    const { id } = (await register({ path: dir })).json()
    const c = await chatOf(id, 'c-off')
    const r = await c.call('task_report', { title: 'No switch', summary: 'x' })
    expect(r.isError).toBe(true)
    expect(r.text).toContain('task-format: 2')
    const named = [...r.text.matchAll(/\b[a-z]+_[a-z_]+\b/g)].map((m) => m[0])
    expect(named.length).toBeGreaterThan(0)
    for (const t of named) expect(c.tools, t).toContain(t)
  })
})
