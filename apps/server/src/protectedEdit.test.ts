// 보호 목록을 설정에서 고치기 (할 일 33): PR을 열고, 본 커밋만 합치고, 에이전트는 부르지 못한다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Fastify from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PROTECTED_LIST_FILE, protectedGroups, protectedPaths } from '@rw/core'
import { appFile } from './agentPaths.js'
import { sampleAppWork, type AppWork } from './appWorktree.js'
import { editBody, protectedEditor } from './protectedEdit.js'
import { registerProtectedEdit } from './routes/protectedEdit.js'

const md = fs.readFileSync(appFile(PROTECTED_LIST_FILE), 'utf8')
let tmp: string, main: string, merged: unknown[], submitted: string[], open: boolean
beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-protected-')); main = md; merged = []; submitted = []; open = true })
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

const work = (): AppWork => {
  const base = sampleAppWork(path.join(tmp, 'work'))
  return {
    ...base,
    async prepare(id) {
      const r = await base.prepare(id)
      fs.mkdirSync(path.dirname(path.join(r.dir, PROTECTED_LIST_FILE)), { recursive: true })
      fs.writeFileSync(path.join(r.dir, PROTECTED_LIST_FILE), main)
      return r
    },
    async submit(dir) { submitted.push(fs.readFileSync(path.join(dir, PROTECTED_LIST_FILE), 'utf8')); return { number: 1, url: 'https://example.com/1', created: true } },
    async checks() { return open ? { pr: 1, checks: [], done: true, ok: true } : { checks: [], done: false, ok: false } },
    async risk() { return { number: 1, head: 'abc', files: [PROTECTED_LIST_FILE] } },
    async merge(_d, _b, o) { merged.push(o); return { number: 1, sha: 's' } },
  }
}
const groups = () => { const g = protectedGroups(md).map((x) => [...x.paths]); g[1]!.push('docs/release-contract.md'); return g }
const editor = () => protectedEditor(tmp, work(), { regen: async () => undefined })

describe('보호 목록을 설정에서 고치기', () => {
  it('저장하면 목록을 고친 PR을 열고, 화면이 본 커밋만 합친다', async () => {
    const e = editor()
    expect(e.save(groups()).edit).toMatchObject({ state: 'opening', added: ['docs/release-contract.md'], removed: [] })
    expect(() => e.save(groups())).toThrow()
    await e.idle()
    expect(protectedPaths(submitted[0]!)).toContain('docs/release-contract.md')
    expect((await e.status()).edit).toMatchObject({ state: 'waiting', head: 'abc', ci: 'ok' })
    await e.merge('abc')
    expect(merged).toEqual([{ riskOk: 'abc' }])
    expect(await e.status()).toEqual({ edit: null })
  })
  it('main의 목록이 다르면 올리지 않고, 치운 뒤 다시 고칠 수 있다', async () => {
    main = md.replaceAll('`goals/`', '`goals/`, `new/`')
    const e = editor()
    e.save(groups())
    await e.idle()
    expect(submitted).toEqual([])
    expect((await e.status()).edit?.state).toBe('failed')
    expect(await e.dismiss()).toEqual({ edit: null })
  })
  it('GitHub에서 닫은 PR은 사라진다', async () => {
    const e = editor()
    e.save(groups())
    await e.idle()
    open = false
    expect(await e.status()).toEqual({ edit: null })
  })
  it('PR 설명의 허락 줄이 CI(scripts/ci/protected.mjs)의 꼴이다', () => expect(editBody(['a/'], [], '2026-12-05')).toMatch(/^허락:[ \t]*\S/m))
  it('화면의 머리가 없거나 에이전트의 표시가 있으면 거절한다', async () => {
    const app = Fastify()
    app.setErrorHandler((e: Error & { status?: number; statusCode?: number }, _r, reply) => reply.status(e.status ?? e.statusCode ?? 500).send({ error: e.message }))
    registerProtectedEdit(app, tmp, work())
    for (const headers of [{}, { 'x-rw-screen': '1', 'x-rw-agent': 'claude-code' }]) {
      const r = await Promise.all([
        app.inject({ method: 'PUT', url: '/api/agent-guide/protected/edit', headers, payload: { groups: groups() } }),
        app.inject({ method: 'POST', url: '/api/agent-guide/protected/merge', headers, payload: { head: 'abc' } }),
        app.inject({ method: 'DELETE', url: '/api/agent-guide/protected/edit', headers }),
      ])
      expect(r.map((x) => x.statusCode)).toEqual([403, 403, 403])
    }
    await app.close()
  })
})
