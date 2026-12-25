// 앱 저장소에서 도는, 앱을 고치지 않는 Codex가 개발 지침을 읽지 않게 하는 설정과, 연구 저장소의 규칙을 스스로 읽는지 (명세 133, codexCli.ts)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { acpAgentRunner } from './agentAcp.js'
import { ACP_AGENTS } from './agentKinds.js'
import { codexAppGuideArgs, codexAppGuideConfig, codexReadsRules } from './codexCli.js'

let tmp: string
beforeEach(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-codex-guide-')) })
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))
const put = (f: string, t = 'x') => { fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); fs.writeFileSync(path.join(tmp, f), t) }

describe('codexAppGuideConfig', () => {
  it('앱 저장소면 AGENTS.md를 끄고 로컬 .agents/skills를 하나씩 끈다', () => {
    for (const f of ['AGENTS.md', '.agents/rules/working.md', 'packages/core/src/guide.ts', '.agents/skills/rw-pr/SKILL.md', '.agents/skills/rw-feedback/SKILL.md']) put(f)
    const c = codexAppGuideConfig(tmp)
    expect(c?.project_doc_max_bytes).toBe(0)
    expect(c?.skills.config).toEqual(['rw-feedback', 'rw-pr'].map((n) => ({ path: path.join(tmp, '.agents/skills', n, 'SKILL.md'), enabled: false })))
    const args = codexAppGuideArgs(tmp)
    expect(args.slice(0, 2)).toEqual(['-c', 'project_doc_max_bytes=0'])
    expect(args[3]).toBe(`skills.config=[{path=${JSON.stringify(path.join(tmp, '.agents/skills/rw-feedback/SKILL.md'))},enabled=false},{path=${JSON.stringify(path.join(tmp, '.agents/skills/rw-pr/SKILL.md'))},enabled=false}]`)
  })

  it('다른 저장소(연구 저장소)는 그대로 둔다', () => {
    put('AGENTS.md'); put('.agents/skills/mine/SKILL.md')
    expect(codexAppGuideConfig(tmp)).toBeUndefined()
    expect(codexAppGuideArgs(tmp)).toEqual([])
  })

  it('연구 저장소의 AGENTS.md는 스스로 읽는다. 다 읽지 못하거나 끈 저장소면 서버가 넣는다', () => {
    expect(codexReadsRules(tmp)).toBe(false)
    put('AGENTS.md')
    expect(codexReadsRules(tmp)).toBe(true)
    put('AGENTS.md', 'x'.repeat(32 * 1024 + 1))
    expect(codexReadsRules(tmp)).toBe(false)
    put('AGENTS.md'); put('AGENTS.override.md')
    expect(codexReadsRules(tmp)).toBe(false)
    fs.rmSync(path.join(tmp, 'AGENTS.override.md'))
    put('.agents/rules/working.md'); put('packages/core/src/guide.ts')
    expect(codexReadsRules(tmp)).toBe(false)
  })

  it('앱을 고치는 대화는 작업 폴더의 지침을 스스로 읽고, 같은 폴더의 중앙 · 토론 대화는 읽지 않는다', async () => {
    for (const f of ['AGENTS.md', '.agents/rules/working.md', 'packages/core/src/guide.ts', '.agents/skills/rw-pr/SKILL.md']) put(f)
    const bin = path.join(tmp, 'fake-acp'), log = path.join(tmp, 'config.log')
    fs.writeFileSync(bin, `#!/usr/bin/env node
require('fs').writeFileSync(${JSON.stringify(log)}, process.env.CODEX_CONFIG || 'none')
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l); if (!m.method || m.id === undefined) return
  const result = m.method === 'initialize' ? { protocolVersion: 1, agentCapabilities: {} } : m.method === 'session/new' ? { sessionId: 's' } : m.method === 'session/prompt' ? { stopReason: 'end_turn' } : {}
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) + '\\n')
})`, { mode: 0o755 })
    const was = process.env.RW_CODEX_ACP_BIN
    process.env.RW_CODEX_ACP_BIN = bin
    const config = async (kind: { appChat?: string; central?: true; chat?: string }) => {
      const run = acpAgentRunner(ACP_AGENTS.codex, () => undefined)
      for await (const _ of run({ prompt: 'x', mode: 'edit', model: 'default', effort: 'medium', cwd: tmp, extraDirs: [], brief: 'B', write: 'notes', canUseTool: async () => ({ allow: true }), signal: new AbortController().signal, ...kind })) { /* 끝까지 */ }
      return fs.readFileSync(log, 'utf8')
    }
    try {
      expect(await config({ appChat: 'a', chat: 'a' })).toBe('none')
      for (const kind of [{ central: true as const }, { chat: 'debate' }, {}]) expect(JSON.parse(await config(kind))).toEqual(codexAppGuideConfig(tmp))
    } finally { if (was === undefined) delete process.env.RW_CODEX_ACP_BIN; else process.env.RW_CODEX_ACP_BIN = was }
  })
})
