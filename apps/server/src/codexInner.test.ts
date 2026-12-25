import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { sandboxFor } from './agentSandbox.js'
import { innerGits, type InnerGits } from './codexInner.js'
import { accessAt, codexProfile, pinned } from './codexProfile.js'
import { wallFor } from './envFolders.js'
import { git, stayOut, withoutInner } from './git.js'
import { repoInfo } from './gitsync.js'
import { publishPaths } from './pathsync.js'

let tmp = ''
const who = { GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@example.org', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@example.org', GIT_CONFIG_GLOBAL: os.devNull }
const mk = (...p: string[]) => { const d = path.join(...p); fs.mkdirSync(d, { recursive: true }); return d }
const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, env: { ...process.env, ...who }, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' })
const repo = (...p: string[]) => { const d = mk(...p); g(d, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(d, 'f'), '1\n'); g(d, 'add', 'f'); g(d, 'commit', '-qm', '0'); return d }
beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-inner-')))
  for (const [k, v] of Object.entries(who)) vi.stubEnv(k, v)
})
afterAll(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true }) })

describe.skipIf(process.platform === 'win32')('쓰는 폴더 안의 저장소를 찾는다 (명세 138)', () => {
  it('폴더 · 파일 · 링크인 .git과 가리키는 본체를 찾고, node_modules도 보고, 링크인 폴더는 따라가지 않는다', async () => {
    const top = repo(tmp, 'a/top'), side = mk(tmp, 'a/side'), far = repo(tmp, 'a/far')
    const inner = repo(top, 'x/inner'), pack = repo(top, 'node_modules/pack')
    fs.mkdirSync(path.join(top, 'odd/.GIT'), { recursive: true }); g(path.join(top, 'odd'), 'init', '-q')
    const body = mk(side, 'body'); g(side, 'init', '-q', '--bare', 'body'); mk(side, 'tree'); fs.writeFileSync(path.join(side, 'tree/.git'), 'gitdir: ../body\n')
    fs.symlinkSync(far, path.join(top, 'link')); fs.symlinkSync(path.join(far, '.git'), path.join(mk(top, 'l'), '.git'))
    const got = await innerGits([top, side])
    expect(got).toEqual({ roots: [top, side], deny: [path.join(top, 'l/.git'), path.join(pack, '.git'), path.join(top, 'odd/.GIT'), path.join(inner, '.git'), path.join(side, 'tree/.git')].sort(), read: [body], missing: [] })
  })
  it('등록됐지만 받지 않은 하위 저장소의 자리를 색인에서 찾는다. 쓰는 폴더 밖의 것은 뺀다', async () => {
    const top = repo(tmp, 'b/top'), sha = g(top, 'rev-parse', 'HEAD').trim()
    for (const p of ['sub/one', 'two']) g(top, 'update-index', '--add', '--cacheinfo', `160000,${sha},${p}`)
    expect((await innerGits([top]))?.missing).toEqual([path.join(top, 'sub/one'), path.join(top, 'two')])
    expect((await innerGits([mk(top, 'sub')]))?.missing).toEqual([path.join(top, 'sub/one')])
  })
  it('한도를 넘거나 하나라도 읽지 못하면 찾지 못한 것으로 본다', async () => {
    const top = repo(tmp, 'c/top'); repo(top, 'one'); repo(top, 'two')
    expect(await innerGits([top], { dirs: 100, gits: 2 })).toBeDefined()
    expect(await innerGits([top], { dirs: 100, gits: 1 })).toBeUndefined()
    expect(await innerGits([top], { dirs: 2, gits: 9 })).toBeUndefined()
    expect(await innerGits([path.join(tmp, 'c/none')])).toBeUndefined()
    const shut = mk(top, 'shut'); fs.chmodSync(shut, 0)
    try { expect(await innerGits([top])).toBeUndefined() } finally { fs.chmodSync(shut, 0o700) }
    mk(top, 'broken/.git') // git이 읽지 못하는 저장소
    expect(await innerGits([top])).toBeUndefined()
  })
})

describe.skipIf(process.platform === 'win32')('찾은 저장소로 만든 벽', () => {
  it('안쪽 .git의 무늬만 하나씩으로 바뀌고 다른 칸은 그대로다. 앱 고치기는 한 칸도 바뀌지 않는다', async () => {
    vi.spyOn(process, 'getuid').mockReturnValue(7)
    const home = mk(tmp, 'd/home'), proj = repo(home, 'work/proj'), side = mk(home, 'side'), temp = mk(home, 'temp'), inner = repo(proj, 'x/inner')
    g(proj, 'update-index', '--add', '--cacheinfo', `160000,${g(proj, 'rev-parse', 'HEAD').trim()},later`)
    // 격리는 맥에서만 선다. 옮기는 것만 보므로 다른 컴퓨터(CI)에서도 맥처럼 돌린다
    const real = Object.getOwnPropertyDescriptor(process, 'platform')!
    const of = (...a: Parameters<typeof made>) => { Object.defineProperty(process, 'platform', { ...real, value: 'darwin' }); try { return made(...a) } finally { Object.defineProperty(process, 'platform', real) } }
    const made = (app: boolean, found?: InnerGits, readOnly = false) => {
      const wall = wallFor({ cwd: proj, configDir: mk(home, 'cfg'), folders: { read: [], write: [side], files: [], roots: [proj] }, tools: [], readOnly, gits: [], temp, home })!
      const plan = sandboxFor({ cwd: proj, configDir: path.join(home, 'cfg'), readOnly, readable: [], app: false, central: false, home, env: {}, ready: true, wall })!
      return codexProfile(plan, wall, { cwd: proj, readOnly, app, sites: [], kept: ['AGENTS.md', 'f'], ...(found && { inner: found }) })!
    }
    const found = (await innerGits([proj, side]))!, was = of(false).filesystem, now = of(false, found).filesystem
    const only = (a: object, b: object) => Object.entries(a).filter(([k, v]) => Reflect.get(b, k) !== v).map(([k, v]) => `${v} ${k}`).sort()
    const any = '.[gG][iI][tT]'
    expect(only(was, now)).toEqual([proj, side].flatMap((d) => [`deny ${d}/*/**/${any}`, `deny ${d}/*/**/${any}/**`]).sort())
    expect(only(now, was)).toEqual([`deny ${proj}/later/${any}`, `deny ${proj}/later/${any}/**`, `deny ${inner}/.git`].sort())
    if (process.env.RW_SHOW_RULES) console.log([...only(was, now).map((l) => `- ${l}`), ...only(now, was).map((l) => `+ ${l}`)].join('\n').replaceAll(home, '~'))
    expect([accessAt(now, path.join(proj, '.git/config')), accessAt(now, path.join(proj, 'f')), accessAt(now, path.join(inner, '.git/config')), accessAt(now, path.join(inner, 'f'))]).toEqual(['read', 'read', 'deny', 'write'])
    expect(of(true, found)).toEqual(of(true))
    expect(of(false, found, true)).toEqual(of(false, undefined, true))
    expect([pinned(of(false)), pinned(of(false, found)), pinned(of(true, found))]).toEqual([true, false, true])
    // 무늬 글자가 든 경로는 하나씩 적을 수 없다: 무늬로 막는다
    expect(of(false, { ...found, deny: [path.join(proj, 'a[b]/.git')] })).toEqual(of(false))
  })
})

describe.skipIf(process.platform === 'win32')('앱이 부르는 git은 하위 저장소 안에서 git을 돌리지 않는다', () => {
  it('status · diff · fetch · pull에만 인자를 더하고, 이미 정한 것은 그대로 둔다', () => {
    expect(stayOut(['-C', '/a', '-c', 'x=1', 'status', '--', 'p'])).toEqual(['-C', '/a', '-c', 'x=1', 'status', '--ignore-submodules=dirty', '--', 'p'])
    expect(stayOut(['--literal-pathspecs', 'diff', 'HEAD'])).toEqual(['--literal-pathspecs', 'diff', '--ignore-submodules=dirty', 'HEAD'])
    expect([stayOut(['fetch', 'origin']), stayOut(['pull', '--ff-only'])]).toEqual([['fetch', '--no-recurse-submodules', 'origin'], ['pull', '--no-recurse-submodules', '--ff-only']])
    for (const same of [['add', 'status'], ['commit', '-m', 'diff'], ['fetch', '--no-recurse-submodules', 'x'], ['status', '--ignore-submodules=none'], []]) expect(stayOut(same)).toEqual(same)
  })
  it('하위 저장소의 설정에 적힌 명령이 돌지 않고, 커밋이 바뀐 것은 전처럼 보인다', async () => {
    const mark = path.join(tmp, 'e/ran'), hook = path.join(mk(tmp, 'e'), 'mark'), src = repo(tmp, 'e/src'), top = repo(tmp, 'e/top')
    fs.writeFileSync(hook, `#!/bin/sh\necho x >> '${mark}'\n`, { mode: 0o755 })
    mk(top, 'workbench'); fs.writeFileSync(path.join(top, 'workbench/n'), '1\n'); g(top, 'add', '.')
    for (const at of ['in', 'workbench/in']) g(top, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', src, at)
    // 저장소의 .gitmodules가 거꾸로 정해도 듣지 않는다
    for (const at of ['in', 'workbench/in']) for (const [k, v] of [['ignore', 'none'], ['fetchRecurseSubmodules', 'true']]) g(top, 'config', '-f', '.gitmodules', `submodule.${at}.${k}`, v!)
    g(top, 'commit', '-qam', 'sub'); g(tmp, 'clone', '-q', '--bare', top, path.join(tmp, 'e/up.git')); g(top, 'remote', 'add', 'origin', path.join(tmp, 'e/up.git')); g(top, 'fetch', '-q', '--no-recurse-submodules'); g(top, 'branch', '-q', '-u', 'origin/main')
    for (const at of ['in', 'workbench/in']) { g(path.join(top, at), 'config', 'core.fsmonitor', hook); fs.appendFileSync(path.join(top, at, 'f'), '2\n') }
    const ran = () => { const had = fs.existsSync(mark); fs.rmSync(mark, { force: true }); return had }
    g(top, 'status', '--porcelain'); expect(ran()).toBe(true) // 막지 않으면 정말 돈다
    g(top, 'fetch', '-q'); expect(ran()).toBe(true)
    expect(await git(top, ['status', '--porcelain'])).toBe('')
    expect(await git(top, ['diff', '--name-only', 'HEAD'])).toBe('')
    await git(top, ['fetch', '--quiet', 'origin']); expect((await repoInfo(top, { fetch: true })).state).toBe('ok')
    expect(ran()).toBe(false)
    expect(await withoutInner(top, ['workbench'])).toEqual([':(top,exclude,literal)workbench/in'])
    fs.appendFileSync(path.join(top, 'workbench/n'), '2\n')
    expect((await publishPaths(top, ['workbench'], { message: 'm' })).pushed).toBe(true)
    expect(g(top, 'show', '--name-only', '--format=', 'HEAD').trim()).toBe('workbench/n')
    expect(ran()).toBe(false)
    g(path.join(top, 'in'), '-c', 'core.fsmonitor=false', 'commit', '-qam', 'moved')
    expect(await git(top, ['status', '--porcelain'])).toBe('M in')
    expect(ran()).toBe(false)
  }, 60_000)
})
