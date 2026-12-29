// 명세 138 PR 4: 격리된 Codex 대화를 여는 자리. 연결부는 가짜이고, 격리는 확인된 것으로 준다 (codexBox.ts는 codexBox.test.ts가 본다)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { acpAgentRunner } from './agentAcp.js'
import { ACP_AGENTS } from './agentKinds.js'
import { AppHistory, setAppHistory } from './appHistory.js'
import type { RunEvent, RunInput } from './agentRun.js'
import { codexBoxFor, type CodexBox } from './codexBox.js'

vi.mock('./codexBox.js', () => ({ codexBoxFor: vi.fn(), unboxedWhy: (e: string) => (e.includes('NOT-APPLIED') ? 'mcp' : undefined) }))

/** 앱 도구 하나 · 명령 하나 · 폴더 밖 고치기 하나 · 이름 없는 도구(사용자의 MCP) 하나를 묻고, 받은 답과 첫 지시를 글로 돌려준다 */
const FAKE = `
import readline from 'node:readline'
const out = (m) => console.log(JSON.stringify({ jsonrpc: '2.0', ...m })); let id = 100; const wait = new Map()
const ask = (toolCall) => new Promise((ok) => { wait.set(++id, ok); out({ id, method: 'session/request_permission', params: { sessionId: 's', toolCall, options: [{ optionId: 'yes', kind: 'allow_once' }, { optionId: 'decline', kind: 'reject_once' }] } }) })
readline.createInterface({ input: process.stdin }).on('line', async (l) => {
  const m = JSON.parse(l)
  if (!m.method) { wait.get(m.id)?.(m.result.outcome.optionId); return }
  // 연결부는 codex의 오류를 자세히(data)에만 싣는다. 이음쇠로 연 것만 실패한다
  const fail = () => out({ id: m.id, error: { code: -32603, message: 'Internal error', data: { details: 'NOT-APPLIED' } } })
  if (m.method === 'session/load') return process.env.CODEX_PATH === '/bad' ? fail() : out({ id: m.id, result: {} })
  if (m.method === 'session/new' && process.env.CODEX_PATH === '/bad') return fail()
  if (m.method === 'session/new') return out({ id: m.id, result: { sessionId: 's' } })
  if (m.method !== 'session/prompt') { if (m.id !== undefined) out({ id: m.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true } } }); return }
  const say = (update) => out({ method: 'session/update', params: { sessionId: 's', update } })
  say({ sessionUpdate: 'tool_call', toolCallId: 'app', kind: 'execute', title: 'mcp.workbench.note_read', rawInput: { server: 'workbench', tool: 'note_read' } })
  if (m.params.prompt[0].text.includes('짧게')) { say({ sessionUpdate: 'tool_call', toolCallId: 'p', kind: 'edit', locations: [{ path: '/r/a.md' }, { path: '/r/b.md' }] }); say({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: JSON.stringify({ got: [], path: process.env.CODEX_PATH, prompt: m.params.prompt[0].text }) } }); return out({ id: m.id, result: { stopReason: 'end_turn' } }) }
  const got = [await ask({ toolCallId: 'app', kind: 'execute' }), await ask({ toolCallId: 'c', kind: 'execute', rawInput: { command: 'ls' } }), await ask({ toolCallId: 'e', kind: 'edit', locations: [{ path: '/r/a.md' }] }), await ask({ toolCallId: 'm', kind: 'execute' }), await ask({ toolCallId: 'o', kind: 'other', rawInput: { server: 'other', tool: 'x' } })]
  say({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: JSON.stringify({ got, path: process.env.CODEX_PATH, prompt: m.params.prompt[0].text }) } })
  out({ id: m.id, result: { stopReason: 'end_turn' } })
})
`
let dir = ''
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-box-'))
  fs.writeFileSync(path.join(dir, 'fake.mjs'), FAKE); fs.writeFileSync(path.join(dir, 'codex'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  vi.stubEnv('RW_CODEX_ACP_BIN', undefined); vi.stubEnv('RW_CODEX_ACP_JS', path.join(dir, 'fake.mjs')); vi.stubEnv('RW_CODEX_BIN', path.join(dir, 'codex'))
})
afterEach(() => { vi.unstubAllEnvs(); fs.rmSync(dir, { recursive: true, force: true }) })

async function open(more: Partial<RunInput> = {}) {
  const asked: string[] = [], order: string[] = []
  const input: RunInput = {
    prompt: '할 일', brief: '안내', cwd: dir, extraDirs: [], write: 'notes', mode: 'ask', model: 'default', effort: 'medium', chat: 'c', signal: new AbortController().signal,
    canUseTool: async (tool) => { asked.push(tool); return { allow: true } }, onSandbox: (on, up) => { order.push(`sandbox ${on} ${up}`) }, ...more,
  }
  const events: RunEvent[] = []
  for await (const e of acpAgentRunner(ACP_AGENTS.codex, () => undefined, dir)(input)) { events.push(e); if (e.type === 'session') order.push('session') }
  const text = events.flatMap((e) => (e.type === 'text' ? [e.text] : [])).join('')
  return { events, asked, order, ...JSON.parse(text) as { got: string[]; path: string; prompt: string } }
}

it('격리된 대화: 이음쇠로 열고, 격리되었다고 먼저 알리고, 격리 밖의 명령 · 고치기는 묻지 않고 거절한다', async () => {
  const wall: CodexBox['wall'] = { closed: [], opened: [], allowWrite: [], denyWrite: [], dirs: [], rules: [], open: [], write: [] }
  vi.mocked(codexBoxFor).mockResolvedValue({ box: { env: { CODEX_PATH: '/shim' }, wall, brief: '격리 안내' } })
  const r = await open()
  expect(r).toMatchObject({ asked: [], order: ['sandbox true true', 'session'], got: ['yes', 'decline', 'decline', 'decline', 'decline'], path: '/shim' })
  expect(r.prompt.startsWith('안내\n격리 안내')).toBe(true)
  expect(vi.mocked(codexBoxFor).mock.calls[0]![2]).toBe(path.join(dir, 'codex'))
  expect(vi.mocked(codexBoxFor).mock.calls[0]).toHaveLength(4) // 시험 스크립트의 인자(say · trying)는 넘기지 않는다: 시험하지 않은 버전이 버전 문을 지나지 못하게
})
it('묶음이 걸리지 않으면 격리가 없다고 알리고 전의 길로 한 번 다시 열어, 격리 없는 대화와 똑같이 묻는다. 이은 대화는 같은 세션을 잇는다', async () => {
  const wall: CodexBox['wall'] = { closed: [], opened: [], allowWrite: [], denyWrite: [], dirs: [], rules: [], open: [], write: [] }
  vi.mocked(codexBoxFor).mockResolvedValue({ box: { env: { CODEX_PATH: '/bad' }, wall, brief: '격리 안내' } })
  const r = await open()
  expect(r).toMatchObject({ asked: ['Bash', 'Edit', 'Unnamed command', 'MCP other · x'], order: ['sandbox true true', 'sandbox false false', 'session'], path: path.join(dir, 'codex') })
  expect(r.prompt).not.toContain('격리 안내')
  const again = await open({ sessionId: 'old', lastBox: '격리 안내', prompt: '짧게' })
  expect(again.events.find((e) => e.type === 'session')).toEqual({ type: 'session', id: 'old', unboxed: 'mcp' })
  expect(again.prompt).toMatch(/no longer isolated[\s\S]*---\n\n짧게$/)
})
it('격리 없이 다시 열어도 여는 중에 온 경고는 한 번만 나온다 (12/28)', async () => {
  const wall: CodexBox['wall'] = { closed: [], opened: [], allowWrite: [], denyWrite: [], dirs: [], rules: [], open: [], write: [] }
  vi.mocked(codexBoxFor).mockResolvedValue({ box: { env: { CODEX_PATH: '/bad' }, wall, brief: '격리 안내' } })
  fs.writeFileSync(path.join(dir, 'fake.mjs'), FAKE.replace("  if (m.method === 'session/load')", "  if (m.method === 'session/load') out({ method: 'session/update', params: { sessionId: 's', update: { sessionUpdate: 'notice', severity: 'warning', title: 'early warning' } } })\n  if (m.method === 'session/load')"))
  const r = await open({ sessionId: 'old', prompt: '짧게' })
  expect(r.order).toEqual(['sandbox true true', 'sandbox false false', 'session'])
  expect(r.events.filter((e) => e.type === 'notice')).toEqual([{ type: 'notice', text: 'early warning', warn: true }])
})
it('아는 까닭이 없이 열지 못하면 오류의 글을 앱 이력에 남긴다. 까닭이 화면에 나오는 것은 적지 않는다', async () => {
  const wall: CodexBox['wall'] = { closed: [], opened: [], allowWrite: [], denyWrite: [], dirs: [], rules: [], open: [], write: [] }
  const h = new AppHistory(dir); setAppHistory(h)
  vi.mocked(codexBoxFor).mockResolvedValue({ box: { env: { CODEX_PATH: '/bad' }, wall, brief: '격리 안내' } })
  await open()
  expect(h.errors()).toEqual([])
  fs.writeFileSync(path.join(dir, 'fake.mjs'), FAKE.replace('NOT-APPLIED', 'bad profile'))
  expect((await open()).events.find((e) => e.type === 'session')).toMatchObject({ unboxed: 'check' })
  expect(h.errors()).toMatchObject([{ count: 1, hits: [{ chat: 'c', text: expect.stringMatching(/^Codex isolation, open: .*Internal error.*bad profile/) }] }])
})
it('이은 대화: 격리 안내가 앞과 다르면 다음 지시 앞에 알리고, 같으면 알리지 않는다. 고친 파일은 모두 알린다', async () => {
  const wall: CodexBox['wall'] = { closed: [], opened: [], allowWrite: [], denyWrite: [], dirs: [], rules: [], open: [], write: [] }
  vi.mocked(codexBoxFor).mockResolvedValue({ box: { env: { CODEX_PATH: '/shim' }, wall, brief: '격리 안내' } })
  const r = await open({ sessionId: 'old', prompt: '짧게' })
  expect(r.events.find((e) => e.type === 'session')).toEqual({ type: 'session', id: 'old', box: '격리 안내' })
  expect(r.prompt).toBe('[From the app, not the user] 격리 안내\n\n---\n\n짧게')
  expect(r.events.flatMap((e) => (e.type === 'tool' && e.tool === 'Edit' ? [e.input.file_path] : []))).toEqual(['/r/a.md', '/r/b.md'])
  expect((await open({ sessionId: 'old', lastBox: '격리 안내', prompt: '짧게' })).prompt).toBe('짧게')
  expect((await open({ sessionId: 'old', prompt: '/짧게' })).prompt).toBe('/짧게')
})
it('확인하지 못한 대화: 전의 길로 열고, 격리되었다고 알리지 않고, 전처럼 묻는다', async () => {
  vi.mocked(codexBoxFor).mockResolvedValue({ why: 'version' })
  const r = await open()
  expect(r.events.find((e) => e.type === 'session')).toEqual({ type: 'session', id: 's', unboxed: 'version' })
  expect(r).toMatchObject({ asked: ['Bash', 'Edit', 'Unnamed command', 'MCP other · x'], order: ['session'], got: ['yes', 'yes', 'yes', 'yes', 'yes'], path: path.join(dir, 'codex') })
  expect(r.prompt).not.toContain('격리 안내')
})
