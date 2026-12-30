// How long the server stands still while one conversation runs: a full conversation (400 items) gets 100 more items,
// and a stand-in for the screen reads the same three answers the real screen reads after each notice (packed to one round per 0.4 s).
// Run: pnpm --filter @rw/server exec node --import tsx ../../scripts/scale/chat-loop.ts
import fs from 'node:fs'
import path from 'node:path'
import { buildApp } from '../../apps/server/src/app.js'
import type { AgentRunner } from '../../apps/server/src/agentChats.js'
// @ts-ignore standalone mjs helpers
import { root, sandboxPath } from './fake-concepts.mjs'
import { loopLag, midMax, RUNS } from './stats.mjs'

const FULL = 400, MORE = 100, EVERY_MS = 30, SCREEN_MS = 400
const base = sandboxPath(path.join(root, '.sandbox', `scale-loop-${process.pid}`))
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
let gap = 0, turns = 0
const runner: AgentRunner = async function* (input) {
  yield { type: 'session', id: `example-${++turns}` }
  for (let i = 0; i < (gap ? MORE : FULL); i++) {
    if (gap) await wait(gap)
    yield i % 2 ? { type: 'text', text: `${i}번째 글. ${'색칠 다항식 $P(G, k)$ 를 견줬습니다. '.repeat(8)}` } : { type: 'tool', tool: 'Read', input: { file_path: `${input.cwd}/README.md` } }
  }
  yield { type: 'result', ok: true, seconds: 1 }
}
const repo = path.join(base, 'sample-research')
fs.cpSync(path.join(root, 'fixtures/sample-research'), repo, { recursive: true, filter: (src) => !src.includes('.build') })
const app = buildApp({ configDir: path.join(base, 'config'), sandbox: true, agentRunner: runner })
const call = async (method: 'GET' | 'POST', url: string, payload?: object) => {
  const r = await app.inject({ method, url, ...(payload && { payload }) })
  if (r.statusCode !== 200) throw new Error(`${url}: ${r.statusCode} ${r.body.slice(0, 200)}`)
  return r
}
try {
  await call('POST', '/api/researches', { path: repo })
  const rid = app.registry.ids()[0]
  const one = async (id: string): Promise<{ state: string; items: unknown[] }> => (await call('GET', `/api/agent-chats/${id}`)).json().chat
  const idle = async (id: string) => { for (let i = 0; i < 400; i++) { if ((await one(id)).state === 'idle') return; await wait(50) } throw new Error('The conversation did not finish') }
  const id: string = (await call('POST', '/api/agent-chats', { rid, text: '예제', scope: { kind: 'project' }, mode: 'edit' })).json().chat.id
  await idle(id)
  const items = (await one(id)).items.length
  gap = EVERY_MS
  const lags: number[] = [], reads: number[] = []
  let bytes = 0
  for (let run = 0; run < RUNS; run++) {
    await wait(200)
    const lag = loopLag()
    await call('POST', `/api/agent-chats/${id}/messages`, { text: '이어서' })
    for (;;) {
      await wait(SCREEN_MS)
      const t = performance.now()
      const [, chat] = await Promise.all([call('GET', '/api/agent-chats'), call('GET', `/api/agent-chats/${id}`), call('GET', '/api/agent-work')])
      reads.push(performance.now() - t); bytes = Buffer.byteLength(chat!.body)
      if (chat!.json().chat.state === 'idle') break
    }
    lags.push(lag())
  }
  console.log(JSON.stringify({ items, more: MORE, chat_bytes: bytes, longest_stop_ms: midMax(lags), screen_round_ms: midMax(reads) }, null, 2))
} finally {
  await app.close()
  fs.rmSync(base, { recursive: true, force: true })
}
process.exit(0)
