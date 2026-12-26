// 연구 저장소의 최신 여부와 앱 업데이트
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { AgentRunner } from './agentChats.js'
import { buildApp } from './app.js'
import { aboutSameNote, appIssuesUrl, buildReason, isNetworkError, nextBuildOf, notApp, parseSubject, promoteNextBuild, readyOf, recordReady, updateApp, webOnlyPaths, webRemote } from './appupdate.js'
import { fixture, tmp, useSampleApp } from './testkit.js'

useSampleApp()

describe('연구 저장소의 최신 여부', () => {
  it('GitHub보다 뒤처졌는지 보여 주고, 이 컴퓨터에만 있는 커밋이나 겹치는 변경은 받지 않는다', async () => {
    const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd }).toString().trim()
    const remote = path.join(tmp, 'sync-remote.git')
    const mine = path.join(tmp, 'sync-mine')
    const other = path.join(tmp, 'sync-other')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    execFileSync('git', ['clone', '-q', remote, mine])
    for (const d of [mine]) { g(d, 'config', 'user.name', 't'); g(d, 'config', 'user.email', 't@t') }
    fs.cpSync(fixture, mine, { recursive: true, filter: (src) => !src.includes('.build') })
    g(mine, 'add', '.'); g(mine, 'commit', '-qm', 'init'); g(mine, 'push', '-q', '-u', 'origin', 'main')
    execFileSync('git', ['clone', '-q', remote, other])
    g(other, 'config', 'user.name', 'o'); g(other, 'config', 'user.email', 'o@o')

    const sa = buildApp({ configDir: path.join(tmp, 'config-sync') })
    const id = (await sa.inject({ method: 'POST', url: '/api/researches', payload: { path: mine } })).json().id as string
    const sync = async (fetch = true) => (await sa.inject({ method: 'GET', url: `/api/researches/${id}/sync${fetch ? '?fetch=1' : ''}` })).json().sync
    const update = () => sa.inject({ method: 'POST', url: `/api/researches/${id}/sync/update` })

    expect(await sync()).toMatchObject({ branch: 'main', upstream: 'origin/main', ahead: 0, behind: 0, dirty: 0, canUpdate: false })

    // 다른 곳(다른 맥, 클라우드)에서 올린 커밋
    fs.writeFileSync(path.join(other, 'NOTES.md'), '추가\n')
    g(other, 'add', '.'); g(other, 'commit', '-qm', 'remote edit'); g(other, 'push', '-q')
    expect((await update()).statusCode).toBe(200) // update는 항상 원격을 다시 확인한다
    expect(await sync(false)).toMatchObject({ behind: 0, ahead: 0 })
    expect(fs.readFileSync(path.join(mine, 'NOTES.md'), 'utf8')).toMatch(/추가/)

    // 같은 파일에 커밋 안 한 변경이 있으면 받지 않는다
    fs.appendFileSync(path.join(other, 'NOTES.md'), '둘째\n')
    g(other, 'commit', '-qam', 'remote edit 2'); g(other, 'push', '-q')
    const local = path.join(mine, 'NOTES.md')
    fs.appendFileSync(local, '내 변경\n')
    const refused = await update()
    expect(refused.statusCode).toBe(409)
    expect(refused.json().error).toMatch(/커밋하지 않은 변경.*NOTES\.md/)
    expect(fs.readFileSync(local, 'utf8')).toMatch(/내 변경/)
    expect(await sync(false)).toMatchObject({ behind: 1, dirty: 1, canUpdate: false })

    // 이 컴퓨터에만 있는 커밋이 있으면 받지 않는다
    g(mine, 'commit', '-qam', 'mine')
    expect((await update()).json().error).toMatch(/이 컴퓨터에만 있는 커밋 1개/)
    expect(await sync(false)).toMatchObject({ ahead: 1, behind: 1, canUpdate: false })
    await sa.close()
  })
})

describe('앱 업데이트', () => {
  it('새 피드백은 커밋해 얹고 GitHub의 새 버전을 받아 빌드·재시작하며, 맥에서 고친 코드가 있으면 멈춘다', async () => {
    const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd }).toString().trim()
    const remote = path.join(tmp, 'app-remote.git')
    const mac = path.join(tmp, 'app-mac')
    const cloud = path.join(tmp, 'app-cloud')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    for (const d of [mac, cloud]) execFileSync('git', ['clone', '-q', remote, d])
    for (const d of [mac, cloud]) { g(d, 'config', 'user.name', 't'); g(d, 'config', 'user.email', 't@t') }
    fs.writeFileSync(path.join(mac, 'app.ts'), 'v1\n'); fs.writeFileSync(path.join(mac, '.gitignore'), 'apps/web/dist-next/\n'); fs.mkdirSync(path.join(mac, 'feedback'))
    fs.writeFileSync(path.join(mac, 'feedback/2026-10-01.md'), '# 피드백\n')
    g(mac, 'add', '.'); g(mac, 'commit', '-qm', 'v1'); g(mac, 'push', '-q', '-u', 'origin', 'main')
    const running = g(mac, 'rev-parse', 'HEAD')
    await recordReady(mac, running)
    g(cloud, 'pull', '-q')

    const calls: string[] = []
    const steps = { install: async () => { calls.push('install') }, build: async () => { calls.push('build') }, restart: () => { calls.push('restart'); return true }, canRestart: () => true }
    const ua = buildApp({ configDir: path.join(tmp, 'config-app'), appRepo: { root: mac, running, steps } })
    const status = async () => (await ua.inject({ method: 'GET', url: '/api/app/status?fetch=1' })).json().status
    const update = () => ua.inject({ method: 'POST', url: '/api/app/update' })

    expect(await status()).toMatchObject({ behind: 0, blocked: null })
    // 설정 › 저장소의 앱 저장소 줄 (12/23): 개인 저장소가 없어도 상태를 준다
    expect((await ua.inject({ method: 'GET', url: '/api/feedback/personal' })).json()).toMatchObject({ repo: null, app: { state: 'ok', behind: 0, ahead: 0 } })
    expect((await update()).json()).toMatchObject({ restarting: false, message: '이미 최신입니다' })

    // 클라우드에서 고쳐 올린 새 버전 + 맥에서 남긴 새 피드백
    fs.writeFileSync(path.join(cloud, 'app.ts'), 'v2\n'); fs.writeFileSync(path.join(cloud, 'package.json'), '{}\n')
    fs.writeFileSync(path.join(cloud, 'feedback/status.yaml'), '2026-10-01 09:00 홈:\n  state: 반영\n  clean: 홈 카드가 너무 크다.\n  note: 카드를 줄임\n')
    g(cloud, 'add', '.'); g(cloud, 'commit', '-qm', 'Fix home layout'); g(cloud, 'push', '-q')
    fs.appendFileSync(path.join(mac, 'feedback/2026-10-01.md'), '\n## 새 코멘트\n')
    expect(await status()).toMatchObject({
      behind: 1, blocked: null, incoming: ['Fix home layout'],
      resolved: [{ key: '2026-10-01 09:00 홈', state: '반영', text: '홈 카드가 너무 크다.', note: '카드를 줄임' }],
    })
    // 설정 화면과 제목줄이 동시에 확인해도 fetch가 겹쳐 실패하지 않는다
    for (const s of await Promise.all([status(), status(), status()])) { expect(s.behind).toBe(1); expect(s.fetchError).toBeUndefined() }

    const done = await update()
    expect(done.statusCode).toBe(200)
    expect(done.json()).toMatchObject({ restarting: true })
    expect(calls).toEqual(['install', 'build', 'restart'])
    expect(fs.readFileSync(path.join(mac, 'app.ts'), 'utf8')).toBe('v2\n')
    expect(g(mac, 'status', '--porcelain')).toBe('')
    // 피드백 커밋은 GitHub에도 올라갔다
    expect(g(remote, 'log', '--format=%s', '-n', '2', 'main').split('\n')).toEqual(['Add app feedback', 'Fix home layout'])

    // 맥에서 코드를 고쳐 둔 상태면 받지 않고, 파일도 그대로 둔다
    g(cloud, 'pull', '-q'); fs.writeFileSync(path.join(cloud, 'app.ts'), 'v3\n'); g(cloud, 'commit', '-qam', 'v3'); g(cloud, 'push', '-q')
    fs.writeFileSync(path.join(mac, 'app.ts'), 'mac edit\n')
    const blocked = await update()
    expect(blocked.statusCode).toBe(409)
    expect(blocked.json().error).toMatch(/(이 맥|이 컴퓨터)에서 고친 파일이 있어.*app\.ts/)
    expect(fs.readFileSync(path.join(mac, 'app.ts'), 'utf8')).toBe('mac edit\n')

    const off = buildApp({ configDir: path.join(tmp, 'config-app2') })
    expect((await off.inject({ method: 'GET', url: '/api/app/status' })).json()).toEqual({ enabled: false })
    expect((await off.inject({ method: 'POST', url: '/api/app/update' })).statusCode).toBe(404)
    await Promise.all([ua.close(), off.close()])
  })

  it('앱이 읽지 않는 파일(README.md 등)을 이 컴퓨터에서 고쳐 두어도 받고, 받을 버전이 같은 파일을 고칠 때만 멈춘다 (12/8)', async () => {
    expect(['README.md', 'docs/x.md', '.agents/goals/a.md', '.agents/specs/39-a.md', '.agents/specs/archive/48-a.md', '.agents/decisions.md', '.github/workflows/ci.yml'].every(notApp)).toBe(true)
    expect(['app.ts', 'apps/web/src/App.tsx', 'apps/server/src/x.md', 'package.json', 'AGENTS.md', '.agents/rules/working.md'].some(notApp)).toBe(false)
    expect(isNetworkError("fatal: unable to access 'https://github.com/x.git/': Could not resolve host: github.com")).toBe(true)
    expect(isNetworkError("fatal: 'origin' does not appear to be a git repository")).toBe(false)

    const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd }).toString().trim()
    const remote = path.join(tmp, 'doc-remote.git')
    const mac = path.join(tmp, 'doc-mac')
    const cloud = path.join(tmp, 'doc-cloud')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    for (const d of [mac, cloud]) execFileSync('git', ['clone', '-q', remote, d])
    for (const d of [mac, cloud]) { g(d, 'config', 'user.name', 't'); g(d, 'config', 'user.email', 't@t') }
    fs.writeFileSync(path.join(mac, 'app.ts'), 'v1\n'); fs.writeFileSync(path.join(mac, 'README.md'), '# v1\n'); fs.writeFileSync(path.join(mac, '.gitignore'), 'apps/web/dist-next/\n'); fs.mkdirSync(path.join(mac, 'feedback'))
    fs.writeFileSync(path.join(mac, 'feedback/2026-10-01.md'), '# 피드백\n')
    g(mac, 'add', '.'); g(mac, 'commit', '-qm', 'v1'); g(mac, 'push', '-q', '-u', 'origin', 'main')
    const running = g(mac, 'rev-parse', 'HEAD')
    g(cloud, 'pull', '-q')
    const steps = { install: async () => {}, build: async () => {}, restart: () => true, canRestart: () => true }
    const ua = buildApp({ configDir: path.join(tmp, 'config-doc'), appRepo: { root: mac, running, steps } })
    const status = async () => (await ua.inject({ method: 'GET', url: '/api/app/status?fetch=1' })).json().status
    const update = () => ua.inject({ method: 'POST', url: '/api/app/update' })

    // 맥에서 README.md를 고쳐 두고 새 피드백도 남겼다 (피드백 커밋을 얹는 길: 고친 파일을 잠깐 치웠다 되돌린다)
    fs.writeFileSync(path.join(mac, 'README.md'), '# 맥에서 고침\n')
    fs.appendFileSync(path.join(mac, 'feedback/2026-10-01.md'), '\n## 새 코멘트\n')
    fs.writeFileSync(path.join(cloud, 'app.ts'), 'v2\n'); g(cloud, 'commit', '-qam', 'v2'); g(cloud, 'push', '-q')
    expect(await status()).toMatchObject({ behind: 1, blocked: null })
    expect((await update()).statusCode).toBe(200)
    expect(fs.readFileSync(path.join(mac, 'app.ts'), 'utf8')).toBe('v2\n')
    expect(fs.readFileSync(path.join(mac, 'README.md'), 'utf8')).toBe('# 맥에서 고침\n')
    expect(g(mac, 'status', '--porcelain')).toBe('M README.md')
    // 맥의 README.md는 올라가지 않았다
    expect(g(remote, 'show', 'main:README.md')).toBe('# v1')

    // 받을 버전이 같은 README.md를 고치면 덮어쓰지 않게 멈춘다
    g(cloud, 'pull', '-q'); fs.writeFileSync(path.join(cloud, 'README.md'), '# v3\n'); g(cloud, 'commit', '-qam', 'v3'); g(cloud, 'push', '-q')
    const blocked = await update()
    expect(blocked.statusCode).toBe(409)
    expect(blocked.json().error).toMatch(/고친 파일이 있어.*README\.md/)
    expect(fs.readFileSync(path.join(mac, 'README.md'), 'utf8')).toBe('# 맥에서 고침\n')
    await ua.close()
  })

  it('자동 업데이트는 받고 빌드까지만 하고, 다시 시작은 처리 중인 요청이 없을 때 따로 한다 (10/9 "쉴 때 · 버튼")', async () => {
    const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd }).toString().trim()
    const remote = path.join(tmp, 'auto-remote.git')
    const mac = path.join(tmp, 'auto-mac')
    const cloud = path.join(tmp, 'auto-cloud')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    for (const d of [mac, cloud]) execFileSync('git', ['clone', '-q', remote, d])
    for (const d of [mac, cloud]) { g(d, 'config', 'user.name', 't'); g(d, 'config', 'user.email', 't@t') }
    fs.writeFileSync(path.join(mac, 'app.ts'), 'v1\n'); fs.writeFileSync(path.join(mac, '.gitignore'), 'apps/web/dist-next/\n')
    g(mac, 'add', '.'); g(mac, 'commit', '-qm', 'v1'); g(mac, 'push', '-q', '-u', 'origin', 'main')
    const running = g(mac, 'rev-parse', 'HEAD')
    await recordReady(mac, running)
    g(cloud, 'pull', '-q'); fs.writeFileSync(path.join(cloud, 'app.ts'), 'v2\n'); g(cloud, 'commit', '-qam', 'v2'); g(cloud, 'push', '-q')

    const calls: string[] = []
    const steps = {
      install: async () => { calls.push('install') },
      // 진짜 빌드처럼 dist-next에 화면을 만든다
      build: async (root: string) => { calls.push('build'); fs.mkdirSync(path.join(root, 'apps/web/dist-next'), { recursive: true }); fs.writeFileSync(path.join(root, 'apps/web/dist-next/index.html'), 'v2') },
      restart: () => { calls.push('restart'); return true },
      canRestart: () => true,
    }
    const ua = buildApp({ configDir: path.join(tmp, 'config-auto'), appRepo: { root: mac, running, steps } })
    const restart = () => ua.inject({ method: 'POST', url: '/api/app/restart' })

    // 받을 것만 있고 빌드해 둔 것이 없으면 다시 시작하지 않는다
    expect((await restart()).statusCode).toBe(409)

    const r = await updateApp(mac, running, steps, { restart: false })
    expect(r.restarting).toBe(false)
    expect(calls).toEqual(['build'])
    const head = g(mac, 'rev-parse', 'HEAD')
    expect(nextBuildOf(mac)).toBe(head)
    expect((await ua.inject({ method: 'GET', url: '/api/app/status' })).json().status).toMatchObject({ behind: 0, prepared: true })

    // 상단바 버튼(업데이트)은 이미 빌드했으면 다시 빌드하지 않고 다시 시작만 한다
    calls.length = 0
    expect((await ua.inject({ method: 'POST', url: '/api/app/update' })).json()).toMatchObject({ restarting: true })
    expect(calls).toEqual(['restart'])

    // 쉴 때 다시 시작
    calls.length = 0
    expect((await restart()).json()).toEqual({ restarting: true })
    expect(calls).toEqual(['restart'])

    // 에이전트 대화가 일하는 중이면 다시 시작하지 않고, 끝나면 저절로 (11/16 "중앙 에이전트" 2단계)
    let release!: () => void
    const hold = new Promise<void>((r) => { release = r })
    const slow: AgentRunner = async function* () { yield { type: 'session', id: 's' }; await hold; yield { type: 'result', ok: true } }
    const ub = buildApp({ configDir: path.join(tmp, 'config-auto-agents'), appRepo: { root: mac, running, steps }, agentRunner: slow })
    const talk = await ub.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '일해 줘' } })
    expect(talk.statusCode).toBe(200)
    vi.useFakeTimers({ toFake: ['setInterval'] })
    try {
      calls.length = 0
      const busy = await ub.inject({ method: 'POST', url: '/api/app/restart' })
      expect(busy.statusCode).toBe(409)
      expect(busy.json().error).toMatch(/에이전트 대화\(뒤에서 도는 계산 포함\) 1개|1 agent conversation/)
      await vi.advanceTimersByTimeAsync(10_000)
      expect(calls).toEqual([])
      release()
      const id = talk.json().chat.id
      await vi.waitFor(async () => expect((await ub.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat.state).toBe('idle'))
      // 두 번 잇달아(약 20초) 쉬어야 다시 시작한다
      await vi.advanceTimersByTimeAsync(10_000)
      expect(calls).toEqual([])
      await vi.advanceTimersByTimeAsync(10_000)
      // 「지금 다시 시작」처럼 빌드가 준비됐는지(git) 본 뒤에 다시 시작한다
      await vi.waitFor(() => expect(calls).toEqual(['restart']))
    } finally { vi.useRealTimers() }
    await ub.close()

    // 새 커밋으로 켜지면 미리 빌드한 화면을 dist로 바꿔 단다. 다른 커밋이면 그대로 둔다
    fs.mkdirSync(path.join(mac, 'apps/web/dist'), { recursive: true }); fs.writeFileSync(path.join(mac, 'apps/web/dist/index.html'), 'v1')
    expect(await promoteNextBuild(mac, running)).toBe(false)
    expect(await readyOf(mac)).toBe(running)
    expect(await promoteNextBuild(mac, head)).toBe(true)
    expect(await readyOf(mac)).toBe(head)
    expect(fs.readFileSync(path.join(mac, 'apps/web/dist/index.html'), 'utf8')).toBe('v2')
    expect(fs.existsSync(path.join(mac, 'apps/web/dist-next'))).toBe(false)
    expect(fs.existsSync(path.join(mac, 'apps/web/dist/.commit'))).toBe(false)
    await ua.close()
  })

  it('화면만 바뀐 새 버전은 다시 시작하지 않고 dist를 바꿔 끼우며, 옛 화면의 조각도 남긴다 (11/19 "에이전트가 동작하면서 업데이트")', async () => {
    expect(webOnlyPaths(['apps/web/src/App.tsx', 'docs/ports/x.md', '.agents/goals/2026-12-05-x.md', '.agents/specs/39-a.md', '.agents/decisions.md', 'AGENTS.md', '.agents/rules/working.md', '.agents/skills/rw-pr/SKILL.md', 'feedback/status.yaml', 'README.md', ''])).toBe(true)
    for (const p of ['apps/web/package.json', 'apps/server/src/app.ts', 'packages/core/src/x.ts', 'pnpm-lock.yaml', 'package.json', 'scripts/x.mjs']) expect(webOnlyPaths(['apps/web/src/App.tsx', p])).toBe(false)

    const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd }).toString().trim()
    const remote = path.join(tmp, 'web-remote.git')
    const mac = path.join(tmp, 'web-mac')
    const cloud = path.join(tmp, 'web-cloud')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    for (const d of [mac, cloud]) execFileSync('git', ['clone', '-q', remote, d])
    for (const d of [mac, cloud]) { g(d, 'config', 'user.name', 't'); g(d, 'config', 'user.email', 't@t') }
    fs.mkdirSync(path.join(mac, 'apps/web/src'), { recursive: true }); fs.writeFileSync(path.join(mac, 'apps/web/src/App.tsx'), 'v1\n'); fs.writeFileSync(path.join(mac, 'app.ts'), 'v1\n')
    fs.writeFileSync(path.join(mac, '.gitignore'), 'apps/web/dist/\napps/web/dist-next/\n')
    g(mac, 'add', '.'); g(mac, 'commit', '-qm', 'v1'); g(mac, 'push', '-q', '-u', 'origin', 'main')
    const running = g(mac, 'rev-parse', 'HEAD')
    await recordReady(mac, running)
    fs.mkdirSync(path.join(mac, 'apps/web/dist/assets'), { recursive: true })
    fs.writeFileSync(path.join(mac, 'apps/web/dist/index.html'), 'v1'); fs.writeFileSync(path.join(mac, 'apps/web/dist/assets/a-old.js'), 'old')
    g(cloud, 'pull', '-q'); fs.writeFileSync(path.join(cloud, 'apps/web/src/App.tsx'), 'v2\n'); g(cloud, 'commit', '-qam', 'Screen only'); g(cloud, 'push', '-q')

    const calls: string[] = []
    const steps = {
      install: async () => { calls.push('install') },
      build: async (root: string) => {
        calls.push('build')
        fs.mkdirSync(path.join(root, 'apps/web/dist-next/assets'), { recursive: true })
        fs.writeFileSync(path.join(root, 'apps/web/dist-next/index.html'), 'v2'); fs.writeFileSync(path.join(root, 'apps/web/dist-next/assets/a-new.js'), 'new')
      },
      restart: () => { calls.push('restart'); return true },
      canRestart: () => true,
    }
    const appRepo = { root: mac, running, steps }
    const ua = buildApp({ configDir: path.join(tmp, 'config-web'), appRepo })
    const done = (await ua.inject({ method: 'POST', url: '/api/app/update' })).json()
    const head = g(mac, 'rev-parse', 'HEAD')
    expect(done).toMatchObject({ restarting: false, swapped: true, status: { running: head, head } })
    expect(calls).toEqual(['build'])
    // 새 화면이 dist에 있고, 옛 창이 나중에 읽을 조각도 남아 있다
    expect(fs.readFileSync(path.join(mac, 'apps/web/dist/index.html'), 'utf8')).toBe('v2')
    expect(fs.readdirSync(path.join(mac, 'apps/web/dist/assets')).sort()).toEqual(['a-new.js', 'a-old.js'])
    expect(fs.existsSync(path.join(mac, 'apps/web/dist-next'))).toBe(false)
    expect(fs.existsSync(path.join(mac, 'apps/web/dist-old'))).toBe(false)
    // 서버는 그대로라 켜질 때의 커밋(started)은 남고, 돌고 있는 커밋만 옮겼다
    expect(appRepo.running).toBe(head)
    expect((await ua.inject({ method: 'GET', url: '/api/app/status' })).json().status).toMatchObject({ running: head, started: running, head })

    // 서버 코드가 바뀌면 일하는 대화를 기다린다: 상태에 대화 수, 「지금 다시 시작」(force)이면 기다리지 않는다
    g(cloud, 'pull', '-q'); fs.writeFileSync(path.join(cloud, 'app.ts'), 'v3\n'); g(cloud, 'commit', '-qam', 'Server'); g(cloud, 'push', '-q')
    let release!: () => void
    const hold = new Promise<void>((r) => { release = r })
    const slow: AgentRunner = async function* () { yield { type: 'session', id: 's' }; await hold; yield { type: 'result', ok: true } }
    const ub = buildApp({ configDir: path.join(tmp, 'config-web-agents'), appRepo, agentRunner: slow })
    expect((await ub.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '일해 줘' } })).statusCode).toBe(200)
    calls.length = 0
    const waiting = (await ub.inject({ method: 'POST', url: '/api/app/update' })).json()
    expect(waiting).toMatchObject({ restarting: false })
    expect(waiting.swapped).toBeUndefined()
    expect(calls).toEqual(['build'])
    expect((await ub.inject({ method: 'GET', url: '/api/app/status' })).json().status).toMatchObject({ prepared: true, waitingAgents: 1 })
    // 차례가 도는 대화는 기다리기 시작한 때부터 20분까지만 기다린다 (11/29 결정 12, 11/28의 2시간을 바꿈): 넘으면 세지 않는다 (다시 켠 뒤 같은 세션으로 이어 감)
    const realNow = Date.now()
    const until = Date.parse((await ub.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingUntil)
    expect(until - realNow).toBeGreaterThan(19 * 60_000)
    expect(until - realNow).toBeLessThanOrEqual(20 * 60_000)
    const soon = vi.spyOn(Date, 'now').mockReturnValue(realNow + 19 * 60_000)
    try { expect((await ub.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingAgents).toBe(1) } finally { soon.mockRestore() }
    const later = vi.spyOn(Date, 'now').mockReturnValue(realNow + 20 * 60_000 + 1000)
    try { expect((await ub.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingAgents).toBe(0) } finally { later.mockRestore() }
    calls.length = 0
    expect((await ub.inject({ method: 'POST', url: '/api/app/restart', payload: { force: true } })).json()).toEqual({ restarting: true })
    expect(calls).toEqual(['restart'])
    expect((await ub.inject({ method: 'GET', url: '/api/app/status' })).json().status.waitingAgents).toBeUndefined()
    release()
    // 허락 카드를 띄우고 기다리는 대화는 기다리지 않는다 (11/28, 11/20 「함께 기다림」을 바꿈): 다시 켜도 카드가 남고 답하면 이어 간다
    const asking: AgentRunner = async function* (input) { yield { type: 'session', id: 's2' }; await input.canUseTool('Bash', { command: 'python x.py' }); yield { type: 'result', ok: true } }
    const uc = buildApp({ configDir: path.join(tmp, 'config-web-asking'), appRepo, agentRunner: asking })
    expect((await uc.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '일해 줘' } })).statusCode).toBe(200)
    await vi.waitFor(async () => expect((await uc.inject({ method: 'GET', url: '/api/agent-chats' })).json().chats[0].state).toBe('waiting'), { timeout: 10_000 })
    calls.length = 0
    const held = await uc.inject({ method: 'POST', url: '/api/app/restart', payload: {} })
    expect(held.json()).toEqual({ restarting: true })
    expect(calls).toEqual(['restart'])
    calls.length = 0
    // 받았지만 빌드가 아직이면 「새 버전 없음」이 아니라 빌드가 준비되지 않았다고 말한다 (11/20 피드백 23:23)
    fs.rmSync(path.join(mac, 'apps/web/dist-next/.commit'))
    const unbuilt = await uc.inject({ method: 'POST', url: '/api/app/restart', payload: { force: true } })
    expect(unbuilt.statusCode).toBe(409)
    expect(unbuilt.json().error).toContain('빌드가 아직')
    expect(calls).toEqual([])
    await Promise.all([ua.close(), ub.close(), uc.close()])
  })
})

describe('설치나 빌드가 실패한 뒤 앱이 다시 켜졌을 때 (12/26 피드백)', () => {
  const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd }).toString().trim()
  /** v1이 도는 앱과, GitHub에 올라온 v2 (deps면 의존성도 바뀜). fail에 적은 단계는 실패한다 */
  async function broken(name: string, deps: boolean) {
    const remote = path.join(tmp, `${name}-remote.git`), mac = path.join(tmp, `${name}-mac`), cloud = path.join(tmp, `${name}-cloud`)
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote])
    for (const d of [mac, cloud]) { execFileSync('git', ['clone', '-q', remote, d], { stdio: 'ignore' }); g(d, 'config', 'user.name', 't'); g(d, 'config', 'user.email', 't@t') }
    fs.mkdirSync(path.join(mac, 'apps/web/dist'), { recursive: true })
    fs.writeFileSync(path.join(mac, '.gitignore'), 'apps/web/dist/\napps/web/dist-next/\n'); fs.writeFileSync(path.join(mac, 'app.ts'), 'v1\n'); fs.writeFileSync(path.join(mac, 'package.json'), '{}\n')
    fs.writeFileSync(path.join(mac, 'apps/web/dist/index.html'), 'v1')
    g(mac, 'add', '.'); g(mac, 'commit', '-qm', 'v1'); g(mac, 'push', '-q', '-u', 'origin', 'main')
    const push = (file: string, text: string) => { g(cloud, 'pull', '-q'); fs.writeFileSync(path.join(cloud, file), text); g(cloud, 'add', '.'); g(cloud, 'commit', '-qm', file); g(cloud, 'push', '-q') }
    push('app.ts', 'v2\n')
    if (deps) push('package.json', '{"dependencies":{"x":"1"}}\n')
    const calls: string[] = []
    const fail = { step: '' }
    const run = (step: string) => { calls.push(step); if (fail.step === step) throw new Error(`${step} 실패`) }
    const steps = {
      install: async () => run('install'),
      build: async (root: string) => { run('build'); fs.mkdirSync(path.join(root, 'apps/web/dist-next'), { recursive: true }); fs.writeFileSync(path.join(root, 'apps/web/dist-next/index.html'), 'new') },
      restart: () => { calls.push('restart'); return true }, canRestart: () => true,
    }
    const head = () => g(mac, 'rev-parse', 'HEAD')
    const update = async (running: string) => { calls.length = 0; return updateApp(mac, running, steps) }
    /** 앱이 다시 켜질 때 server.ts가 하는 일: 지금 커밋을 읽고, 빌드해 둔 화면이 있으면 바꿔 단다 */
    const boot = async () => { await promoteNextBuild(mac, head()); return head() }
    const screen = () => fs.readFileSync(path.join(mac, 'apps/web/dist/index.html'), 'utf8')
    return { mac, push, calls, fail, steps, head, update, boot, screen }
  }

  it.each(['install', 'build'])('%s 실패: 업데이트를 누르면 설치와 빌드를 다시 하고, 둘 다 끝난 뒤에만 「이미 최신입니다」', async (step) => {
    const a = await broken(`left-${step}`, true)
    const v1 = a.head()
    await recordReady(a.mac, v1)
    a.fail.step = step
    await expect(a.update(v1)).rejects.toThrow('실패했습니다')
    expect(a.head()).not.toBe(v1)

    // 다시 켜졌다: 도는 커밋은 새것이지만 화면은 옛것이다
    const v2 = await a.boot()
    expect(a.screen()).toBe('v1')
    const ua = buildApp({ configDir: path.join(tmp, `config-left-${step}`), appRepo: { root: a.mac, running: v2, steps: a.steps } })
    const status = async () => (await ua.inject({ method: 'GET', url: '/api/app/status' })).json().status
    expect(await status()).toMatchObject({ behind: 0, running: v2, head: v2, unfinished: true, prepared: false })
    // 아직도 실패하면 최신이라고 하지 않는다
    await expect(a.update(v2)).rejects.toThrow('실패했습니다')
    expect(a.calls).toEqual(step === 'install' ? ['install'] : ['install', 'build'])
    a.fail.step = ''
    expect(await a.update(v2)).toMatchObject({ restarting: true })
    expect(a.calls).toEqual(['install', 'build', 'restart'])
    expect(await status()).toMatchObject({ unfinished: true, prepared: true })

    expect(await a.boot()).toBe(v2)
    expect(a.screen()).toBe('new')
    expect(await a.update(v2)).toMatchObject({ restarting: false, message: '이미 최신입니다' })
    expect(a.calls).toEqual([])
    expect((await status()).unfinished).toBeUndefined()
    await ua.close()
  })

  it('의존성이 그대로인 빌드 실패는 다시 켜지 않고 화면만 바꿔 끼운다', async () => {
    const a = await broken('left-screen', false)
    await recordReady(a.mac, a.head())
    a.fail.step = 'build'
    await expect(a.update(a.head())).rejects.toThrow('빌드에 실패')
    a.fail.step = ''
    const v2 = await a.boot()
    expect(await a.update(v2)).toMatchObject({ restarting: false, swapped: true })
    expect(a.calls).toEqual(['build'])
    expect(a.screen()).toBe('new')
    expect(await a.update(v2)).toMatchObject({ message: '이미 최신입니다' })
  })

  it('설치가 실패한 채 다시 켜진 뒤 의존성이 그대로인 새 버전이 와도 설치를 빠뜨리지 않는다', async () => {
    const a = await broken('left-next', true)
    const v1 = a.head()
    await recordReady(a.mac, v1)
    a.fail.step = 'install'
    await expect(a.update(v1)).rejects.toThrow('실패했습니다')
    a.fail.step = ''
    const v2 = await a.boot()
    a.push('app.ts', 'v3\n')
    await a.update(v2)
    expect(a.calls).toEqual(['install', 'build', 'restart'])
  })

  it('기록이 없는 기존 설치: 새 버전이 있어도 없어도 설치와 빌드를 한 번 하고 최신이 된다', async () => {
    for (const newer of [true, false]) {
      const a = await broken(`left-old-${newer}`, false)
      if (!newer) g(a.mac, 'pull', '-q')
      expect(await readyOf(a.mac)).toBeNull()
      expect(await a.update(a.head())).toMatchObject({ restarting: true })
      expect(a.calls).toEqual(['install', 'build', 'restart'])
      const now = await a.boot()
      expect(await a.update(now)).toMatchObject({ message: '이미 최신입니다' })
      expect(g(a.mac, 'status', '--porcelain')).toBe('')
    }
  })
})

describe('앱 기본정보', () => {
  it('지금 버전과 그 날짜, 받는 곳, 합쳐진 PR 제목을 보이고 피드백 올리기 커밋은 뺀다', async () => {
    const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd }).toString().trim()
    const repo = path.join(tmp, 'app-info')
    execFileSync('git', ['init', '-q', '-b', 'main', repo])
    g(repo, 'config', 'user.name', 't'); g(repo, 'config', 'user.email', 't@t')
    g(repo, 'remote', 'add', 'origin', 'git@github.com:me/research-workspace.git')
    for (const s of ['Start', 'Note card states (#141)', 'Add app feedback (2026-10-04)']) {
      fs.writeFileSync(path.join(repo, 'f.txt'), s); g(repo, 'add', '.'); g(repo, 'commit', '-qm', s)
    }
    const running = g(repo, 'rev-parse', 'HEAD')
    const steps = { install: async () => {}, build: async () => {}, restart: () => true, canRestart: () => true }
    const ua = buildApp({ configDir: path.join(tmp, 'config-info'), appRepo: { root: repo, running, steps } })
    const b = (await ua.inject({ method: 'GET', url: '/api/app/info' })).json()
    expect(b.enabled).toBe(true)
    expect(b.info.version.commit).toBe(running.slice(0, 7))
    expect(b.info.version.date).toMatch(/^\d{4}-\d\d-\d\d$/)
    expect(b.info.remote).toBe('https://github.com/me/research-workspace')
    expect(b.info.history.map((h: { title: string; pr?: number }) => [h.pr, h.title])).toEqual([[141, 'Note card states'], [undefined, 'Start']])
    expect(b.info.history[0].time).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d$/)
    expect(b.info.version.pr).toBe(141)
    await ua.close()
  })

  it('PR 번호와 내용: squash 제목과 합치기 커밋', () => {
    expect(parseSubject('작업 패널 통일 (#314)')).toEqual({ title: '작업 패널 통일', pr: 314 })
    expect(parseSubject('Merge pull request #288 from me/branch', '\n홈 목록: 머리 글자\n\n자세히')).toEqual({ title: '홈 목록: 머리 글자', pr: 288 })
    expect(parseSubject('Fix docs')).toEqual({ title: 'Fix docs' })
    expect(aboutSameNote('Fix\n\n소개: 그대로 — 에이전트 도구만 바뀜\n')).toBe('에이전트 도구만 바뀜')
    expect(aboutSameNote('About: unchanged')).toBe('')
    expect(aboutSameNote('소개를 고침')).toBeNull()
  })
})

describe('빌드 실패 이유', () => {
  it('vite 오류 출력에서 이유 줄을 고른다 (첫 줄은 "building for production"이라 쓸모없다)', () => {
    const stderr = 'vite v6.4.3 building for production...\n✗ Build failed in 2.06s\nerror during build:\nsrc/RegisterDialog.tsx (6:9): "ProjectProfileFields" is not exported by "src/projectProfile.ts"\n    at foo'
    expect(buildReason({ stderr })).toBe('src/RegisterDialog.tsx (6:9): "ProjectProfileFields" is not exported by "src/projectProfile.ts"')
    expect(buildReason({ stderr: 'pnpm: not found' })).toBe('pnpm: not found')
  })
})

describe('공개 이슈 주소 (GitHub에 보내기)', () => {
  it('앱 저장소의 GitHub 원격에서 새 이슈 주소를 만들고, GitHub가 아니면 없다', async () => {
    expect(webRemote('git@github.com:o/r.git')).toBe('https://github.com/o/r')
    const repo = path.join(tmp, 'issues-app')
    fs.mkdirSync(repo, { recursive: true })
    execFileSync('git', ['init', '-q', repo])
    expect(await appIssuesUrl(repo)).toBeNull()
    execFileSync('git', ['-C', repo, 'remote', 'add', 'origin', 'git@github.com:emergence-project/emergence-workbench.git'])
    expect(await appIssuesUrl(repo)).toBe('https://github.com/emergence-project/emergence-workbench/issues/new')
    execFileSync('git', ['-C', repo, 'remote', 'set-url', 'origin', 'https://gitlab.com/o/r.git'])
    expect(await appIssuesUrl(repo)).toBeNull()
  })
})
