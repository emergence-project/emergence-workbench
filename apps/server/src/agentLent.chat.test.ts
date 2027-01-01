// 수정 권한이 앱 고치기 대화까지 이어지는지 (명세 123 C7): 사용자가 API로 켠 뒤에만, 격리가 실제로 걸린 대화에만 듣는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { AgentRunner, ToolDecision } from './agentRun.js'
import { sampleAppWork } from './appWorktree.js'
import { buildApp } from './app.js'
import { makeRepo, useSampleApp } from './testkit.js'

useSampleApp()
describe.skipIf(process.platform === 'win32')('앱 고치기 대화의 수정 권한', () => {
  it('켠 뒤 격리가 걸린 대화만 고치고, 끄면 다시 막는다', async () => {
    const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-lent-chat-')), repo = fs.realpathSync(makeRepo('lent-chat')), got: ToolDecision[] = []
    const put = (rel: string, text: string) => { const f = path.join(repo, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text) }
    put('workbench/verification.yaml', 'check: [sh, verification/tools/check.sh]\ntools: [verification/tools]\nlean: verification/lean\n')
    put('verification/tools/check.sh', 'x'); put('verification/lean/A.lean', 'x')
    const runner: AgentRunner = async function* (input) {
      yield { type: 'session', id: 's1' }
      if (input.prompt.includes('[boxed]')) input.onSandbox?.(true, true)
      got.push(await input.canUseTool('Write', { file_path: path.join(repo, 'verification/tools/check.sh'), content: 'y' }))
      yield { type: 'result', ok: true }
    }
    const app = buildApp({ configDir: path.join(tmp, 'config'), agentRunner: runner, agentApp: sampleAppWork(path.join(tmp, 'wt')) })
    try {
      const rid = (await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).json().id as string
      expect((await app.inject({ method: 'PUT', url: '/api/plugins/verification', headers: { 'x-rw-screen': '1' }, payload: { installed: true } })).statusCode).toBe(200)
      const check = `/api/researches/${rid}/verification/check`
      const turn = async (text: string) => {
        const id = (await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: '_app', text } })).json().chat.id as string
        await vi.waitFor(async () => expect((await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat.state).toBe('idle'), { timeout: 10_000 })
        return got.at(-1)!.allow
      }
      expect(await turn('[boxed] 켜기 전')).toBe(false)
      const { print } = (await app.inject({ method: 'GET', url: check })).json()
      expect((await app.inject({ method: 'POST', url: `${check}/lend`, payload: { print } })).statusCode).toBe(200)
      expect(await turn('격리 없음')).toBe(false)
      expect(await turn('[boxed] 켠 뒤')).toBe(true)
      expect((await app.inject({ method: 'POST', url: `${check}/unlend`, payload: {} })).statusCode).toBe(200)
      expect(await turn('[boxed] 끈 뒤')).toBe(false)
    } finally { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) }
  }, 30_000)
})
