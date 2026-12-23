import fs from 'node:fs'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'
import { BRIEF_MAX } from '@rw/core/plugins/flow'
import { createMcpServer } from './mcp.js'
import { problemWriter } from './problemWriter.testkit.js'
import { app, fixture, R, repo, useSampleApp } from './testkit.js'

useSampleApp()

/** 실제 서버 대신 테스트 앱에: MCP가 붙인 머리(x-rw-agent)도 그대로 넘긴다 */
const inject = (async (input: string | URL, init?: RequestInit) => {
  const u = new URL(String(input))
  const headers = Object.fromEntries(Object.entries(init?.headers ?? {}).filter(([k]) => k.startsWith('x-rw-')))
  const res = await app.inject({ method: init?.method === 'POST' ? 'POST' : init?.method === 'PATCH' ? 'PATCH' : 'GET', url: u.pathname + u.search, headers, ...(init?.body && { payload: JSON.parse(String(init.body)) }) })
  return new Response(res.body, { status: res.statusCode, headers: { 'content-type': 'application/json' } })
}) as typeof fetch

async function connect(name: string): Promise<Client> {
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer({ baseUrl: 'http://127.0.0.1:1', fetch: inject, account: '' }).connect(a)
  const client = new Client({ name, version: '0' })
  await client.connect(b)
  return client
}
type Result = Awaited<ReturnType<Client['callTool']>>
const textOf = (r: Result) => (r.content as { type: string; text: string }[])[0]!.text
const rid = R.split('/').pop()!
const P = `${R}/problems`
const WRITES = ['problem_propose', 'problem_prepare', 'claim_add', 'attempt_add', 'attempt_start', 'attempt_report', 'attempt_record', 'attempt_verdict', 'direction_report', 'problem_exception']
/** 폴더 안 모든 파일의 글 */
const filesIn = (dir: string): Record<string, string> => Object.fromEntries(fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort().map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]))

describe('MCP: 옛 흐름은 읽기만 한다 (명세 113 C5)', () => {
  it('쓰기 도구 열은 목록에 없고 읽기 넷은 남아 있다', async () => {
    const claude = await connect('claude-code'), names = (await claude.listTools()).tools.map((x) => x.name)
    expect(names.filter((n) => WRITES.includes(n))).toEqual([])
    expect(names).toEqual(expect.arrayContaining(['problems', 'problem_brief', 'problem_read', 'problem_exceptions']))
    expect(claude.getInstructions()).toContain('read-only')
    for (const n of WRITES) expect(claude.getInstructions()).not.toMatch(new RegExp(`\\b${n}\\b`))
  })

  it('읽기 도구는 흐름 · 이어받기 · 시도 · 예외를 그대로 준다', async () => {
    const w = problemWriter(repo), write = async (url: string, payload: object, agent?: string) => { const r = await w.inject({ method: 'POST', url, payload, ...(agent && { headers: { 'x-rw-agent': agent } }) }); expect(r.statusCode, r.body).toBe(200); return r.json() }
    const { problem: p } = await write(P, { question: 'Is the magnon gap closed by the DM term?', if_yes: 'It closes.', if_no: 'It stays open.', reader: 'Spin-wave people' })
    await write(`${P}/${p.id}/open`, { baseHash: p.hash })
    await write(`${P}/${p.id}/claims`, { statement: 'The lowest band stays at zero at Gamma.', side: 'for_yes' }, 'claude-code')
    await write(`${P}/${p.id}/attempts`, { attempts: [{ method: 'Mean field on 24x24', claim: '1' }] }, 'claude-code')
    await write(`${R}/problem-exceptions`, { kind: 'other', what: 'The rule did not fit.', problem: p.id }, 'claude-code')
    const claude = await connect('claude-code'), tool = async (name: string, args: object = {}) => textOf(await claude.callTool({ name, arguments: { project: rid, ...args } }))
    expect(JSON.parse(await tool('problems')).problems.find((x: { id: string }) => x.id === p.id)).toMatchObject({ state: 'open' })
    const brief = await tool('problem_brief', { problem: p.id })
    expect(brief).toContain('The lowest band stays at zero')
    expect(Buffer.byteLength(brief, 'utf8')).toBeLessThanOrEqual(BRIEF_MAX)
    for (const n of WRITES) expect(brief).not.toMatch(new RegExp(`\\b${n}\\b`))
    expect(JSON.parse(await tool('problem_read', { problem: p.id, attempt: 'a' }))).toMatchObject({ claim: '1', method: 'Mean field on 24x24' })
    expect(JSON.parse(await tool('problem_read', { problem: p.id, claim: '1' }))).toMatchObject({ claim: { id: '1' } })
    expect(await tool('problem_read', { problem: p.id, claim: '7' })).toContain('No claim 7')
    expect(JSON.parse(await tool('problem_exceptions', { problem: p.id })).exceptions).toHaveLength(1)
    expect(await tool('project_status', { section: '흐름' })).toContain('흐름은 읽기만 한다')
  })

  it('HTTP 쓰기 길 열넷은 까닭과 대신할 도구를 알리며 거절하고, 파일은 그대로다', async () => {
    const dir = path.join(repo, 'workbench/problems')
    fs.cpSync(path.join(fixture, '../sandbox-extra/workbench/problems'), dir, { recursive: true })
    const before = filesIn(dir), id = fs.readdirSync(dir).find((x) => !/^[._]/.test(x))!, one = `${P}/${id}`
    const urls: [method: 'POST' | 'PATCH' | 'DELETE', url: string][] = [
      ['POST', P], ['PATCH', one], ['DELETE', `${one}?baseHash=x`], ['POST', `${R}/problem-exceptions`], ['POST', `${one}/attempts/a/start`], ['POST', `${one}/attempts/a/report`], ['POST', `${one}/attempts/a/verdict`],
      ...['open', 'close', 'claims', 'attempts', 'attempts/record', 'report', 'decide'].map((x): ['POST', string] => ['POST', `${one}/${x}`])]
    expect(urls).toHaveLength(14)
    for (const [method, url] of urls) for (const headers of [{}, { 'x-rw-agent': 'claude-code' }]) {
      const r = await app.inject({ method, url, headers, ...(method !== 'DELETE' && { payload: {} }) })
      expect(r.statusCode, `${method} ${url}`).toBe(409)
      expect(r.json().error, url).toContain(url.endsWith('/verdict') ? '에이전트가 판정하는 도구는 없습니다' : 'report_task')
    }
    expect(filesIn(dir)).toEqual(before)
  })
})
