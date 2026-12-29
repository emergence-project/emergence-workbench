// 에이전트가 만드는 형식 (명세 163 PR 2): 앱과 프로젝트에서 고른 것이 output_add의 설명에 그 프로젝트의 값으로 들어간다. 실제 모델은 돌리지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { DEFAULT_UI } from '@rw/core'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentRunner } from './agentChats.js'
import { buildApp } from './app.js'
import { madeNote } from './madeNote.js'
import { createMcpServer } from './mcp.js'
import { fixture } from './testkit.js'

type Make = (appChat?: string, central?: boolean, chat?: string) => McpServer
const got: { make?: Make } = {}
vi.mock('./agentMcpHttp.js', async (orig) => {
  const real = await orig<typeof import('./agentMcpHttp.js')>()
  return { ...real, registerChatMcp: (app: Parameters<typeof real.registerChatMcp>[0], make: Make) => { got.make = make; return real.registerChatMcp(app, make) } }
})
const describeAdd = async (server: McpServer) => {
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const c = new Client({ name: 'claude-code', version: '0' })
  await c.connect(b)
  return (await c.listTools()).tools.find((x) => x.name === 'output_add')!.description!
}

describe('만드는 형식의 문장', () => {
  it('모두 맡겼으면 없고, 고른 것만 따르는 차례와 함께 적는다', () => {
    expect(madeNote(DEFAULT_UI, [{ id: 'p' }])).toBeUndefined()
    const s = madeNote({ ...DEFAULT_UI, makeTable: 'csv', makeSlides: 'tex' }, [{ id: 'p' }])!
    expect(s).toContain('table: csv, slides: tex (beamer).')
    expect(s).toMatch(/asks for in this conversation comes first, then this repository's guidance, then these/)
    expect(s).not.toMatch(/report|figure|also hand over the source/)
  })
  it('pdf · png는 원본도 건네라고 하고, tikz가 아닌 그림은 tikz 규칙을 대신한다', () => {
    const of = (makeFigure: 'png' | 'tikz' | 'svg') => madeNote({ ...DEFAULT_UI, makeFigure }, [{ id: 'p' }])!
    expect(of('png')).toMatch(/also hand over the source.*replaces the rule/)
    expect(of('svg')).toContain('replaces the rule'); expect(of('svg')).not.toContain('also hand over the source')
    expect(of('tikz')).not.toMatch(/replaces|also hand over/)
  })
  it('프로젝트의 「맡김」은 앱의 값을 거두고, 여러 프로젝트의 대화에는 다른 값을 따로 적는다', () => {
    const app = { ...DEFAULT_UI, makeTable: 'csv' as const }
    expect(madeNote(app, [{ id: 'p', formats: { table: 'agent' } }])).toBeUndefined()
    expect(madeNote(app, [{ id: 'p' }, { id: 'q', formats: { table: 'tsv' } }, { id: 'r' }])).toMatch(/table: csv\..*In project q instead: table: tsv\.$/)
  })
})

describe('대화가 받는 형식', () => {
  let tmp: string, app: ReturnType<typeof buildApp>
  const runner: AgentRunner = async function* () { yield { type: 'result', ok: true } }
  const yaml = (rid: string) => path.join(tmp, rid, 'workbench/research.yaml')
  const chat = async (rid: string) => (await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid, text: '해 줘', write: 'notes' } })).json().chat.id as string
  const inChat = async (id: string) => describeAdd(got.make!(undefined, undefined, id))
  const info = async (rid: string, outputFormats: Record<string, string | null>) => {
    const { hash } = (await app.inject({ method: 'GET', url: `/api/researches/${rid}/project` })).json()
    return app.inject({ method: 'PATCH', url: `/api/researches/${rid}/info`, payload: { outputFormats, baseHash: hash } })
  }
  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-made-'))
    for (const rid of ['alpha', 'beta']) {
      fs.cpSync(fixture, path.join(tmp, rid), { recursive: true, filter: (src) => !src.includes('.build') })
      fs.mkdirSync(path.join(tmp, rid, '.git'), { recursive: true })
    }
    app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentCommits: false })
    for (const rid of ['alpha', 'beta']) expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: path.join(tmp, rid) } })).statusCode).toBe(200)
  })
  afterAll(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('프로젝트의 값이 앱의 값보다 먼저이고, 「앱 설정을 따름」으로 되돌리면 research.yaml이 처음과 같다', async () => {
    const a = await chat('alpha'), b = await chat('beta'), before = fs.readFileSync(yaml('alpha'), 'utf8')
    const plain = await inChat(a)
    expect(plain).not.toContain('Formats the user chose')
    expect(plain).toBe(await describeAdd(createMcpServer({ baseUrl: 'http://127.0.0.1:1' })))
    expect((await app.inject({ method: 'PUT', url: '/api/settings', payload: { ui: { makeTable: 'csv' } } })).json().ui.makeTable).toBe('csv')
    expect((await info('alpha', { table: 'tsv' })).statusCode).toBe(200)
    expect(fs.readFileSync(yaml('alpha'), 'utf8')).toMatch(/output-formats:\n {2}table: tsv/)
    expect((await app.inject({ method: 'GET', url: '/api/researches/alpha' })).json().research.outputFormats).toEqual({ table: 'tsv' })
    expect(await inChat(a)).toContain('table: tsv.')
    expect(await inChat(b)).toContain('table: csv.')
    expect((await app.inject({ method: 'GET', url: '/api/settings/made-note' })).json().note).toMatch(/table: csv\..*In project alpha instead: table: tsv\./)
    expect((await info('alpha', { table: null })).statusCode).toBe(200)
    expect(fs.readFileSync(yaml('alpha'), 'utf8')).toBe(before)
    expect(await inChat(a)).toContain('table: csv.')
  })
  it('모르는 값은 받지 않고, 파일에 있는 모르는 칸은 읽지 않되 남긴다', async () => {
    expect((await info('beta', { table: 'xlsx' })).statusCode).toBe(400)
    fs.appendFileSync(yaml('beta'), '\noutput-formats:\n  table: xlsx\n  poster: tex # 다음 버전의 칸\n')
    expect((await app.inject({ method: 'GET', url: '/api/researches/beta' })).json().research.outputFormats).toBeUndefined()
    expect((await info('beta', { report: 'tex', table: null })).statusCode).toBe(200)
    const text = fs.readFileSync(yaml('beta'), 'utf8')
    expect(text).toContain('poster: tex # 다음 버전의 칸'); expect(text).toContain('report: tex'); expect(text).not.toContain('xlsx')
  })
})
