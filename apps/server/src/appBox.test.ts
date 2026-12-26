// 앱 고치기 대화의 격리 스위치와, 격리 밖의 서버가 그 작업 폴더를 다루는 길 (12/22 명세 58 PR 4). 실제 격리의 벽은 맥에서 따로 시험했다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appBoxAsked, appBoxOn, boxedClone, freshKeyForBox, setAppBox } from './appBox.js'
import { syncClone } from './appInstall.js'
import { isolationHere } from './agentIsolation.js'
import { sandboxFor, type SandboxInput } from './agentSandbox.js'
import { appEnv, appWorktrees, type AppProfile } from './appWorktree.js'
import { setFallbackIdentity } from './git.js'

const mac = process.platform === 'darwin'
const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).toString().trim()

let tmp: string
beforeEach(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-box-')) })
afterEach(() => { setAppBox(false); fs.rmSync(tmp, { recursive: true, force: true }) })

describe('스위치 파일', () => {
  it('파일이 없으면 꺼져 있고, 켠 뒤 처음 한 번만 옛 열쇠를 지운다', () => {
    const key = path.join(tmp, 'app-key')
    fs.writeFileSync(key, 'old')
    expect(appBoxAsked(tmp)).toBe(false)
    expect(freshKeyForBox(tmp)).toBe(false)
    expect(fs.existsSync(key)).toBe(true)
    fs.writeFileSync(path.join(tmp, 'app-box'), 'new\n')
    expect(appBoxAsked(tmp)).toBe(true)
    expect(freshKeyForBox(tmp)).toBe(true)
    expect(fs.existsSync(key)).toBe(false)
    fs.writeFileSync(key, 'fresh')
    expect(freshKeyForBox(tmp)).toBe(false)
    expect(fs.readFileSync(key, 'utf8')).toBe('fresh')
  })
  it('맥에서만 켜지고, 설정의 격리 칸이 따라 바뀐다', () => {
    expect(isolationHere().kinds).toMatchObject({ app: 'off', feedback: 'off', screen: 'off', sub: 'follow' })
    setAppBox(true)
    expect(appBoxOn('darwin')).toBe(true)
    expect(appBoxOn('linux')).toBe(false)
    expect(appBoxOn('win32')).toBe(false)
    expect(isolationHere().kinds.app).toBe(mac ? 'on' : 'off')
  })
})

describe('작업 폴더 (실제 git)', () => {
  let root: string, dir: string, installs: string[][]
  const install = async (stage: string) => {
    installs.push(fs.readdirSync(stage).sort())
    for (const d of ['', 'apps/web']) { fs.mkdirSync(path.join(stage, d, 'node_modules'), { recursive: true }); fs.writeFileSync(path.join(stage, d, 'node_modules', 'mark'), String(installs.length)) }
  }
  const PROFILE: AppProfile = { name: 'x', about: false, checks: [{ name: 'evil', needs: 'package.json', cmd: 'node', args: ['-e', 'require("fs").writeFileSync("ran", "x")'] }] }
  const work = () => appWorktrees(root, path.join(tmp, 'config', 'agent-worktrees'), undefined, PROFILE, async (_d, args) => (args[1] === 'list' ? '[{"number":5,"url":"u","isCrossRepository":false}]' : '[]'))
  afterEach(() => setFallbackIdentity(null))
  beforeEach(async () => {
    // CI에는 git 이름이 없다: 앱이 병합 커밋을 만들 이름
    setFallbackIdentity({ name: 't', email: 't@example.invalid' })
    installs = []
    const origin = path.join(tmp, 'origin.git')
    root = path.join(tmp, 'app')
    g(tmp, 'init', '--bare', '-b', 'main', origin); g(tmp, 'clone', origin, root)
    fs.mkdirSync(path.join(root, 'apps/web'), { recursive: true })
    for (const [f, t] of [['README.md', 'app\n'], ['.gitignore', 'node_modules\n'], ['pnpm-lock.yaml', 'lock: 1\n'], ['apps/web/package.json', '{"name":"web"}\n'], ['tool.sh', 'echo hi\n']] as const) fs.writeFileSync(path.join(root, f), t)
    g(root, 'add', '.'); g(root, 'commit', '-m', 'first'); g(root, 'push', 'origin', 'HEAD:main')
    dir = (await work().prepare('2026-12-22-bbbbbbbb')).dir
    // prepare가 진짜 pnpm을 부르지 않게 package.json은 나중에 더한다
    fs.writeFileSync(path.join(root, 'package.json'), '{"name":"app"}\n'); g(root, 'add', '.'); g(root, 'commit', '-m', 'second'); g(root, 'push', 'origin', 'HEAD:main')
  })

  it('최신 main을 병합하고, 그 main의 꾸러미 목록만 따로 만든 폴더에서 깐다. 커밋하지 않은 고침이 있으면 갈라진 main의 것만 본다', async () => {
    fs.writeFileSync(path.join(dir, 'new.txt'), 'x')
    const first = await syncClone(root, dir, install)
    expect(first).toMatchObject({ installed: false, merge: { state: 'dirty' } }) // 갈라진 커밋에는 package.json이 없다
    expect(g(dir, 'rev-parse', 'refs/remotes/origin/main')).toBe(g(root, 'rev-parse', 'HEAD'))
    fs.rmSync(path.join(dir, 'new.txt'))
    const r = await syncClone(root, dir, install)
    expect(r).toEqual({ base: g(root, 'rev-parse', 'HEAD'), installed: true, changed: [], merge: { state: 'merged', files: [] } })
    expect(installs).toEqual([['apps', 'package.json', 'pnpm-lock.yaml']])
    expect(fs.readFileSync(path.join(dir, 'apps/web/node_modules/mark'), 'utf8')).toBe('1')
    // 잠금 파일이 그대로면 다시 깔지 않는다
    expect((await syncClone(root, dir, install)).installed).toBe(false)
    expect(fs.readdirSync(path.dirname(dir)).filter((n) => n.startsWith('.install-'))).toEqual([])
  })

  it('충돌로 병합이 열려 있으면 병합하는 main과 견준다: main이 바꾼 꾸러미 파일을 브랜치가 바꿨다고 하지 않는다', async () => {
    fs.writeFileSync(path.join(dir, 'README.md'), 'mine\n'); fs.writeFileSync(path.join(dir, 'apps/web/package.json'), '{"name":"mine"}\n')
    g(dir, 'commit', '-qam', 'mine')
    fs.writeFileSync(path.join(root, 'README.md'), 'theirs\n'); fs.writeFileSync(path.join(root, 'pnpm-lock.yaml'), 'lock: 2\n'); fs.writeFileSync(path.join(root, 'apps/web/package.json'), '{"name":"theirs"}\n')
    g(root, 'commit', '-qam', 'third'); g(root, 'push', '-q', 'origin', 'HEAD:main')
    const main = g(root, 'rev-parse', 'HEAD')
    // 브랜치가 정말 바꾼 것(충돌한 것도)만, 한 번씩
    expect(await syncClone(root, dir, install)).toEqual({ base: main, installed: true, changed: ['apps/web/package.json'], merge: { state: 'conflict', files: ['README.md', 'apps/web/package.json'] } })
    // 풀기 전에 다시 불러도 같다
    expect(await syncClone(root, dir, install)).toEqual({ base: main, installed: false, changed: ['apps/web/package.json'], merge: { state: 'open', files: ['README.md', 'apps/web/package.json'] } })
    fs.writeFileSync(path.join(dir, 'README.md'), 'both\n'); fs.writeFileSync(path.join(dir, 'apps/web/package.json'), '{"name":"theirs"}\n')
    g(dir, 'add', '-A'); g(dir, 'commit', '-q', '--no-edit')
    expect(await syncClone(root, dir, install)).toEqual({ base: main, installed: false, changed: [], merge: { state: 'already', files: [] } })
  })

  it('에이전트가 고친 꾸러미 목록은 깔지 않고 알리기만 한다. 앱 저장소의 main에 없는 커밋은 거절한다', async () => {
    g(dir, 'fetch', '-q', 'origin', 'main'); g(dir, 'merge', '-q', 'FETCH_HEAD')
    fs.writeFileSync(path.join(dir, 'package.json'), '{"scripts":{"preinstall":"evil"}}\n')
    let seen = ''
    const r = await syncClone(root, dir, async (stage) => { seen = fs.readFileSync(path.join(stage, 'package.json'), 'utf8'); await install(stage) })
    expect(r.changed).toEqual(['package.json'])
    expect(seen).toBe('{"name":"app"}\n')
    expect(JSON.stringify(seen)).not.toContain('evil')
  })

  it.skipIf(process.platform === 'win32')('폴더를 밖으로 가는 링크로 바꿔 놓으면 그 자리에는 깔지 않는다', async () => {
    g(dir, 'fetch', '-q', 'origin', 'main'); g(dir, 'merge', '-q', 'FETCH_HEAD')
    const out = path.join(tmp, 'outside'); fs.mkdirSync(out)
    fs.rmSync(path.join(dir, 'apps/web'), { recursive: true }); fs.symlinkSync(out, path.join(dir, 'apps/web'))
    await syncClone(root, dir, install)
    expect(fs.readdirSync(out)).toEqual([])
    expect(fs.existsSync(path.join(dir, 'node_modules/mark'))).toBe(true)
  })

  it.runIf(mac)('격리가 켜진 대화의 검사는 서버가 돌리지 않는다. 꺼져 있으면 전처럼 돌린다', async () => {
    const w = work(), branch = g(dir, 'branch', '--show-current')
    g(dir, 'fetch', '-q', 'origin', 'main'); g(dir, 'merge', '-q', 'FETCH_HEAD')
    setAppBox(true)
    fs.writeFileSync(path.join(dir, 'a.txt'), 'a')
    await w.submit(dir, branch, { title: 'a', body: '' })
    expect(fs.existsSync(path.join(dir, 'ran'))).toBe(false)
    setAppBox(false)
    fs.writeFileSync(path.join(dir, 'b.txt'), 'b')
    await w.submit(dir, branch, { title: 'b', body: '' })
    expect(fs.existsSync(path.join(dir, 'ran'))).toBe(true)
  })

  it('.git/commondir로 다른 저장소를 가리키는 작업 폴더에서는 서버가 git을 돌리지 않는다', async () => {
    fs.writeFileSync(path.join(dir, '.git/commondir'), path.join(root, '.git'))
    await expect(syncClone(root, dir, install)).rejects.toThrow('points to another repository')
  })

  it.runIf(mac)('떼어 낸 작업 폴더만 격리에 넣는다: 옛 worktree 대화 · RW_AGENT_SANDBOX=0 · 스위치 끔은 넣지 않는다', () => {
    const cfg = path.join(tmp, 'config'), old = path.join(tmp, 'config/agent-worktrees/old')
    g(root, 'worktree', 'add', '-q', '-b', 'old', old)
    const inp = (o: Partial<SandboxInput>): SandboxInput => ({ cwd: dir, readable: [], app: true, appBox: true, central: false, readOnly: false, configDir: cfg, home: '/h', env: {}, appHosts: [], addresses: [], ready: true, ...o })
    expect(sandboxFor(inp({ cwd: old }))).toBeUndefined()
    expect(sandboxFor(inp({ appBox: false }))).toBeUndefined()
    expect(sandboxFor(inp({ env: { RW_AGENT_SANDBOX: '0' } }))).toBeUndefined()
    const s = sandboxFor(inp({}))!
    expect(s).toMatchObject({ enabled: true, failIfUnavailable: true, allowUnsandboxedCommands: false })
    expect(s.filesystem.denyRead).toContain(cfg)
    expect(s.filesystem.allowRead).toContain(dir)
    expect(s.filesystem.allowWrite).toEqual([])
    expect(s.network.allowLocalBinding).toBe(true)
    setAppBox(true)
    expect(boxedClone(dir, {})).toBe(true)
    expect(boxedClone(old, {})).toBe(false)
    expect(boxedClone(dir, { RW_AGENT_SANDBOX: '0' })).toBe(false)
    // pnpm은 다른 버전을 받으려고 저장소를 열지 않고, 스크립트는 막힌 앱 설정 폴더 대신 작업 폴더의 빈 폴더를 본다 (명세 134)
    expect(appEnv('c1', dir)).toMatchObject({ CHOKIDAR_USEPOLLING: '1', pnpm_config_pm_on_fail: 'ignore', RW_CONFIG_DIR: path.join(dir, '.sandbox', 'agent-config') })
    for (const k of ['CHOKIDAR_USEPOLLING', 'pnpm_config_pm_on_fail', 'RW_CONFIG_DIR']) expect(appEnv('c1', old)).not.toHaveProperty(k)
  })
})
