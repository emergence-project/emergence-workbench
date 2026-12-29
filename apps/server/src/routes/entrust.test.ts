// 맡긴 명세의 길 (명세 137 PR 2): 화면의 사용자만 쓰고, 앱 문서는 화면이 받는 답으로 읽는다. 흐름은 entrust.test.ts
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Fastify from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppDocsReader } from '../appDocs.js'
import { fixture, SPEC, specText } from '../appDocsWrite.fixture.js'
import type { AppDocsWriter } from '../appDocsWrite.js'
import { KEY_HEADER } from '../appKey.js'
import { registerAppDocs } from './appDocs.js'
import type { RouteContext } from './context.js'
import { mainCi, registerAppEntrust, registerEntrust } from './entrust.js'

// 길 안에서 만든 쓰기는 답한 뒤에도 뒤에서 PR을 연다(작업 폴더 복제): 임시 폴더를 지우기 전에 기다린다
const writers: AppDocsWriter[] = []
vi.mock('../appDocsWrite.js', async (orig) => {
  const real = await orig<typeof import('../appDocsWrite.js')>()
  return { ...real, appDocsWriter: (d: Parameters<typeof real.appDocsWriter>[0]) => { const w = real.appDocsWriter(d); writers.push(w); return w } }
})

let dir: string
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-entrust-route-')) })
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('화면의 길', () => {
  it('main의 검사는 취소된 것을 건너뛰고 마지막으로 끝난 것을 본다 (C6)', async () => {
    const of = (...c: string[]) => mainCi(async () => JSON.stringify(c.map((conclusion) => ({ conclusion }))), dir)
    expect(await of('cancelled', 'success', 'failure')).toBe('ok')
    expect(await of('failure', 'success')).toBe('fail')
    expect(await of()).toBe('unknown')
  })

  it('에이전트는 고르거나 시작하거나 멈추지 못한다', async () => {
    const app = Fastify(), docs = { facts: async () => null, file: async () => null } as unknown as AppDocsReader
    app.setErrorHandler((e: Error & { status?: number }, _q, r) => { void r.status(e.status ?? 500).send({ error: e.message }) })
    registerEntrust(app, { opts: { configDir: dir }, agentChats: undefined } as unknown as RouteContext, { docs, list: async () => { throw new Error('쓰지 않음') }, root: dir, gh: async () => '[]', refresh: async () => {} })
    const call = (method: 'PUT' | 'POST', url: string, payload: object, headers: Record<string, string>) => app.inject({ method, url, payload, headers }).then((r) => r.statusCode)
    for (const headers of [{}, { 'x-rw-screen': '1', 'x-rw-agent': 'a' }] as Record<string, string>[]) {
      expect(await call('PUT', '/api/entrust', { list: [] }, headers)).toBe(403)
      for (const act of ['start', 'stop', 'read']) expect(await call('POST', '/api/entrust/act', { act }, headers)).toBe(403)
    }
    expect((await app.inject('/api/entrust')).json()).toEqual({ list: [], run: null, report: null, goals: [] })
    expect((await app.inject('/api/entrust/unread')).json()).toEqual({ at: null, wait: null })
    await app.close()
  })

  it('실제 앱의 길: 안에서 /api/app-docs를 불러 창 열쇠를 붙이고, 아직 합치지 않은 승인 취소까지 얹힌 목록으로 고른다', async () => {
    const text = specText('- 2026-12-25 「승인」', { status: '' })
      .replace('- **정할 것.** 아래 물음.', '- **정할 것.** 없음.').replace(/\n\*\*정할 것\.\*\*\n- Q1[^]*?(?=\*\*방법)/, '\n**변경.**\n- PR 1: 첫 조각\n- PR 2: 둘째 조각\n\n')
    const f = fixture({ [SPEC]: text })
    const app = Fastify(), key = 'window-key'
    // 앱처럼 창 열쇠가 없으면 거절한다
    app.addHook('onRequest', async (req, reply) => { if (req.url === '/api/app-docs' && req.headers[KEY_HEADER] !== key) return reply.status(401).send({ error: 'key' }) })
    app.setErrorHandler((e: Error & { status?: number }, _q, r) => { void r.status(e.status ?? 500).send({ error: e.message }) })
    const ctx = { opts: { configDir: f.config, appRepo: { root: f.root, running: 'x' }, key }, registry: { workFolder: undefined } } as unknown as RouteContext
    try {
      registerAppDocs(app, ctx, undefined, f.work, async () => '[]')
      expect(registerAppEntrust(app, { ...ctx, opts: { ...ctx.opts, sandbox: true } } as RouteContext, f.work)).toBeUndefined()
      expect(registerAppEntrust(app, ctx, f.work, async () => '[]')).toBeDefined()
      expect((await app.inject('/api/app-docs')).statusCode).toBe(401)
      const put = () => app.inject({ method: 'PUT', url: '/api/entrust', headers: { 'x-rw-screen': '1' }, payload: { list: [SPEC] } })
      const r = await put()
      expect(r.json()).toMatchObject({ list: [{ path: SPEC, title: '5 보기 명세', next: { unit: 'PR 1', name: '첫 조각' }, open: [{ unit: 'PR 1' }, { unit: 'PR 2' }] }] })
      const file = await app.inject({ url: `/api/app-docs/file?path=${encodeURIComponent(SPEC)}` })
      const cancel = await app.inject({ method: 'POST', url: '/api/app-docs/write', headers: { 'x-rw-screen': '1' }, payload: { op: 'cancel', path: SPEC, hash: file.json().hash } })
      expect(cancel.statusCode, cancel.body).toBe(200)
      expect((await app.inject('/api/entrust')).json().list[0]).toMatchObject({ state: 'stop', why: expect.stringContaining('승인하지 않은'), open: [] })
    } finally { await app.close(); for (const w of writers.splice(0)) await w.idle(); f.clean() }
  }, 30_000)
})
