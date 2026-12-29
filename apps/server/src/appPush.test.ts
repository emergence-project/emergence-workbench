import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { appPush, githubSlug, type AppPushIO } from './appPush.js'
import { buildApp } from './app.js'

const tmp: string[] = []
const mk = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'apush-')); tmp.push(d); return d }
afterEach(() => { for (const d of tmp.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
const io = (origin: string | null, push: boolean | Error): AppPushIO => ({ origin: async () => origin, canPush: async () => { if (push instanceof Error) throw push; return push } })

describe('appPush', () => {
  it('reads owner/name from https and ssh origins', () => {
    expect(githubSlug('https://github.com/emergence-project/emergence-workbench.git')).toBe('emergence-project/emergence-workbench')
    expect(githubSlug('git@github.com:someone/emergence-workbench.git')).toBe('someone/emergence-workbench')
    expect(githubSlug('https://gitlab.com/a/b.git')).toBeNull()
  })

  it('asks GitHub and remembers the answer for the same repo when it cannot ask later', async () => {
    const dir = mk()
    expect(await appPush('/r', dir, io('https://github.com/a/b.git', false))).toEqual({ repo: 'a/b', push: false })
    expect(await appPush('/r', dir, io('https://github.com/a/b.git', new Error('offline')))).toEqual({ repo: 'a/b', push: false })
    // 다른 저장소의 지난 값은 쓰지 않고 켠다 (옛 동작)
    expect(await appPush('/r', dir, io('https://github.com/c/d.git', new Error('offline')))).toEqual({ repo: 'c/d', push: true, guess: true })
  })

  it('does not ask for a repository outside GitHub', async () => {
    expect(await appPush('/r', mk(), io('/srv/git/app.git', true))).toBeNull()
  })

  it('an app that cannot push to its repository is not the admin app: no app-fix chats, and the reason names the repo', async () => {
    const steps = { install: async () => {}, build: async () => {}, restart: () => false, canRestart: () => false }
    const appRepo = () => ({ root: mk(), running: 'abc', steps })
    const clone = buildApp({ configDir: mk(), feedbackDir: mk(), appRepo: appRepo(), appPush: { repo: 'emergence-project/emergence-workbench', push: false } })
    const fork = buildApp({ configDir: mk(), feedbackDir: mk(), appRepo: appRepo(), appPush: { repo: 'someone/emergence-workbench', push: true } })
    try {
      expect((await clone.inject({ url: '/api/researches' })).json()).toMatchObject({ admin: false })
      expect((await clone.inject({ url: '/api/agent-chats' })).json()).toMatchObject({ app: false, locked: 'emergence-project/emergence-workbench' })
      expect((await fork.inject({ url: '/api/researches' })).json()).toMatchObject({ admin: true })
      const forkList = (await fork.inject({ url: '/api/agent-chats' })).json()
      expect(forkList).toMatchObject({ app: true })
      expect(forkList.locked).toBeUndefined()
    } finally { await clone.close(); await fork.close() }
  })

  it('an outside app is not the admin app, and offers the public issues page when bundled (12/12)', async () => {
    const steps = { install: async () => {}, build: async () => {}, restart: () => false, canRestart: () => false }
    const outside = buildApp({ configDir: mk(), feedbackDir: mk(), outside: true, appRepo: { root: mk(), running: 'abc', steps } })
    const bundled = buildApp({ configDir: mk(), feedbackDir: mk(), outside: true, bundled: { commit: 'abc', builtAt: '2026-12-12' } })
    try {
      expect((await outside.inject({ url: '/api/researches' })).json()).toMatchObject({ admin: false })
      expect((await outside.inject({ url: '/api/agent-chats' })).json()).toMatchObject({ app: false })
      const fb = (await bundled.inject({ url: '/api/feedback' })).json()
      expect(fb).toMatchObject({ publishable: false, issues: 'https://github.com/emergence-project/emergence-workbench/issues/new' })
      expect(fb).not.toHaveProperty('relay')
    } finally { await outside.close(); await bundled.close() }
  })
})
