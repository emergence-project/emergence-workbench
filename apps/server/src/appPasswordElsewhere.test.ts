// 앱 비밀번호가 표 밖에서 하지 않는 것 (명세 140): 대화 기록과 에이전트에게 보낸 글에 남지 않고(C5), 표 밖의 일에는 묻지 않는다(C7)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { InjectOptions } from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PASSWORD_FIELD } from '@rw/core/contract/appPassword'
import type { AgentRunner } from './agentRun.js'
import { buildApp } from './app.js'
import { PASSWORD_ROUTES } from './appPasswordGuard.js'
import { asUser, fastPassword, SCREEN, TEST_PASSWORD } from './testPassword.js'
import { fixture } from './testkit.js'

let dir = ''
let given: string[] = []
/** 에이전트가 받는 것을 모두 적는다 */
const runner: AgentRunner = async function* (input) {
  given.push(JSON.stringify(input))
  yield { type: 'session', id: `s${given.length}` }
  yield { type: 'text', text: 'done' }
  yield { type: 'result', ok: true }
}
const build = () => buildApp({ configDir: dir, appPassword: fastPassword(dir), sandbox: true, agentRunner: runner })
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-pwelse-')); given = [] })
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }) })

/** 폴더 아래 모든 파일의 이름과 글 */
const allText = () => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.name}\n${fs.readFileSync(path.join(f.parentPath, f.name), 'utf8')}`).join('\n')

describe('앱 비밀번호는 표 밖에', () => {
  it('대화 기록과 에이전트에게 보낸 글에 남지 않는다 (C5)', async () => {
    const app = build()
    try {
      await asUser(app)
      const repo = path.join(dir, 'sample-research')
      fs.cpSync(fixture, repo, { recursive: true, filter: (src) => !src.includes('.build') })
      fs.mkdirSync(path.join(repo, '.git'))
      expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).statusCode).toBe(200)
      const wrong = 'typed-by-mistake-141', post = (url: string, payload: object) => app.inject({ method: 'POST', url, headers: SCREEN, payload })
      // 비밀번호 칸이 대화의 요청에 실려 와도 대화가 받기 전에 뺀다
      const made = await post('/api/agent-chats', { rid: 'sample-research', text: '첫째 말', [PASSWORD_FIELD]: TEST_PASSWORD })
      expect(made.statusCode).toBe(200)
      const id: string = made.json().chat.id, chat = async () => (await app.inject({ url: `/api/agent-chats/${id}` })).json().chat
      await vi.waitFor(async () => { expect(given).toHaveLength(1); expect((await chat()).state).toBe('idle') })
      // 대화가 열린 채로 표의 일을 맞게 · 틀리게 부른다
      expect((await app.inject({ method: 'PUT', url: '/api/settings/ai-key', headers: SCREEN, payload: { provider: 'gemini', key: 'AIzaSyEXAMPLE1234', [PASSWORD_FIELD]: TEST_PASSWORD } })).statusCode).toBe(200)
      expect((await app.inject({ method: 'PUT', url: '/api/settings/ai-key', headers: SCREEN, payload: { provider: 'gemini', key: 'AIzaSyEXAMPLE1234', [PASSWORD_FIELD]: wrong } })).statusCode).toBe(403)
      const said = await post(`/api/agent-chats/${id}/messages`, { text: '둘째 말', [PASSWORD_FIELD]: wrong })
      expect(said.statusCode).toBe(200)
      await vi.waitFor(async () => { expect(given).toHaveLength(2); expect((await chat()).state).toBe('idle') })
      const record = JSON.stringify(await chat()), files = allText()
      // 빈 것을 본 것이 아니다: 두 말은 기록과 파일과 에이전트의 글에 있다
      for (const [i, s] of ['첫째 말', '둘째 말'].entries()) { expect(record).toContain(s); expect(files).toContain(s); expect(given[i]).toContain(s) }
      for (const s of [TEST_PASSWORD, wrong]) for (const where of [record, files, given.join('\n')]) expect(where).not.toContain(s)
    } finally { await app.close() }
  })

  it('표 밖의 모든 라우트는 비밀번호를 묻지 않고 지나간다 (C7)', async () => {
    // 꺼 둔 실험 기능의 라우트도 본다
    fs.writeFileSync(path.join(dir, 'config.yaml'), 'researches: []\nplugins:\n  verification:\n    installed: true\n    at: 2026-12-01T00:00:00.000Z\n  dictation:\n    installed: true\n    at: 2026-12-01T00:00:00.000Z\n  app-view:\n    installed: true\n    at: 2026-12-01T00:00:00.000Z\n')
    const app = build()
    // 비밀번호의 문 뒤에 선 문: 여기까지 온 요청은 일을 하지 않고 돌려보낸다 (실제로 켜고 끄고 지우는 라우트도 있다)
    app.addHook('preHandler', async (req, reply) => { if (req.headers['x-stop-here']) return reply.code(418).send({ error: 'stopped' }) })
    try {
      await asUser(app)
      const all: { method: string; url: string }[] = (await app.inject({ url: '/api?all=1' })).json().routes
      const call = async (r: { method: string; url: string }) => app.inject({ method: r.method as NonNullable<InjectOptions['method']>, url: r.url.replace(/:\w+/g, 'x').replace(/\*/g, 'x'), headers: { ...SCREEN, 'x-stop-here': '1' }, ...(r.method === 'GET' || r.method === 'HEAD' ? {} : { payload: {} }) })
      const asked: string[] = [], stopped: string[] = []
      for (const r of all) {
        const name = `${r.method} ${r.url}`, got = await call(r)
        if (got.statusCode !== 418) stopped.push(`${name} ${got.statusCode}`)
        if (got.statusCode === 403 && got.json().password) asked.push(name)
      }
      expect(all.length).toBeGreaterThan(300)
      expect(asked.filter((r) => !(r in PASSWORD_ROUTES))).toEqual([])
      expect(asked.length).toBeGreaterThan(20)
      // 표 밖에서 문 뒤까지 가지 못한 라우트가 없다: 다른 까닭으로 막힌 것을 묻지 않은 것으로 세지 않는다
      expect(stopped.filter((r) => !(r.replace(/ \d+$/, '') in PASSWORD_ROUTES))).toEqual([])
    } finally { await app.close() }
  }, 30_000)
})
