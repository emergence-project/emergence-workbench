// 백그라운드 실행기 시험(명세 162)의 가짜 ACP 에이전트: 실제 Codex · Gemini · Grok에서 본 차례대로 말한다 (.agents/notes/2026-12-30-agent-restart-trial.md)
// 지시의 글로 할 일을 정한다. 명령은 진짜 셸로 돌린다. KIND = codex · gemini · grok
export const FAKE_ACP = String.raw`#!/usr/bin/env node
const { spawn } = require('child_process'), fs = require('fs'), path = require('path')
const kind = process.env.FAKE_KIND, send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
const up = (update) => send({ method: 'session/update', params: { sessionId: 's', update } })
const xai = (update) => kind === 'grok' && send({ method: '_x.ai/session_notification', params: { sessionId: 's', update } })
const log = (x) => fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify(x) + '\n')
const CALLS = {
  SLOW: ['sleep 3; echo x >> ran.txt; echo slow-done'], CARD: ['echo x >> card.txt; echo card-done'],
  PAIR: ['sleep 3; echo x >> ran.txt; echo first-done', 'echo x >> second.txt; echo second-done'],
}
let turn, asks = new Map(), seq = 0, cwd = process.cwd(), mcp
const plugin = process.argv.indexOf('--plugin-dir')
const ask = (params) => new Promise((ok) => { const id = 'p' + ++seq; asks.set(id, ok); send({ id, method: 'session/request_permission', params }) })
const run = (t, command) => new Promise((ok) => {
  const p = spawn('/bin/sh', ['-c', command], { cwd, detached: true }); let out = ''
  t.kids.push(p); p.stdout.on('data', (d) => { out += d }); p.on('close', () => ok(out.trim()))
})
async function tool(t, command, free) {
  const id = 'c' + ++seq, base = { toolCallId: id, kind: 'execute', title: command, rawInput: { command } }
  if (free) { // 격리에 든 Codex처럼 묻지 않고 돌린다
    up({ sessionUpdate: 'tool_call', ...base, ...(kind === 'gemini' && { status: 'in_progress' }) })
    if (kind === 'grok') up({ sessionUpdate: 'tool_call_update', toolCallId: id, status: 'in_progress', rawInput: { command } })
    const out = await run(t, command)
    if (!t.over) up({ sessionUpdate: 'tool_call_update', toolCallId: id, status: 'completed' })
    return out
  }
  up(kind === 'gemini' ? { sessionUpdate: 'tool_call', ...base, status: 'pending' } : { sessionUpdate: 'tool_call', ...base })
  const r = await ask({ sessionId: 's', toolCall: base, options: [{ optionId: 'yes', kind: 'allow_once', name: 'y' }, { optionId: 'decline', kind: 'reject_once', name: 'n' }] })
  if (t.over) return ''
  const ok = r.outcome.optionId === 'yes', out = ok ? await run(t, command) : 'refused'
  if (!t.over) up({ sessionUpdate: 'tool_call_update', toolCallId: id, status: ok ? 'completed' : 'failed' })
  return out
}
const over = (t, stopReason) => { if (t.over) return; t.over = true; turn = undefined; for (const k of t.kids) try { process.kill(-k.pid, 'SIGKILL') } catch {} ; send({ id: t.id, result: { stopReason } }) }
async function go(t, text) {
  log({ prompt: text })
  const cmds = Object.entries(CALLS).find(([k]) => text.includes(k))?.[1] ?? []
  if (text.includes('QUIET')) await new Promise((ok) => setTimeout(ok, 2000)) // 받고도 한동안 말이 없다
  up({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'start ' } })
  let got = []
  if (text.includes('APPTOOL')) {
    up({ sessionUpdate: 'tool_call', toolCallId: 'm1', kind: 'other', title: 'mcp.workbench.overview', status: 'in_progress' })
    await new Promise((ok) => setTimeout(ok, 1500))
    const r = await fetch(mcp, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'overview', arguments: {} } }) }).then((x) => x.text(), (e) => 'no app: ' + e.message)
    up({ sessionUpdate: 'tool_call_update', toolCallId: 'm1', status: 'completed' })
    got = [r]
  } else if (text.includes('CHAIN')) got = [await tool(t, 'sleep 1; echo x >> first.txt; echo first-done', true), await tool(t, 'sleep 4; echo x >> late.txt; echo late-done', true)]
  else if (cmds.length) got = await Promise.all(cmds.map((c) => tool(t, c)))
  if (t.over) return
  if (kind === 'codex') up({ sessionUpdate: 'usage_update', used: 1, size: 2 })
  if (text.includes('THINK')) await new Promise((ok) => setTimeout(ok, 1000))
  if (t.over) return
  xai({ sessionUpdate: 'tool_call_delta_chunk' })
  up({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'SAW ' + [...got, ...t.steers].join(' + ') } })
  xai({ sessionUpdate: 'response_completed' })
  over(t, 'end_turn')
}
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l), reply = (result) => send({ id: m.id, result })
  if (!m.method) { asks.get(m.id)?.(m.result); asks.delete(m.id); return }
  if (m.method === 'initialize') return reply({ protocolVersion: 1, agentCapabilities: { loadSession: true, mcpCapabilities: { http: true }, promptCapabilities: { image: true } }, _meta: { steering: { supported: kind === 'codex' } } })
  if (m.method === 'session/new' || m.method === 'session/load') { log({ open: m.method }); cwd = m.params.cwd; mcp = m.params.mcpServers[0]?.url; if (plugin > 0) setTimeout(() => fs.writeFileSync(path.join(process.argv[plugin + 1], 'on'), ''), 100); return reply({ sessionId: 's', ...(kind === 'gemini' && { modes: { currentModeId: 'default', availableModes: [{ id: 'default' }, { id: 'yolo' }] } }) }) }
  if (m.method === 'session/cancel') return turn && over(turn, 'cancelled')
  if (m.method === '_session/steering' || m.method === '_x.ai/interject') {
    if (!turn && kind === 'grok') { // 차례가 막 끝난 뒤에 받은 말: Grok은 스스로 차례를 하나 연다 (acpSteer.ts)
      const own = 'interject-fallback-' + ++seq
      reply({ result: { status: 'queued' } })
      send({ method: '_x.ai/queue/changed', params: { sessionId: 's', runningPromptId: own } })
      log({ prompt: m.params.text })
      up({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'OWN' } })
      return xai({ sessionUpdate: 'turn_completed', prompt_id: own })
    }
    if (!turn) return reply({ outcome: 'promptRequired' })
    turn.steers.push(m.params.text ?? m.params.prompt[0].text); return reply(kind === 'grok' ? { result: { status: 'queued' } } : { outcome: 'injected' })
  }
  if (m.method !== 'session/prompt') return reply({})
  turn = { id: m.id, kids: [], steers: [] }
  void go(turn, m.params.prompt[0].text.split('---').pop().trim())
}).on('close', () => process.exit(0))
`
