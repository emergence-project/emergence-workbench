// 도는 앱의 버전을 에이전트에게 알리기 (11/29 0½단계): GET /api/app/version, 앱 고치기 · 중앙 대화의 차례 머리, app_merge의 답
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunEvent, RunInput } from './agentRun.js'
import { buildApp } from './app.js'
import { VERSION_MARK } from './appVersion.js'
import { sampleAppWork } from './appWorktree.js'

let tmp = ''
let app: ReturnType<typeof buildApp>
let first = '', second = ''
const prompts: { appChat?: string | undefined; central?: boolean | undefined; prompt: string }[] = []
const runner: AgentRunner = async function* (input: RunInput): AsyncGenerator<RunEvent> {
  prompts.push({ appChat: input.appChat, central: input.central, prompt: input.prompt })
  yield { type: 'session', id: `s-${prompts.length}` }
  yield { type: 'result', ok: true }
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-version-route-'))
  const origin = path.join(tmp, 'origin.git'), root = path.join(tmp, 'app')
  execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', origin])
  execFileSync('git', ['clone', '--quiet', origin, root], { stdio: 'ignore' })
  const g = (...a: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8' }).trim()
  g('checkout', '--quiet', '-b', 'main')
  g('commit', '--quiet', '--allow-empty', '-m', '첫 업데이트 (#1)')
  first = g('rev-parse', 'HEAD')
  g('push', '--quiet', '-u', 'origin', 'main')
  g('commit', '--quiet', '--allow-empty', '-m', '둘째 (#2)')
  second = g('rev-parse', 'HEAD')
  g('push', '--quiet', 'origin', 'main')
  // 도는 앱은 첫 커밋이고 저장소는 둘째까지 받았다 (다시 시작 전)
  const steps = { install: async () => {}, build: async () => {}, restart: () => false, canRestart: () => false }
  app = buildApp({ configDir: path.join(tmp, 'config'), appRepo: { root, running: first, steps }, agentRunner: runner, agentApp: sampleAppWork(path.join(tmp, 'wt')) })
})
afterAll(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

const chat = async (id: string) => (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat

describe('도는 앱의 버전 알리기', () => {
  it('GET /api/app/version: 도는 커밋과 업데이트 번호, main보다 몇 개 뒤인지와 한 줄', async () => {
    const r = (await app.inject({ method: 'GET', url: '/api/app/version' })).json()
    expect(r).toMatchObject({ enabled: true, version: { running: { commit: first.slice(0, 7), pr: 1 }, main: { commit: second.slice(0, 7), pr: 2 }, behind: 1 } })
    expect(r.version.work).toBeUndefined()
    expect(r.version.line).toContain(`${VERSION_MARK} Running app = ${first.slice(0, 7)} (#1), 1 commit behind main (${second.slice(0, 7)}, #2).`)
    // 중앙은 앱 저장소 자신이 작업 폴더다
    const c = (await app.inject({ method: 'GET', url: '/api/app/version?central=1' })).json()
    expect(c.version.work).toMatchObject({ commit: second.slice(0, 7), branch: 'main', behind: 0, ahead: 0 })
    // 모르는 대화를 물으면 작업 사본 없이 답한다
    expect((await app.inject({ method: 'GET', url: '/api/app/version?chat=none' })).json().version.work).toBeUndefined()
  })

  it('앱 고치기 · 중앙 대화의 첫 지시 앞에 버전 한 줄이 붙고, 화면에 보이는 사용자의 글은 그대로다', async () => {
    prompts.length = 0
    const res = await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: '_app', text: '버튼 색을 고쳐 줘' } })
    expect(res.statusCode, res.body).toBe(200)
    const made = res.json().chat
    await vi.waitFor(() => expect(prompts.some((p) => p.appChat === made.id)).toBe(true))
    const p = prompts.find((x) => x.appChat === made.id)!
    expect(p.prompt.startsWith(`${VERSION_MARK} Running app = ${first.slice(0, 7)} (#1), 1 commit behind main`)).toBe(true)
    expect(p.prompt.endsWith('버튼 색을 고쳐 줘')).toBe(true)
    await vi.waitFor(async () => expect((await chat(made.id)).state).toBe('idle'))
    const shown = (await chat(made.id)).items.filter((it: { kind: string }) => it.kind === 'user')
    expect(shown.map((it: { text: string }) => it.text)).toEqual(['버튼 색을 고쳐 줘'])

    expect((await app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '지금 무엇이 돌고 있어?' } })).statusCode).toBe(200)
    await vi.waitFor(() => expect(prompts.some((x) => x.central)).toBe(true))
    expect(prompts.find((x) => x.central)!.prompt.startsWith(`${VERSION_MARK} Running app = ${first.slice(0, 7)} (#1)`)).toBe(true)
  })

  it('app_merge: 합친 커밋이 도는 앱에 아직 없다고 답하고, 대화에도 그렇게 남긴다', async () => {
    const made = (await app.inject({ method: 'POST', url: '/api/agent-chats', payload: { rid: '_app', text: '글자를 고쳐 줘' } })).json().chat
    await vi.waitFor(async () => expect((await chat(made.id)).state).toBe('idle'))
    expect((await app.inject({ method: 'POST', url: `/api/agent-chats/${made.id}/app/submit`, payload: { title: '글자 고침', body: 'b' } })).statusCode).toBe(200)
    const m = await app.inject({ method: 'POST', url: `/api/agent-chats/${made.id}/app/merge`, payload: {} })
    expect(m.statusCode).toBe(200)
    expect(m.json()).toMatchObject({ number: 234, inApp: false })
    expect(m.json().running).toContain(`Running app = ${first.slice(0, 7)} (#1)`)
    const items = (await chat(made.id)).items
    expect(items.at(-1).text).toMatch(/아직 도는 앱에는 없습니다|not in the running app yet/)
  })
})
