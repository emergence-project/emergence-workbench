// 앱 비밀번호를 묻는 일의 표 (명세 140): 표의 일은 비밀번호 없이 하지 않고(C1 · C3), 표 밖의 일에는 묻지 않는다(C7)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { InjectOptions } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASSWORD_FIELD } from '@rw/core/contract/appPassword'
import { buildApp } from './app.js'
import type { AppPassword } from './appPassword.js'
import { ACCOUNTS_PAGE, PASSWORD_ROUTES } from './appPasswordGuard.js'
import { asUser, fastPassword, SCREEN, TEST_PASSWORD } from './testPassword.js'

/** 요청에 따라 묻는 일: 묻는 몸(ask)과 묻지 않는 몸(free) */
const BODIES: Record<string, { ask: object; free: object }> = {
  'PUT /api/settings/ai-key/use': { ask: { provider: 'claude' }, free: { provider: null } },
}

let dir = ''
let app: ReturnType<typeof buildApp>
let password: AppPassword
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-pwguard-'))
  password = fastPassword(dir)
  app = buildApp({ configDir: dir, appPassword: password, sandbox: true })
})
afterEach(async () => { await app.close(); fs.rmSync(dir, { recursive: true, force: true }) })

const rows = Object.keys(PASSWORD_ROUTES)
const call = (route: string, headers: Record<string, string>, extra: object = {}) => {
  const [method, url] = route.split(' ')
  return app.inject({ method: method as NonNullable<InjectOptions['method']>, url: (url ?? '').replace(/:\w+/g, 'x'), headers, payload: { ...BODIES[route]?.ask, ...extra } })
}
const why = (r: { json(): { password?: { why: string } } }) => r.json().password?.why

describe('앱 비밀번호를 묻는 일의 표', () => {
  it.each(rows)('%s: 비밀번호가 없거나 틀리면 하지 않는다 (C1 · C3)', async (route) => {
    // 정하지 않았으면 먼저 정하게 한다
    const unset = await call(route, SCREEN, { [PASSWORD_FIELD]: TEST_PASSWORD })
    expect([unset.statusCode, why(unset)]).toEqual([403, 'unset'])
    await asUser(app)
    const missing = await call(route, SCREEN)
    expect([missing.statusCode, why(missing)]).toEqual([403, 'missing'])
    const wrong = await call(route, SCREEN, { [PASSWORD_FIELD]: 'wrong-password' })
    expect([wrong.statusCode, why(wrong)]).toEqual([403, 'wrong'])
  })

  it.each(rows)('%s: 에이전트가 부르면 설정 화면의 링크를 돌려주고, 맞는 비밀번호도 보지 않는다', async (route) => {
    await asUser(app)
    for (const headers of [{}, { ...SCREEN, 'x-rw-agent': 'chat' }]) {
      const r = await call(route, headers, { [PASSWORD_FIELD]: TEST_PASSWORD })
      expect(r.statusCode).toBe(403)
      expect(r.json().error).toContain(ACCOUNTS_PAGE)
      expect(r.json().error).toContain('나머지 일을 계속')
      expect(r.body).not.toContain(TEST_PASSWORD)
    }
  })

  it('돈이 들지 않는다고 아는 쪽이 아니면 모르는 제공자에도 묻는다', async () => {
    await asUser(app)
    for (const provider of ['claude', 'gemini', 'later-provider', undefined]) {
      const r = await app.inject({ method: 'PUT', url: '/api/settings/ai-key/use', headers: SCREEN, payload: { provider } })
      expect(why(r), provider).toBe('missing')
    }
  })

  it('돈이 들지 않는 쪽으로 고르는 데는 묻지 않는다 (C7)', async () => {
    for (const [route, b] of Object.entries(BODIES)) {
      const [method, url] = route.split(' ')
      const r = await app.inject({ method: method as NonNullable<InjectOptions['method']>, url: (url ?? '').replace(/:\w+/g, 'x'), headers: SCREEN, payload: b.free })
      expect(why(r), route).toBeUndefined()
      expect(r.statusCode, route).toBeLessThan(400)
    }
  })
})
