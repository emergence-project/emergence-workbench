// 앱 폴더와 작업 폴더 (12/1, 이슈 #880): 작업 폴더가 있음 · 없음 · 적혔지만 사라짐 · 저장소 아님에서 중앙 대화 · 터미널의 시작 폴더와 옆 저장소 찾기
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentRunner, RunEvent, RunInput } from './agentRun.js'
import { buildApp } from './app.js'
import { otherApps, sampleAppWork } from './appWorktree.js'
import { Registry } from './registry.js'
import { folderFor } from './terminal.js'
import { startRoot, workFolderOf } from './workFolder.js'

let tmp = ''
let appRoot = '', work = ''
beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-work-folder-'))
  appRoot = path.join(tmp, 'share', 'app')
  work = path.join(tmp, 'code', 'workbench')
  fs.mkdirSync(path.join(appRoot, '.git'), { recursive: true })
})
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

/** 작업 폴더를 git 저장소처럼(.git 폴더) 만든다. repo가 false면 빈 폴더만 */
const makeWork = (dir = work, repo = true) => { fs.mkdirSync(repo ? path.join(dir, '.git') : dir, { recursive: true }); return dir }

describe('작업 폴더 판정', () => {
  it('적지 않았으면 없음, 쓸 수 있으면 그 폴더, 아니면 까닭과 함께 앱 폴더로 물러선다', () => {
    expect(workFolderOf(undefined, appRoot)).toBeNull()
    expect(startRoot(appRoot, undefined)).toBe(appRoot)

    makeWork()
    expect(workFolderOf(work, appRoot)).toEqual({ path: work, ok: true })
    expect(startRoot(appRoot, work)).toBe(work)

    // 적혔지만 사라짐
    fs.rmSync(work, { recursive: true })
    expect(workFolderOf(work, appRoot)).toEqual({ path: work, ok: false, why: 'missing' })
    expect(startRoot(appRoot, work)).toBe(appRoot)

    // 폴더는 있지만 git 저장소가 아님
    makeWork(work, false)
    expect(workFolderOf(work, appRoot)).toEqual({ path: work, ok: false, why: 'not-repo' })
    expect(startRoot(appRoot, work)).toBe(appRoot)

    // 폴더가 아니라 파일 · 절대 경로가 아님
    const file = path.join(tmp, 'a-file')
    fs.writeFileSync(file, '')
    expect(workFolderOf(file, appRoot)).toMatchObject({ ok: false, why: 'missing' })
    expect(workFolderOf('code/workbench', appRoot)).toMatchObject({ ok: false, why: 'missing' })
  })

  it('앱 폴더 자신이나 그 안(worktree 포함)은 작업 폴더가 아니고, 이름만 앞이 같은 옆 폴더는 된다', () => {
    expect(workFolderOf(appRoot, appRoot)).toEqual({ path: appRoot, ok: false, why: 'in-app' })
    const inside = makeWork(path.join(appRoot, '.claude', 'worktrees', 'one'))
    expect(workFolderOf(inside, appRoot)).toMatchObject({ ok: false, why: 'in-app' })
    const sibling = makeWork(path.join(tmp, 'share', 'app-dev'))
    expect(workFolderOf(sibling, appRoot)).toEqual({ path: sibling, ok: true })
    // 링크로 앱 폴더를 가리켜도 앱 폴더로 본다
    const link = path.join(tmp, 'link-to-app')
    fs.symlinkSync(appRoot, link)
    expect(workFolderOf(link, appRoot)).toMatchObject({ ok: false, why: 'in-app' })
  })

  it('worktree처럼 .git이 파일이어도 저장소로 본다', () => {
    const wt = path.join(tmp, 'code', 'wt')
    fs.mkdirSync(wt, { recursive: true })
    fs.writeFileSync(path.join(wt, '.git'), 'gitdir: elsewhere\n')
    expect(workFolderOf(wt, appRoot)).toEqual({ path: wt, ok: true })
  })

  it('앱 저장소 없이 도는 앱(설치판 · 예제)은 작업 폴더를 적어도 시작 폴더가 없다 (예전과 같다)', () => {
    makeWork()
    expect(startRoot(undefined, work)).toBeUndefined()
    expect(startRoot(undefined, undefined)).toBeUndefined()
  })

  it('터미널: 중앙 · 앱 고치기는 작업 폴더에서, 쓸 수 없으면 앱 폴더에서 연다', () => {
    const repoPath = () => { throw new Error('없음') }
    makeWork()
    expect(folderFor('_central', { appRoot: startRoot(appRoot, work), repoPath })).toBe(work)
    expect(folderFor('_app', { appRoot: startRoot(appRoot, work), repoPath })).toBe(work)
    expect(folderFor('_central', { appRoot: startRoot(appRoot, path.join(tmp, 'gone')), repoPath })).toBe(appRoot)
    expect(folderFor('_central', { appRoot: startRoot(appRoot, undefined), repoPath })).toBe(appRoot)
    expect(folderFor('_central', { appRoot: startRoot(undefined, work), repoPath })).toBeNull()
  })

  it('옆 저장소: 작업 폴더가 있으면 그 옆에서, 없으면 앱 폴더 옆에서 찾고, 검사 스크립트는 도는 앱의 것', () => {
    makeWork()
    expect(otherApps(appRoot, startRoot(appRoot, work))).toEqual([])
    const beside = path.join(tmp, 'code', 'quantum_cad')
    fs.mkdirSync(path.join(beside, '.git'), { recursive: true })
    const q = otherApps(appRoot, startRoot(appRoot, work))[0]!
    expect(q.root).toBe(beside)
    expect(q.checks.find((c) => c.name === 'agent-check')!.args[0]).toBe(path.join(appRoot, 'scripts/agent-check.mjs'))
    // 작업 폴더가 없는 맥 · 사라진 맥: 지금처럼 앱 폴더 옆 (여기에는 없다)
    expect(otherApps(appRoot, startRoot(appRoot, undefined))).toEqual([])
    expect(otherApps(appRoot, startRoot(appRoot, path.join(tmp, 'gone')))).toEqual([])
    expect(otherApps(appRoot)).toEqual([])
    fs.rmSync(beside, { recursive: true })
  })

  it('설정 파일: 절대 경로만 읽고, 지우면 키가 없어진다', () => {
    const configDir = path.join(tmp, 'config-registry')
    fs.mkdirSync(configDir, { recursive: true })
    fs.writeFileSync(path.join(configDir, 'config.yaml'), 'workFolder: relative/path\n')
    expect(new Registry(configDir).workFolder).toBeUndefined()
    const r = new Registry(configDir)
    r.setWorkFolder(work)
    expect(new Registry(configDir).workFolder).toBe(work)
    r.setWorkFolder('')
    expect(new Registry(configDir).workFolder).toBeUndefined()
    expect(fs.readFileSync(path.join(configDir, 'config.yaml'), 'utf8')).not.toContain('workFolder')
  })
})

describe('앱 폴더 · 작업 폴더 API와 중앙 대화의 시작 폴더', () => {
  let app: ReturnType<typeof buildApp>
  let root = ''
  const cwds: string[] = []
  const runner: AgentRunner = async function* (input: RunInput): AsyncGenerator<RunEvent> {
    if (input.central) cwds.push(input.cwd)
    yield { type: 'session', id: `s-${cwds.length}` }
    yield { type: 'result', ok: true }
  }
  beforeAll(() => {
    const origin = path.join(tmp, 'origin.git')
    root = path.join(tmp, 'live', 'app')
    fs.mkdirSync(path.dirname(root), { recursive: true })
    execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', origin])
    execFileSync('git', ['clone', '--quiet', origin, root], { stdio: 'ignore' })
    const g = (...a: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8' }).trim()
    g('checkout', '--quiet', '-b', 'main')
    g('commit', '--quiet', '--allow-empty', '-m', '첫 업데이트 (#1)')
    g('push', '--quiet', '-u', 'origin', 'main')
    const steps = { install: async () => {}, build: async () => {}, restart: () => false, canRestart: () => false }
    app = buildApp({ configDir: path.join(tmp, 'config'), appRepo: { root, running: g('rev-parse', 'HEAD'), steps }, agentRunner: runner, agentApp: sampleAppWork(path.join(tmp, 'wt')) })
  })
  afterAll(async () => { await app.close() })

  const folders = async () => (await app.inject({ method: 'GET', url: '/api/app/folders' })).json()
  const put = (p: string) => app.inject({ method: 'PUT', url: '/api/app/folders/work', payload: { path: p } })
  /** 중앙의 에이전트가 닫혀 쉬는 때까지 기다린다: 열려 있는 에이전트는 시작한 폴더 그대로라, 닫힌 뒤에 말해야 새 폴더에서 연다 */
  const centralClosed = async () => {
    const id = (await app.inject({ method: 'GET', url: '/api/agent-central' })).json().id
    if (!id) return
    await vi.waitFor(async () => {
      const chat = (await app.inject({ method: 'GET', url: `/api/agent-chats/${id}` })).json().chat
      expect(chat.state).toBe('idle')
      expect(chat.live).toBeUndefined()
    }, { timeout: 5000, interval: 20 })
  }
  /** 중앙에 한 번 말하고 그 차례가 시작한 폴더 */
  const centralCwd = async () => {
    await centralClosed()
    const before = cwds.length
    const res = await app.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '어디서 시작했어?' } })
    expect(res.statusCode, res.body).toBe(200)
    await vi.waitFor(() => expect(cwds.length).toBe(before + 1), { timeout: 5000, interval: 20 })
    await centralClosed()
    return cwds.at(-1)
  }

  it('작업 폴더 없음: 앱 폴더만 보이고 중앙은 앱 폴더에서 시작한다', async () => {
    expect(await folders()).toEqual({ app: root, work: null, start: root, editable: true })
    expect(await centralCwd()).toBe(root)
  })

  it('작업 폴더를 적으면 거기서 시작하고, 사라지거나 저장소가 아니면 까닭을 보이며 앱 폴더로 물러선다', async () => {
    const dev = makeWork(path.join(tmp, 'dev', 'workbench'))
    const res = await put(dev)
    expect(res.statusCode, res.body).toBe(200)
    expect(res.json()).toEqual({ app: root, work: { path: dev, ok: true }, start: dev, editable: true })
    expect(new Registry(path.join(tmp, 'config')).workFolder).toBe(dev)
    expect(await centralCwd()).toBe(dev)

    fs.rmSync(dev, { recursive: true })
    expect(await folders()).toEqual({ app: root, work: { path: dev, ok: false, why: 'missing', reason: expect.any(String) }, start: root, editable: true })
    expect(await centralCwd()).toBe(root)

    // 폴더는 다시 생겼지만 저장소가 아님
    fs.mkdirSync(dev, { recursive: true })
    expect(await folders()).toMatchObject({ work: { path: dev, ok: false, why: 'not-repo' }, start: root })
    expect(await centralCwd()).toBe(root)

    // 저장소가 되면 다시 켜지 않아도 거기서 시작한다
    fs.mkdirSync(path.join(dev, '.git'))
    expect(await folders()).toMatchObject({ work: { path: dev, ok: true }, start: dev })
    expect(await centralCwd()).toBe(dev)
  })

  it('쓸 수 없는 폴더는 적지 않고 까닭을 알리며, 앞의 값은 그대로다. 빈 글이면 지운다', async () => {
    const dev = path.join(tmp, 'dev', 'workbench')
    for (const bad of [path.join(tmp, 'no-such'), makeWork(path.join(tmp, 'plain'), false), root, path.join(root, '.git'), 'relative/dir']) {
      const res = await put(bad)
      expect(res.statusCode, bad).toBe(400)
      expect(res.json().error).toEqual(expect.any(String))
    }
    expect((await folders()).work).toEqual({ path: dev, ok: true })
    // 모르는 칸은 받지 않는다
    expect((await app.inject({ method: 'PUT', url: '/api/app/folders/work', payload: { path: dev, move: true } })).statusCode).toBe(400)

    const cleared = await put('  ')
    expect(cleared.json()).toEqual({ app: root, work: null, start: root, editable: true })
    expect(await centralCwd()).toBe(root)
  })

  it('~로 적은 경로는 홈으로 푼다 (없는 폴더라 거절)', async () => {
    const res = await put('~/no-such-folder-for-this-test-7f3a')
    expect(res.statusCode).toBe(400)
    expect((await folders()).work).toBeNull()
  })

  it('설치판처럼 앱 저장소 없이 도는 앱: 폴더가 보이지 않고 고칠 수 없으며, 설정에 적혀 있어도 중앙은 설정 폴더의 빈 폴더에서 시작한다', async () => {
    const configDir = path.join(tmp, 'config-bundled')
    const dev = makeWork(path.join(tmp, 'dev', 'workbench'))
    fs.mkdirSync(configDir, { recursive: true })
    fs.writeFileSync(path.join(configDir, 'config.yaml'), `workFolder: ${dev}\n`)
    const seen: string[] = []
    const bundled = buildApp({ configDir, agentRunner: async function* (input: RunInput): AsyncGenerator<RunEvent> { if (input.central) seen.push(input.cwd); yield { type: 'result', ok: true } } })
    expect((await bundled.inject({ method: 'GET', url: '/api/app/folders' })).json()).toEqual({ app: null, work: null, start: null, editable: false })
    expect((await bundled.inject({ method: 'PUT', url: '/api/app/folders/work', payload: { path: dev } })).statusCode).toBe(400)
    expect((await bundled.inject({ method: 'POST', url: '/api/agent-central/messages', payload: { text: '안녕' } })).statusCode).toBe(200)
    await vi.waitFor(() => expect(seen).toEqual([path.join(configDir, 'central')]))
    await bundled.close()
  })

  it('예제 모드: 지어낸 앱 폴더를 보이고 만든 컴퓨터의 경로는 내지 않는다', async () => {
    const sample = buildApp({ configDir: path.join(tmp, 'config-sample'), sandbox: true })
    const f = (await sample.inject({ method: 'GET', url: '/api/app/folders' })).json()
    expect(f).toEqual({ app: '~/.local/share/research-workspace/app', work: null, start: '~/.local/share/research-workspace/app', editable: true })
    await sample.close()
  })
})
