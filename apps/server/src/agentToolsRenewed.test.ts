// 이어 연 대화가 바뀐 도구의 설명을 아는가 (1/2 피드백). 진짜 Claude Code를 가짜 모델 서버에 붙인다: 세션 기록의 줄 모양에 기대므로, 새 판에서 바뀌면 여기서 드러나야 한다
import fs from 'node:fs'
import type { IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { fakeModel } from './agentKeeperTestkit.js'
import { knownTools, renewedNote, toolDefs, type ToolDef } from './agentToolsRenewed.js'

vi.mock('./agentExtras.js', () => ({ userConnectors: () => ({}), skillsPluginDir: () => null }))
vi.mock('./agentSandbox.js', async (real) => ({ ...(await real<typeof import('./agentSandbox.js')>()), readRules: () => [], sandboxForRun: async () => undefined }))
const { claudeAgentRunner } = await import('./agentRunner.js')
const { createMcpServer } = await import('./mcp.js')

const INTRO = 'The app was updated after this conversation'
type Ask = { system?: unknown; tools?: { name: string; description: string; input_schema: { properties: object } }[]; messages: unknown[] }

const server = (description: string, fields: z.ZodRawShape) => () => {
  const s = new McpServer({ name: 'x', version: '0' })
  s.registerTool('confirm_ask', { description, inputSchema: fields }, async () => ({ content: [] }))
  return s
}
const before = server('Ask to confirm', { title: z.string(), draft: z.string().optional() })
const after = server('Ask to confirm', { title: z.string(), only: z.enum(['push']).optional().describe('Only push the branch') })

describe.skipIf(process.platform === 'win32')('이어 연 Claude 대화의 도구 설명', () => {
  let tmp = ''
  const model = fakeModel(), asks: Ask[] = []
  model.on('request', (q: IncomingMessage) => { let b = ''; q.on('data', (d) => { b += d }).on('end', () => { if (q.url?.includes('/messages') && !q.url.includes('count')) asks.push(JSON.parse(b) as Ask) }) })
  beforeAll(async () => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tr-')))
    await new Promise<void>((r) => model.listen(0, '127.0.0.1', r))
    vi.stubEnv('HOME', tmp); vi.stubEnv('CLAUDE_CONFIG_DIR', path.join(tmp, 'claude')); vi.stubEnv('RW_CONFIG_DIR', path.join(tmp, 'config'))
    vi.stubEnv('ANTHROPIC_BASE_URL', `http://127.0.0.1:${(model.address() as AddressInfo).port}`); vi.stubEnv('ANTHROPIC_API_KEY', 'dummy')
    vi.stubEnv('CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC', '1'); vi.stubEnv('NO_PROXY', '127.0.0.1')
  })
  afterEach(() => { asks.length = 0 })
  afterAll(() => { vi.unstubAllEnvs(); model.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

  /** 앱이 세션을 한 번 연다. search = 도구를 나중에 찾아 받는가 (ENABLE_TOOL_SEARCH) */
  async function open(mcp: () => McpServer, prompt: string, o: { sessionId?: string; resumeAt?: string; search?: boolean; brief?: string } = {}) {
    let id = '', mark = ''
    const { search = true, ...rest } = o
    for await (const e of claudeAgentRunner(mcp)({ prompt, mode: 'ask', model: 'opus', effort: 'medium', cwd: tmp, extraDirs: [], brief: 'b', write: 'notes', signal: new AbortController().signal, canUseTool: async () => ({ allow: true }), env: { ENABLE_TOOL_SEARCH: String(search) }, ...rest })) {
      if (e.type === 'session') id = e.id
      if (e.type === 'mark') mark = e.uuid
    }
    const last = asks.at(-1)!
    return { id, mark, system: JSON.stringify(last.system), notes: JSON.stringify(last.messages).split(INTRO).length - 1, text: JSON.stringify(last.messages), def: last.tools?.find((t) => t.name === 'mcp__workbench__confirm_ask') }
  }

  for (const search of [true, false]) {
    it(`도구 설명이 바뀐 뒤 이어 열면 달라진 칸을 한 번만 알린다 (${search ? '찾아서 받은 도구' : '처음부터 받은 도구'})`, async () => {
      const a = await open(before, 'FIND', { search })
      expect([a.notes, Object.keys(a.def!.input_schema.properties)]).toEqual([0, ['title', 'draft']])
      expect((await open(before, 'hello', { search, sessionId: a.id })).notes).toBe(0)
      const b = await open(after, 'hello', { search, sessionId: a.id })
      // Claude Code는 옛 정의를 그대로 보낸다. 이것이 달라지면 agentToolsRenewed.ts는 없애도 된다
      expect(Object.keys(b.def!.input_schema.properties)).toEqual(['title', 'draft'])
      expect(b.notes).toBe(1)
      expect(b.text).toContain('new field `only`')
      expect(b.text).toContain('Only push the branch')
      expect(b.text).toContain('removed fields: `draft`')
      expect((await open(after, 'hello', { search, sessionId: a.id })).notes).toBe(1)
      expect((await open(before, 'hello', { search, sessionId: a.id })).notes).toBe(2)
    }, 60_000)
  }

  it('되돌려 가른 세션에도 알린다', async () => {
    const a = await open(before, 'FIND')
    const b = await open(after, 'hello', { sessionId: a.id, resumeAt: a.mark })
    expect([b.id === a.id, b.notes]).toEqual([false, 1])
  }, 60_000)

  it('요약한 뒤에는 새 정의를 받으므로 알리지 않는다', async () => {
    const a = await open(before, 'FIND')
    await open(after, '/compact', { sessionId: a.id })
    const b = await open(after, 'FIND', { sessionId: a.id })
    expect([b.notes, Object.keys(b.def!.input_schema.properties)]).toEqual([0, ['title', 'only']])
  }, 60_000)

  // 지침 (agentGuideRenewed.ts): 시스템 프롬프트도 이어 열면 옛것이다
  const told = (x: { text: string }) => x.text.split('[guide ').length - 1
  it('지침이 바뀐 뒤 이어 열면 달라진 줄을 한 번만 알리고, 시스템 프롬프트는 그대로 둔다', async () => {
    const old = '## Scope\nKEEPRULE … x\nOLDRULE', now = '## Scope\nKEEPRULE … x\nNEWRULE'
    const a = await open(before, 'hello', { brief: old })
    expect(told(await open(before, 'hello', { brief: old, sessionId: a.id }))).toBe(0)
    const b = await open(before, 'hello', { brief: now, sessionId: a.id })
    // 이것이 달라지면(NEWRULE이 시스템 프롬프트에 들면) agentGuideRenewed.ts는 없애도 된다
    expect([b.system.includes('OLDRULE'), b.system.includes('NEWRULE'), told(b)]).toEqual([true, false, 1])
    expect(b.text).toContain('## Scope\\nNEWRULE')
    expect(b.text).toContain('- OLDRULE')
    expect(b.text).not.toContain('KEEPRULE')
    expect(told(await open(before, 'hello', { brief: now, sessionId: a.id }))).toBe(1)
    const back = await open(before, 'hello', { brief: old, sessionId: a.id })
    expect([told(back), back.text.includes('again the ones in your system prompt')]).toEqual([2, true])
    // 되돌려 가른 세션: 알린 글이 가른 곳 뒤라 다시 알린다
    expect(told(await open(before, 'hello', { brief: now, sessionId: a.id, resumeAt: a.mark }))).toBe(1)
  }, 90_000)

  it('지침이 크게 바뀌어도 나누어 모두 알리고, 요약한 뒤에는 새 지침을 받으므로 알리지 않는다', async () => {
    const big = Array.from({ length: 200 }, (_, i) => `- rule ${i} END${i}; ${'글'.repeat(100)}`).join('\n')
    const a = await open(before, 'hello', { brief: 'OLDRULE' })
    const b = await open(before, 'hello', { brief: big, sessionId: a.id })
    expect(told(b)).toBeGreaterThan(1)
    for (let i = 0; i < 200; i++) expect(b.text).toContain(`END${i};`)
    await open(before, '/compact', { brief: 'LASTRULE', sessionId: a.id })
    const c = await open(before, 'hello', { brief: 'LASTRULE', sessionId: a.id })
    expect([c.system.includes('LASTRULE'), c.text.includes('- OLDRULE')]).toEqual([true, false])
  }, 90_000)

  it('실제 앱 도구: 바뀐 것이 없으면 아무것도 알리지 않는다', async () => {
    const real = () => createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', chat: 'c1' })
    const a = await open(real, 'hello', { search: false })
    expect(asks[0]!.tools!.filter((t) => t.name.startsWith('mcp__workbench__')).length).toBeGreaterThan(30)
    expect((await open(real, 'hello', { search: false, sessionId: a.id })).notes).toBe(0)
  }, 60_000)
})

describe('알리는 글', () => {
  const P = 'mcp__workbench__'
  const def = (name: string, description: string, fields: string[]): ToolDef => ({ name, description, schema: { type: 'object', properties: Object.fromEntries(fields.map((f) => [f, { type: 'string', description: 'd'.repeat(200) }])) } })
  const write = (rows: unknown[]) => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tn-')), 's.jsonl'); fs.writeFileSync(f, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n{"cut`); return f }
  const row = (...defs: ToolDef[]) => ({ type: 'attachment', attachment: { type: 'deferred_tools_record', entries: defs.map((d) => ({ name: P + d.name, description: d.description, input_schema: d.schema })) } })

  it('많이 바뀌었으면 1만 자 안에서 설명을 빼고, 남는 도구는 이름만 적는다', async () => {
    const names = Array.from({ length: 60 }, (_, i) => `t${i}`)
    const known = await knownTools(write([row(...names.map((n) => def(n, 'old', ['a'])))]), P)
    const note = renewedNote(known, names.map((n) => def(n, 'new '.repeat(300), ['a', 'b'])), P)!
    expect(note.length).toBeLessThan(10_000)
    for (const n of names) expect(note).toMatch(new RegExp(`\\b(?:${P})?${n}\\b`))
  })

  it('모델이 받은 적 없는 도구와 하위 에이전트의 기록, 모르는 모양의 줄은 세지 않는다', async () => {
    const old = def('a', 'old', ['x'])
    const file = write([{ ...row(old), isSidechain: true }, { type: 'attachment', attachment: { type: 'prompt_snapshot', tools: [{ name: `${P}a`, other: 1 }] } }])
    expect(renewedNote(await knownTools(file, P), [def('a', 'new', ['x', 'y'])], P)).toBeUndefined()
  })

  it('도구가 없는 서버에서는 빈 목록이다', async () => {
    expect(await toolDefs(new McpServer({ name: 'x', version: '0' }))).toEqual([])
  })
})
