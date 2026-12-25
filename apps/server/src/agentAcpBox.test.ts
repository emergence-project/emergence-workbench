// 명세 138 PR 4: 격리된 Codex 대화를 여는 자리. 연결부는 가짜이고, 격리는 확인된 것으로 준다 (codexBox.ts는 codexBox.test.ts가 본다)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { acpAgentRunner } from './agentAcp.js'
import { ACP_AGENTS } from './agentKinds.js'
import type { RunEvent, RunInput } from './agentRun.js'
import { codexBoxFor, type CodexBox } from './codexBox.js'

vi.mock('./codexBox.js', () => ({ codexBoxFor: vi.fn() }))

/** 앱 도구 하나 · 명령 하나 · 폴더 밖 고치기 하나 · 이름 없는 도구(사용자의 MCP) 하나를 묻고, 받은 답과 첫 지시를 글로 돌려준다 */
const FAKE = `
import readline from 'node:readline'
const out = (m) => console.log(JSON.stringify({ jsonrpc: '2.0', ...m })); let id = 100; const wait = new Map()
const ask = (toolCall) => new Promise((ok) => { wait.set(++id, ok); out({ id, method: 'session/request_permission', params: { sessionId: 's', toolCall, options: [{ optionId: 'yes', kind: 'allow_once' }, { optionId: 'decline', kind: 'reject_once' }] } }) })
readline.createInterface({ input: process.stdin }).on('line', async (l) => {
  const m = JSON.parse(l)
  if (!m.method) { wait.get(m.id)?.(m.result.outcome.optionId); return }
  if (m.method === 'session/new') return out({ id: m.id, result: { sessionId: 's' } })
  if (m.method !== 'session/prompt') { if (m.id !== undefined) out({ id: m.id, result: { protocolVersion: 1, agentCapabilities: {} } }); return }
  const say = (update) => out({ method: 'session/update', params: { sessionId: 's', update } })
  say({ sessionUpdate: 'tool_call', toolCallId: 'app', kind: 'execute', title: 'mcp.workbench.read_note', rawInput: { server: 'workbench', tool: 'read_note' } })
  const got = [await ask({ toolCallId: 'app', kind: 'execute' }), await ask({ toolCallId: 'c', kind: 'execute', rawInput: { command: 'ls' } }), await ask({ toolCallId: 'e', kind: 'edit', locations: [{ path: '/r/a.md' }] }), await ask({ toolCallId: 'm', kind: 'execute' })]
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

async function open() {
  const asked: string[] = [], order: string[] = []
  const input: RunInput = {
    prompt: '할 일', brief: '안내', cwd: dir, extraDirs: [], write: 'notes', mode: 'ask', model: 'default', effort: 'medium', chat: 'c', signal: new AbortController().signal,
    canUseTool: async (tool) => { asked.push(tool); return { allow: true } }, onSandbox: (on, up) => { order.push(`sandbox ${on} ${up}`) },
  }
  const events: RunEvent[] = []
  for await (const e of acpAgentRunner(ACP_AGENTS.codex, () => undefined, dir)(input)) { events.push(e); if (e.type === 'session') order.push('session') }
  const text = events.flatMap((e) => (e.type === 'text' ? [e.text] : [])).join('')
  return { asked, order, ...JSON.parse(text) as { got: string[]; path: string; prompt: string } }
}

it('격리된 대화: 이음쇠로 열고, 격리되었다고 먼저 알리고, 격리 밖의 명령 · 고치기는 묻지 않고 거절한다', async () => {
  const wall: CodexBox['wall'] = { closed: [], opened: [], allowWrite: [], denyWrite: [], dirs: [], rules: [], open: [], write: [] }
  vi.mocked(codexBoxFor).mockResolvedValue({ env: { CODEX_PATH: '/shim' }, wall, brief: '격리 안내' })
  const r = await open()
  expect(r).toMatchObject({ asked: [], order: ['sandbox true true', 'session'], got: ['yes', 'decline', 'decline', 'decline'], path: '/shim' })
  expect(r.prompt.startsWith('안내\n격리 안내')).toBe(true)
  expect(vi.mocked(codexBoxFor).mock.calls[0]![2]).toBe(path.join(dir, 'codex'))
})
it('확인하지 못한 대화: 전의 길로 열고, 격리되었다고 알리지 않고, 전처럼 묻는다', async () => {
  vi.mocked(codexBoxFor).mockResolvedValue(undefined)
  const r = await open()
  expect(r).toMatchObject({ asked: ['Bash', 'Edit', 'Bash'], order: ['session'], got: ['yes', 'yes', 'yes', 'yes'], path: path.join(dir, 'codex') })
  expect(r.prompt).not.toContain('격리 안내')
})
