// 보호 목록을 설정에서 고치기 (할 일 33): PR을 열고, 합치지는 않고, 에이전트는 부르지 못한다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Fastify from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { askRules, PROTECTED_LIST_FILE, protectedGroups, protectedPaths } from '@rw/core'
import { appFile } from './agentPaths.js'
import { sampleAppWork, type AppWork } from './appWorktree.js'
import { editBody, listPathOf, protectedEditor } from './protectedEdit.js'
import { registerProtectedEdit } from './routes/protectedEdit.js'

const md = fs.readFileSync(appFile(PROTECTED_LIST_FILE), 'utf8')
let tmp: string, main: string, submitted: string[], open: boolean
beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-protected-')); main = md; submitted = []; open = true })
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

const work = (): AppWork => {
  const base = sampleAppWork(path.join(tmp, 'agent-worktrees'))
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
    async merge() { throw new Error('앱은 합치지 않는다') },
  }
}
// 목록에 무엇이 있든 되게, 목록에 없는 있는 파일을 더한다
const NEW = ['docs/repo-format.md', 'README.md', 'package.json'].find((p) => !protectedPaths(md).includes(p))!
const groups = (add = NEW) => { const g = protectedGroups(md).map((x) => [...x.paths]); g[1]!.push(add); return g }
const editor = (files: string[] = []) => protectedEditor(tmp, work(), { regen: async () => undefined, changed: async () => [PROTECTED_LIST_FILE, '.claude/settings.json', ...files] })

describe('보호 목록을 설정에서 고치기', () => {
  it('저장하면 목록을 고친 PR을 열고, GitHub에서 닫거나 합치면 사라진다', async () => {
    const e = editor()
    expect(e.save(groups()).edit).toMatchObject({ state: 'opening', added: [NEW], removed: [] })
    expect(() => e.save(groups())).toThrow()
    await e.idle()
    expect(protectedPaths(submitted[0]!)).toContain(NEW)
    expect((await e.status()).edit).toMatchObject({ state: 'waiting', pr: 1, ci: 'ok' })
    await expect(e.dismiss()).rejects.toThrow()
    open = false
    expect(await e.status()).toEqual({ edit: null })
  })
  it('읽지 못하는 설정은 바꾸지 않고 올리지 않는다', async () => {
    for (const bad of [{ sandbox: true }, { sandbox: null }, { sandbox: [] }, { sandbox: { filesystem: { denyWrite: 'x' } } }, { permissions: { ask: 'x' } }]) {
      open = false
      let file = ''
      const e = protectedEditor(tmp, { ...work(), async prepare(id) {
        const r = await work().prepare(id)
        file = path.join(r.dir, '.claude/settings.json')
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, JSON.stringify(bad))
        return r
      } }, { changed: async () => [PROTECTED_LIST_FILE] })
      e.save(groups())
      await e.idle()
      const name = JSON.stringify(bad)
      expect(submitted, name).toEqual([])
      expect(fs.readFileSync(file, 'utf8')).toBe(name)
      expect((await e.status()).edit, name).toMatchObject({ state: 'failed', error: expect.stringContaining('settings.json') })
      await e.dismiss()
    }
  })
  it('묻기 규칙과 셸 쓰기 막기를 고친 목록에 함께 맞추고, 목록에서 만들지 않은 줄은 둔다 (12/25)', async () => {
    const e = protectedEditor(tmp, {
      ...work(),
      async prepare(id) {
        const r = await work().prepare(id), was = protectedPaths(md)
        fs.mkdirSync(path.join(r.dir, '.claude'), { recursive: true })
        fs.writeFileSync(path.join(r.dir, '.claude/settings.json'), JSON.stringify({ permissions: { allow: ['Read'], ask: [...askRules(was), 'Bash(git push *)', 'Edit(/by-hand)'] }, sandbox: { enabled: true, filesystem: { allowWrite: ['x'], denyWrite: [...was.map((p) => p.replace(/\/$/, '')), 'by-hand'] } } }))
        return r
      },
      async submit(dir) { submitted.push(fs.readFileSync(path.join(dir, '.claude/settings.json'), 'utf8')); return { number: 1, url: 'https://example.com/1', created: true } },
    }, { changed: async () => [PROTECTED_LIST_FILE, '.claude/settings.json'] })
    const OFF = '.agents/forms/spec.md', next = groups().map((g) => g.filter((p) => p !== OFF))
    expect(e.save(next).edit).toMatchObject({ added: [NEW], removed: [OFF] })
    await e.idle()
    const s = JSON.parse(submitted[0]!), now = next.flat()
    expect(s.permissions).toEqual({ allow: ['Read'], ask: [...askRules(now), 'Bash(git push *)', 'Edit(/by-hand)'] })
    expect(s.sandbox).toEqual({ enabled: true, filesystem: { allowWrite: ['x'], denyWrite: [...now.map((p) => p.replace(/\/$/, '')), 'by-hand'] } })
    expect(submitted[0]).toContain(`Edit(/${NEW})`)
    expect(submitted[0]).not.toContain(OFF)
  })
  it('main의 목록이 다르면 올리지 않고, 치운 뒤 다시 고칠 수 있다', async () => {
    open = false
    main = md.replaceAll('`.agents/goals/`', '`.agents/goals/`, `new/`')
    const e = editor()
    e.save(groups())
    await e.idle()
    expect(submitted).toEqual([])
    expect((await e.status()).edit?.state).toBe('failed')
    expect(await e.dismiss()).toEqual({ edit: null })
  })
  it('목록과 관계없는 파일이 바뀌었으면 올리지 않는다', async () => {
    open = false
    const e = editor(['apps/server/src/agentPolicy.ts'])
    e.save(groups())
    await e.idle()
    expect(submitted).toEqual([])
    expect((await e.status()).edit?.error).toContain('agentPolicy.ts')
  })
  it('없는 경로와 대소문자가 다른 경로는 거절한다', () => {
    for (const p of ['Docs/', 'nothing-here/', 'docs.d']) expect(() => editor().save(groups(p)), p).toThrow()
  })
  it('올리기 전에 실패했으면 GitHub에 묻지 않고 치울 수 있다', async () => {
    const w = { ...work(), prepare: async () => { throw new Error('오프라인') }, checks: async () => { throw new Error('gh: not logged in') } }
    const e = protectedEditor(tmp, w)
    e.save(groups())
    await e.idle()
    expect((await e.status()).edit).toMatchObject({ state: 'failed', error: '오프라인' })
    expect(await e.dismiss()).toEqual({ edit: null })
  })
  it('깨진 기록은 실패로 보이고 치울 수 있다', async () => {
    fs.writeFileSync(path.join(tmp, 'protected-edit.json'), '{"id":')
    const e = editor()
    expect((await e.status()).edit?.state).toBe('failed')
    expect(await e.dismiss()).toEqual({ edit: null })
  })
  it('앱이 다시 시작해도 이미 연 PR을 찾는다', async () => {
    const dir = path.join(tmp, 'agent-worktrees', 'x')
    fs.writeFileSync(path.join(tmp, 'protected-edit.json'), JSON.stringify({ id: 'x', dir, branch: 'claude/app-x', state: 'opening', pushing: true, added: ['a/'], removed: [] }))
    expect((await editor().status()).edit).toMatchObject({ state: 'waiting', pr: 1 })
  })
  it('묶음 설명만 바꿔도 PR을 열고, 설명에 바뀐 설명을 적는다', async () => {
    const e = editor()
    const g = protectedGroups(md)
    const labels = g.map((x, i) => (i === 0 ? `${x.ko} 고침` : x.ko))
    expect(e.save(g.map((x) => [...x.paths]), labels).edit).toMatchObject({ added: [], removed: [], relabeled: [{ from: g[0]!.ko, to: `${g[0]!.ko} 고침` }] })
    await e.idle()
    expect(protectedGroups(submitted[0]!).map((x) => x.ko)).toEqual(labels)
    expect(editBody([], [], '2026-12-08', [{ from: 'a', to: 'b' }])).toContain('「a」 → 「b」')
  })
  it('바뀐 것이 없거나 설명에 쓸 수 없는 글자가 있으면 거절한다', () => {
    const g = protectedGroups(md)
    expect(() => editor().save(g.map((x) => [...x.paths]), g.map((x) => x.ko))).toThrow()
    expect(() => editor().save(g.map((x) => [...x.paths]), g.map((x, i) => (i ? x.ko : 'a: `b`')))).toThrow()
  })
  it('고른 폴더를 저장소 기준이나 ~/ 꼴로 바꾸고, 저장소 자체와 바깥은 거절한다', () => {
    expect(listPathOf('/r/repo/docs/ports', '/r/repo', '/r')).toBe('docs/ports/')
    expect(listPathOf('/r/.config/x', '/r/repo', '/r')).toBe('~/.config/x/')
    expect(listPathOf('/r/repo', '/r/repo', '/r')).toBeNull()
    expect(listPathOf('/elsewhere/x', '/r/repo', '/r')).toBeNull()
  })
  it('PR 설명의 허락 줄이 CI(scripts/ci/protected.mjs)의 꼴이다', () => expect(editBody(['a/'], [], '2026-12-05')).toMatch(/^허락:[ \t]*\S/m))
  it('화면의 머리가 없거나 에이전트의 표시가 있으면 거절한다', async () => {
    const app = Fastify()
    app.setErrorHandler((e: Error & { status?: number; statusCode?: number }, _r, reply) => reply.status(e.status ?? e.statusCode ?? 500).send({ error: e.message }))
    registerProtectedEdit(app, tmp, work())
    for (const headers of [{}, { 'x-rw-screen': '1', 'x-rw-agent': 'claude-code' }]) {
      const r = await Promise.all([
        app.inject({ method: 'PUT', url: '/api/agent-guide/protected/edit', headers, payload: { groups: groups() } }),
        app.inject({ method: 'DELETE', url: '/api/agent-guide/protected/edit', headers }),
        app.inject({ method: 'POST', url: '/api/agent-guide/protected/pick', headers }),
      ])
      expect(r.map((x) => x.statusCode)).toEqual([403, 403, 403])
    }
    await app.close()
  })
})
