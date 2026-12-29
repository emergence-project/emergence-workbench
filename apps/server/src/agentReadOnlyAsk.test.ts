// 방 · 토론의 한 번 묻기 (12/29): 멈추면 프로세스도 끝나고, 온전하지 않은 답과 고른 모델이 아닌 모델의 답은 오류다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunEvent, RunInput } from './agentRun.js'
import { readOnlyAsk } from './agentReviewers.js'
import { codexAsk } from './codexCli.js'

const runner = (events: RunEvent[], wait?: (s: AbortSignal) => Promise<void>): { run: AgentRunner; seen: RunInput[] } => {
  const seen: RunInput[] = []
  return { seen, run: async function* (o: RunInput) { seen.push(o); for (const e of events) yield e; await wait?.(o.signal) } }
}
const aborted = (s: AbortSignal) => new Promise<void>((ok) => s.addEventListener('abort', () => ok()))

describe('readOnlyAsk', () => {
  it('쓰다가 거절로 끝난 답은 방 · 토론에서 오류이고, 쓴 글을 짧게 함께 적는다', async () => {
    const { run } = runner([{ type: 'text', text: '판정: 맞음 — 다만' }, { type: 'result', ok: false, error: '거절했습니다' }])
    await expect(readOnlyAsk(run, 'q', '/', { whole: true })).rejects.toThrow(/거절했습니다[\s\S]*판정: 맞음 — 다만/)
    // 검토 카드는 전처럼 쓴 데까지 보인다
    expect(await readOnlyAsk(run, 'q', '/')).toBe('판정: 맞음 — 다만')
  })
  it('고른 모델을 적용하지 못하면 다른 모델의 답을 받지 않는다. 그 밖의 알림은 지나간다', async () => {
    const bad = runner([{ type: 'notice', warn: true, model: true, text: '고른 모델을 적용하지 못했습니다: g' }, { type: 'text', text: '기본 모델의 답' }, { type: 'result', ok: true }])
    await expect(readOnlyAsk(bad.run, 'q', '/', { model: 'g', whole: true })).rejects.toThrow('적용하지 못했습니다: g')
    expect(bad.seen[0]!.signal.aborted).toBe(true)
    expect(await readOnlyAsk(runner([{ type: 'notice', warn: true, text: '새 버전' }, { type: 'text', text: '답' }, { type: 'result', ok: true }]).run, 'q', '/', { whole: true })).toBe('답')
  })
  it('멈추면 실행기의 신호가 끊기고, 쓰다 만 글은 답이 아니다', async () => {
    const ac = new AbortController(), { run, seen } = runner([{ type: 'text', text: '쓰다 만' }], aborted)
    const got = readOnlyAsk(run, 'q', '/', { signal: ac.signal, whole: true })
    await vi.waitFor(() => expect(seen).toHaveLength(1))
    ac.abort()
    await expect(got).rejects.toThrow('멈췄습니다')
    expect(seen[0]!.signal.aborted).toBe(true)
  })
})

describe.skipIf(process.platform === 'win32')('codexAsk', () => {
  let dir = ''
  const old = process.env.RW_CODEX_BIN
  afterEach(() => { if (old === undefined) delete process.env.RW_CODEX_BIN; else process.env.RW_CODEX_BIN = old; fs.rmSync(dir, { recursive: true, force: true }) })
  it('멈추면 종료 신호를 무시하는 codex 프로세스도 끝낸다', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-codex-stop-'))
    const bin = path.join(dir, 'codex'), pid = path.join(dir, 'pid')
    fs.writeFileSync(bin, `#!/usr/bin/env node\nprocess.on('SIGTERM', () => {}); require('fs').writeFileSync(${JSON.stringify(pid)}, String(process.pid)); setInterval(() => {}, 1000)\n`, { mode: 0o755 })
    process.env.RW_CODEX_BIN = bin
    const ac = new AbortController(), got = codexAsk(dir, dir, 'q', undefined, { signal: ac.signal })
    const n = await vi.waitFor(() => { const x = Number(fs.readFileSync(pid, 'utf8')); expect(x).toBeGreaterThan(0); return x }, { timeout: 5000 })
    ac.abort()
    await expect(got).rejects.toThrow('멈췄습니다')
    await vi.waitFor(() => expect(() => process.kill(n, 0)).toThrow(), { timeout: 8000 })
  }, 15000)
})
