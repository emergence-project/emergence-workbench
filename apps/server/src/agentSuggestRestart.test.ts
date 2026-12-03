// 「다시 제안 중」 · 실패 까닭은 앱을 다시 켜도 남는다 (#936 남은 일 13). 같은 설정 폴더로 앱을 두 번 띄워 본다.
// 다시 쓰는 도중에 앱이 꺼진 것은 남긴 파일에 그 줄을 적어 흉내 낸다 (한 프로세스 안에서는 앞 앱의 실행이 끝까지 돌기 때문)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentRunner } from './agentChats.js'
import { AgentEditStore } from './agentEdits.js'
import { RESTART_WHY, ReviseState } from './agentSuggestRevise.js'
import { buildApp } from './app.js'
import { hashOf } from './fsutil.js'
import { fixture } from './testkit.js'

// 문단은 모두 사람이 쓴 것으로 둔다: 에이전트 쓰기가 모두 제안이 된다
vi.mock('./agentSuggest.js', async (orig) => ({ ...(await orig<typeof import('./agentSuggest.js')>()), humanBlocks: async () => new Set(['Alpha.', 'Beta.', 'Gamma.']) }))

describe('앱을 다시 켜도 다시 제안 상태가 남는다', () => {
  let tmp: string
  let repo: string
  let config: string
  let app: ReturnType<typeof buildApp>
  const RID = 'sample-research'
  const noteFile = 'workbench/notes/talk/note.md'
  const target = { kind: 'note', rid: RID, file: noteFile }
  const NOTE = '# Talk\n\nAlpha.\n\nBeta.\n\nGamma.\n'
  type Held = { id: string; before: string; at: string; chat?: string; revising?: boolean; reviseError?: string; reviseChat?: { id: string; rid: string } }
  const held = async () => (await app.inject({ method: 'GET', url: `/api/agent-edits?scope=${RID}` })).json().suggestions as Held[]
  const one = async (before: string) => (await held()).find((x) => x.before === before)!
  const noteText = () => fs.readFileSync(path.join(repo, noteFile), 'utf8')
  const write = (chat: string | undefined, old: string, next: string) =>
    app.inject({ method: 'POST', url: '/api/agent-edits/write', payload: { target, baseHash: hashOf(noteText()), agent: 'codex', ...(chat && { chat }), edits: [{ old, new: next, reason: 'r' }] } })
  /** 대화는 말만 하고 끝난다: 제안을 바꾸지 않는다 */
  const runner: AgentRunner = async function* () { yield { type: 'text', text: '그대로 두겠습니다.' }; yield { type: 'result', ok: true } }
  const ask = vi.fn(async () => '새 글을 쓰지 못했습니다.')
  const start = () => buildApp({ configDir: config, ask, agentRunner: runner, agentCommits: false })
  const reviseFile = () => ReviseState.fileFor(AgentEditStore.fileFor(config, undefined))

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-suggest-restart-'))
    repo = path.join(tmp, RID)
    config = path.join(tmp, 'config')
    fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
    fs.mkdirSync(path.join(repo, 'workbench/notes/talk'), { recursive: true })
    fs.writeFileSync(path.join(repo, noteFile), NOTE)
    fs.mkdirSync(config, { recursive: true })
    app = start()
    expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
  })
  afterAll(async () => {
    await app.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  it('실패 까닭은 그대로, 한 번짜리 실행이 고치던 것은 실패로, 대화에 맡긴 것은 그 대화가 끝났으면 「바꾸지 않고 끝남」으로', async () => {
    // 첫 앱: 대화 없는 제안 셋. Alpha는 의견을 보냈는데 한 번짜리 실행의 답에 새 글이 없어 실패한다
    for (const [old, next] of [['Alpha.', 'Alpha, sharper.'], ['Beta.', 'Beta, sharper.'], ['Gamma.', 'Gamma, sharper.']]) expect((await write(undefined, old!, next!)).statusCode).toBe(200)
    const alpha = await one('Alpha.')
    expect((await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions/opinion', payload: { id: alpha.id, text: '더 짧게' } })).statusCode).toBe(200)
    await vi.waitFor(async () => expect((await one('Alpha.')).reviseError).toBeTruthy())
    const why = (await one('Alpha.')).reviseError
    const beta = await one('Beta.'), gamma = await one('Gamma.')
    await app.close()

    // 앱이 꺼질 때 Beta는 대화(지금은 없는 대화)가, Gamma는 한 번짜리 실행이 다시 쓰던 중이었다
    const saved = JSON.parse(fs.readFileSync(reviseFile(), 'utf8')) as { revising?: Record<string, unknown>; failed: Record<string, unknown> }
    expect(saved.failed[alpha.id]).toMatchObject({ why })
    saved.revising = { [beta.id]: { chat: { id: 'gone-chat', rid: RID }, at: beta.at }, [gamma.id]: { at: gamma.at } }
    fs.writeFileSync(reviseFile(), JSON.stringify(saved))

    // 다시 켠 앱
    app = start()
    expect((await one('Alpha.')).reviseError).toBe(why)
    expect((await one('Gamma.'))).toMatchObject({ reviseError: RESTART_WHY() })
    expect((await one('Gamma.')).revising).toBeUndefined()
    // 대화에 맡긴 것: 켜자마자는 다시 쓰는 중, 그 대화가 없으니 잠잠한 뒤 「바꾸지 않고 끝남」과 그 대화가 남는다
    await vi.waitFor(async () => expect((await one('Beta.')).reviseError).toContain('바꾸지 않고'), { timeout: 5000 })
    expect(await one('Beta.')).toMatchObject({ reviseChat: { id: 'gone-chat', rid: RID } })
    expect((await one('Beta.')).revising).toBeUndefined()
    expect(noteText()).toBe(NOTE)

    // 거절하면 까닭도 지워지고, 다 비면 남긴 파일도 없어진다
    for (const s of await held()) expect((await app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: s.id, take: false } })).statusCode).toBe(200)
    expect(fs.existsSync(reviseFile())).toBe(false)
  })
})
