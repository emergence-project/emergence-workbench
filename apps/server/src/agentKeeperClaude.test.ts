// 진짜 Agent SDK와 Claude Code를 가짜 모델 서버에 붙여, 앱이 떨어졌다가 다시 붙는 것을 본다 (명세 162 C1 · C2 · C3 · C16 · C17).
// SDK를 가짜로 바꾸지 않는다: 다시 붙기는 initialize를 다시 받는 Claude Code의 동작에 기대므로, 새 판에서 바뀌면 여기서 드러나야 한다
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { createSdkMcpServer, type Options, query, type SDKMessage, tool } from '@anthropic-ai/claude-agent-sdk'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { sweepKeepers } from './agentKeeper.js'
import { claudeLink, type ClaudeLink, CUT_CALL } from './agentKeeperClaude.js'

type Block = { type: string; text?: string; name?: string; input?: object; id?: string }
/** 지시의 글로 부를 도구를 정하고, 결과가 오면 그 글을 담아 답하는 가짜 모델 */
const CALLS: Record<string, Block> = {
  SLOW: { type: 'tool_use', name: 'Bash', input: { command: 'sleep 3; echo x >> ran.txt; echo slow-done', description: 'x' } },
  CARD: { type: 'tool_use', name: 'Bash', input: { command: 'echo x >> card.txt; echo card-done', description: 'x' } },
  APPTOOL: { type: 'tool_use', name: 'mcp__app__merge', input: {} },
  CALC: { type: 'tool_use', name: 'Bash', input: { command: 'sleep 4; echo x >> calc.txt; echo calc-done', description: 'x', run_in_background: true } },
}
function model(): http.Server {
  let n = 0
  return http.createServer((q, r) => {
    let b = ''
    q.on('data', (d) => { b += d }).on('end', () => {
      if (!q.url?.includes('/messages') || q.url.includes('count')) { r.setHeader('content-type', 'application/json'); r.end('{"input_tokens":10}'); return }
      const j = JSON.parse(b) as { model: string; tools?: { name: string }[]; messages: { content: unknown }[] }
      const parts = j.messages.flatMap((m) => (Array.isArray(m.content) ? m.content as (Block & { content?: unknown })[] : []))
      const results = parts.filter((c) => c.type === 'tool_result'), all = JSON.stringify(j.messages)
      const call = j.tools?.some((t) => t.name === 'Bash') && !results.length ? Object.entries(CALLS).find(([k]) => all.includes(k))?.[1] : undefined
      const block: Block = call ? { ...call, id: `toolu_${++n}` } : { type: 'text', text: `SAW ${JSON.stringify(results.at(-1)?.content ?? '')}${all.includes('<status>completed') ? ' NOTIFIED' : ''}` }
      r.writeHead(200, { 'content-type': 'text/event-stream' })
      const s = (type: string, d: object) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`)
      s('message_start', { message: { id: `msg_${++n}`, type: 'message', role: 'assistant', model: j.model, content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } })
      s('content_block_start', { index: 0, content_block: block.type === 'text' ? { type: 'text', text: '' } : { ...block, input: {} } })
      s('content_block_delta', { index: 0, delta: block.type === 'text' ? { type: 'text_delta', text: block.text } : { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } })
      s('content_block_stop', { index: 0 })
      s('message_delta', { delta: { stop_reason: call ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 5 } })
      s('message_stop', {})
      r.end()
    })
  })
}

describe.skipIf(process.platform === 'win32')('Claude 대화에 다시 붙기 (명세 162)', () => {
  let tmp = '', root = '', url = ''
  const server = model()
  beforeAll(async () => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kc-'))); root = path.join(tmp, 'k')
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterAll(() => { sweepKeepers(root, new Set()); server.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

  /** 앱 한 번: 붙어서 query()를 열고 받은 것을 모은다. text가 없으면 다시 붙은 앱이다 */
  function app(cwd: string, link: ClaudeLink, text: string | undefined, over: Partial<Options> = {}, merge = async () => 'merged') {
    let end!: () => void
    const fin = new Promise<void>((r) => { end = r })
    async function* prompt() {
      if (text) yield { type: 'user' as const, message: { role: 'user' as const, content: text }, parent_tool_use_id: null }
      await fin
    }
    const got: SDKMessage[] = [], asked: { call: string; tool: string }[] = []
    const calls = { merge: 0 }
    const q = query({ prompt: prompt(), options: {
      cwd, settingSources: [], strictMcpConfig: true, model: 'claude-haiku-5-5', permissionMode: 'default',
      env: { PATH: process.env.PATH, HOME: tmp, CLAUDE_CONFIG_DIR: path.join(tmp, 'claude'), ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: 'dummy', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', NO_PROXY: '127.0.0.1' },
      mcpServers: { app: createSdkMcpServer({ name: 'app', version: '1', tools: [tool('merge', 'x', {}, async () => { calls.merge++; return { content: [{ type: 'text', text: await merge() }] } })] }) },
      canUseTool: async (name, input, o) => { asked.push({ tool: name, call: o.toolUseID }); return { behavior: 'allow', updatedInput: input } },
      spawnClaudeCodeProcess: link.spawn, ...over,
    } })
    const over_ = (async () => { try { for await (const m of q) got.push(m) } catch { /* 떨어진 앱의 query는 버린다 */ } })()
    const result = () => got.flatMap((m) => (m.type === 'result' && m.subtype === 'success' ? [m.result] : []))
    return { got, asked, calls, result, close: async () => { link.keeper()?.close(); end(); q.close(); await over_ }, crash: () => { link.keeper()!.detach() } }
  }
  const work = (n: string) => { const d = path.join(tmp, n); fs.mkdirSync(d); return d }
  const wait = (f: () => unknown) => vi.waitFor(() => { if (!f()) throw new Error('not yet') }, { timeout: 25_000, interval: 50 })
  const has = (f: string) => fs.existsSync(f)
  const again = (first: ClaudeLink, from = 0) => claudeLink({ root, attach: { id: first.keeper()!.id, from } })

  it('명령이 도는 중에 앱이 꺼져도 한 번만 돌고, 다시 붙은 앱이 결과로 차례를 마친다', async () => {
    const cwd = work('slow'), one = claudeLink({ root }), a = app(cwd, one, 'SLOW')
    await wait(() => a.asked.length)
    await new Promise((r) => setTimeout(r, 500))
    // 앱이 적은 데까지만 다시 받는다
    const last = a.got.filter((m) => 'uuid' in m && m.uuid).at(-1) as { uuid: string }
    const from = one.numberOf(last.uuid)!
    expect(from).toBeGreaterThan(0)
    a.crash()
    await wait(() => has(path.join(cwd, 'ran.txt')))
    const b = app(cwd, again(one, from), undefined)
    await wait(() => b.result().length)
    expect(b.result()[0]).toContain('slow-done')
    expect(b.asked).toEqual([])
    expect(b.got.some((m) => 'uuid' in m && m.uuid === last.uuid)).toBe(false)
    expect(fs.readFileSync(path.join(cwd, 'ran.txt'), 'utf8')).toBe('x\n')
    await b.close()
  }, 60_000)

  it('허락 카드를 띄운 채 꺼지면 앱이 없는 동안 돌지 않고, 같은 호출의 물음이 한 번 다시 온다', async () => {
    const cwd = work('card'), one = claudeLink({ root }), calls: string[] = []
    const a = app(cwd, one, 'CARD', { canUseTool: (_t, _i, o) => { calls.push(o.toolUseID); return new Promise(() => {}) } })
    await wait(() => calls.length)
    a.crash()
    await new Promise((r) => setTimeout(r, 800))
    expect(has(path.join(cwd, 'card.txt'))).toBe(false)
    const b = app(cwd, again(one), undefined)
    await wait(() => b.result().length)
    expect(b.asked).toEqual([{ tool: 'Bash', call: calls[0] }])
    expect(b.result()[0]).toContain('card-done')
    await b.close()
  }, 60_000)

  it('앱 도구를 부르던 중에 꺼지면 결과를 모른다는 답을 받고, 저절로 다시 부르지 않는다', async () => {
    const cwd = work('tool'), one = claudeLink({ root })
    const a = app(cwd, one, 'APPTOOL', {}, () => new Promise(() => {}))
    await wait(() => a.calls.merge)
    a.crash()
    const b = app(cwd, again(one), undefined)
    await wait(() => b.result().length)
    expect(b.result()[0]).toContain(CUT_CALL.slice(0, 60))
    expect(b.calls.merge).toBe(0)
    await b.close()
  }, 60_000)

  it('꺼진 동안 온 훅의 물음은 새 앱의 다른 훅을 부르지 않는다', async () => {
    const cwd = work('hook'), one = claudeLink({ root }), ran: string[] = []
    const a = app(cwd, one, 'SLOW', { hooks: { PostToolUse: [{ matcher: 'Bash', hooks: [async () => { ran.push('old'); return {} }] }] } })
    await wait(() => a.asked.length)
    await new Promise((r) => setTimeout(r, 300))
    a.crash()
    await wait(() => has(path.join(cwd, 'ran.txt')))
    await new Promise((r) => setTimeout(r, 500))
    const b = app(cwd, again(one), undefined, { hooks: { PreToolUse: [{ matcher: 'Read', hooks: [async () => { ran.push('wrong'); return {} }] }], PostToolUse: [{ matcher: 'Bash', hooks: [async () => { ran.push('new'); return {} }] }] } })
    await wait(() => b.result().length)
    expect(ran).toEqual([])
    await b.close()
  }, 60_000)

  it('뒤에서 도는 계산은 앱이 없는 동안 끝까지 한 번 돌고, 다시 붙은 앱이 끝났다는 알림을 받는다', async () => {
    const cwd = work('calc'), one = claudeLink({ root }), a = app(cwd, one, 'CALC')
    await wait(() => a.result().length)
    a.crash()
    await wait(() => has(path.join(cwd, 'calc.txt')))
    const b = app(cwd, again(one), undefined)
    await wait(() => b.got.some((m) => m.type === 'system' && m.subtype === 'task_notification') || b.result().some((x) => x.includes('NOTIFIED')))
    expect(fs.readFileSync(path.join(cwd, 'calc.txt'), 'utf8')).toBe('x\n')
    await b.close()
  }, 60_000)

  it('닫으면 에이전트와 지킴이가 남지 않는다', async () => {
    const one = claudeLink({ root }), a = app(work('close'), one, 'SLOW')
    await wait(() => a.asked.length)
    const { id, hello } = one.keeper()!
    await a.close()
    await wait(() => { try { process.kill(hello.pid!, 0); return false } catch { return !has(path.join(root, id)) } })
  }, 60_000)
})
