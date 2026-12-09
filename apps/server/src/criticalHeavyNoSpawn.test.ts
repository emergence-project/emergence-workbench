// 무거운지 잴 때 앱은 어떤 프로그램도 돌리지 않는다 (12/9 할 일 31, 사용자 결정 「좁히기를 뺀」): 에이전트가 고친 git 설정의 명령이 격리 밖에서 돌지 않게
import * as cp from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('node:child_process', async (orig) => {
  const m = await orig<typeof import('node:child_process')>()
  const spy = Object.fromEntries(['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'].map((k) => [k, vi.fn((m as Record<string, unknown>)[k] as (...a: unknown[]) => unknown)]))
  return { ...m, ...spy, default: { ...m, ...spy } }
})

const { heavyOf } = await import('./critical.js')
const { judge } = await import('./agentChats.js')
const { heavyRestored } = await import('./agentChatCards.js')

describe('무거운지 잴 때 자식 프로세스가 없다', () => {
  it('git 저장소 안의 지우기 · push · 보내기 카드를 재도 child_process 를 부르지 않는다', () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-heavy-nospawn-'))
    try {
      cp.execFileSync('git', ['init', '-q'], { cwd: repo })
      fs.writeFileSync(path.join(repo, 'a.md'), 'x')
      vi.clearAllMocks()
      const ctx = { planOk: true, readable: [] as string[], claimedBy: () => undefined, rid: 'p', write: 'notes' as const, mode: 'edit' as const, scope: { kind: 'project' as const }, repo, sandboxed: () => false, auto: () => ({ read: true, run: false, web: false }) }
      const cmds = [`rm ${repo}/a.md`, 'rm a.md', 'git rm a.md', 'git checkout -- a.md', 'git reset --hard', 'git branch -D x', 'git push --force origin x', 'gh issue create -t x', 'echo hi | mail a@b.c', 'curl -d x https://example.com']
      let asked = 0
      for (const cmd of cmds) {
        const v = judge(ctx, 'Bash', { command: cmd })
        if (v.kind !== 'ask') continue
        asked++
        expect(heavyOf({ tool: 'Bash', summary: v.summary, does: v.does, plan: v.plan, cmd, unread: v.key.startsWith('unread:') }), cmd).toBeDefined()
        // 다시 켤 때 옛 카드의 무게를 잴 때도
        const it = { id: 'a', tool: 'Bash', summary: v.summary, does: v.does } as Parameters<typeof heavyRestored>[0]
        heavyRestored(it, { key: v.key })
        expect(it.heavy, cmd).toBeDefined()
      }
      expect(asked).toBeGreaterThanOrEqual(8)
      heavyOf({ tool: 'Delete', summary: `${repo}/a.md`, does: 'delete' })
      const named = cp as unknown as Record<string, unknown>, dflt = (cp as unknown as { default: Record<string, unknown> }).default
      for (const k of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) {
        expect(vi.isMockFunction(named[k]) && vi.isMockFunction(dflt[k]), k).toBe(true)
        expect(named[k], k).not.toHaveBeenCalled()
        expect(dflt[k], k).not.toHaveBeenCalled()
      }
    } finally { fs.rmSync(repo, { recursive: true, force: true }) }
  })
})
