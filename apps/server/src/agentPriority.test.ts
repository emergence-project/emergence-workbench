// 앱 고치기 대화의 CPU 순위 (12/29): 진짜 SDK와 ACP 실행기로 가짜 에이전트를 띄워, 에이전트와 그것이 띄운 명령의 순위를 잰다.
// SDK는 가짜로 바꾸지 않는다: 순위를 낮추는 옵션 onProcessSpawned가 SDK의 타입에 없어, SDK가 빼면 여기서 드러나야 한다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentRunner } from './agentRun.js'
import { LOW_PRIORITY } from './threadShare.js'

vi.mock('./agentSandbox.js', () => ({ readRules: () => [], sandboxForRun: async () => undefined }))
vi.mock('./agentExtras.js', () => ({ userConnectors: () => ({}), skillsPluginDir: () => null }))

const { claudeAgentRunner } = await import('./agentRunner.js')
const { acpAgentRunner } = await import('./agentAcp.js')
const { ACP_AGENTS } = await import('./agentKinds.js')

describe.skipIf(process.platform === 'win32')('앱 고치기 대화의 CPU 순위 (12/29)', () => {
  const usual = os.getPriority(), low = Math.max(usual, LOW_PRIORITY)
  let dir = ''
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'priority-'))
    const bin = path.join(dir, 'fake-agent')
    // 뜬 뒤 순위를 바꿀 틈을 주고, 제 순위와 제가 띄운 명령의 순위를 적고 끝난다
    // macOS nice requires a command. Measure the running agent and its child directly.
    const probe = `const { getPriority } = require("node:os"); console.log(getPriority(process.ppid), getPriority())`
    fs.writeFileSync(bin, `#!/bin/sh
sleep 0.3
"$PROBE_NODE" -e '${probe}' > "$PRIORITY_OUT"
exit 1
`, { mode: 0o755 })
    vi.stubEnv('RW_CLAUDE_BIN', bin)
    vi.stubEnv('RW_CODEX_ACP_BIN', bin)
  })
  afterAll(() => { vi.unstubAllEnvs(); fs.rmSync(dir, { recursive: true, force: true }) })

  const measured = async (run: AgentRunner, appChat?: string): Promise<number[]> => {
    const out = path.join(dir, 'out')
    fs.rmSync(out, { force: true })
    try {
      for await (const _ of run({ prompt: 'hi', mode: 'edit', model: 'default', effort: 'medium', cwd: dir, extraDirs: [], brief: '', write: 'notes', canUseTool: async () => ({ allow: true }), signal: new AbortController().signal, env: { PRIORITY_OUT: out, PROBE_NODE: process.execPath }, ...(appChat && { appChat }) })) { /* 가짜는 말하지 않는다 */ }
    } catch { /* 가짜 에이전트는 오류로 끝난다 */ }
    return fs.readFileSync(out, 'utf8').trim().split(' ').map(Number)
  }

  for (const [name, runner] of [
    ['Claude', () => claudeAgentRunner(() => new McpServer({ name: 'fake', version: '0' }))],
    ['Codex', () => acpAgentRunner(ACP_AGENTS.codex, () => undefined)],
  ] as const) {
    it(`${name}: 앱 고치기 대화의 에이전트와 그 명령은 낮은 순위로, 다른 대화는 원래 순위로 돈다`, async () => {
      expect(await measured(runner(), 'chat-1')).toEqual([low, low])
      expect(await measured(runner())).toEqual([usual, usual])
    })
  }
})
