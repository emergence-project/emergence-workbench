import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { ownGitDirs, sandboxFor } from './agentSandbox.js'
import { innerGits, type InnerGits } from './codexInner.js'
import { accessAt, codexProfile, pinned } from './codexProfile.js'
import { wallFor } from './envFolders.js'
import { humanBlocks } from './agentSuggest.js'
import { repoTopOf } from './agentCommit.js'
import { git, innerIn, stayOut, withoutInner } from './git.js'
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
    g(mk(top, 'odd'), 'init', '-q'); fs.renameSync(path.join(top, 'odd/.git'), path.join(top, 'odd/.GIT'))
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
    fs.renameSync(path.join(top, '.git/HEAD'), path.join(top, '.git/HEAD.off')) // 뿌리의 저장소를 읽지 못한다
    expect(await innerGits([top])).toBeUndefined()
  })
  it('찾은 저장소의 설정은 뿌리의 것도 안쪽의 것도 듣지 않는다', async () => {
    const mark = path.join(tmp, 'h/ran'), top = repo(tmp, 'h/top'), inner = repo(top, 'x/inner')
    const ran = () => { const had = fs.existsSync(mark); fs.rmSync(mark, { force: true }); return had }
    for (const at of [top, inner]) {
      for (const d of ['a', 'b']) fs.writeFileSync(path.join(mk(at, d), 'n'), `${d}\n`)
      g(at, 'add', 'a', 'b'); g(at, 'commit', '-qm', '1')
      g(at, 'sparse-checkout', 'init', '--cone', '--sparse-index'); g(at, 'sparse-checkout', 'set', 'a')
      const tree = g(at, 'rev-parse', 'HEAD:b').trim()
      fs.renameSync(path.join(at, '.git/objects', tree.slice(0, 2), tree.slice(2)), path.join(tmp, `h/kept-${path.basename(at)}`))
      for (const [k, v] of [['core.repositoryformatversion', '1'], ['extensions.partialClone', 'origin'], ['remote.origin.url', path.join(tmp, 'h/none')], ['remote.origin.promisor', 'true'], ['remote.origin.uploadpack', `echo x >> '${mark}'; false`]]) g(at, 'config', k!, v!)
      try { g(at, 'ls-files', '-s') } catch { /* 받지 못한다 */ }
      expect(ran()).toBe(true) // 그 저장소의 설정으로 돌리면 정말 돈다
    }
    expect(await innerGits([top])).toMatchObject({ deny: [path.join(inner, '.git')], missing: [] })
    expect(await innerGits([mk(tmp, 'h/side'), path.join(top, 'x')])).toMatchObject({ deny: [path.join(inner, '.git')] })
    expect(await innerGits([inner])).toMatchObject({ deny: [] })
    expect(ran()).toBe(false)
  })
  it('색인이 접혔거나 나뉘었어도 등록된 자리를 찾고, 다른 해시의 저장소는 읽지 못한 것으로 본다', async () => {
    const top = repo(tmp, 'j/top'), sha = g(top, 'rev-parse', 'HEAD').trim()
    for (const d of ['a', 'b']) fs.writeFileSync(path.join(mk(top, d), 'n'), `${d}\n`)
    g(top, 'add', '.'); g(top, 'update-index', '--add', '--cacheinfo', `160000,${sha},c/later`); g(top, 'commit', '-qm', '1')
    g(top, 'sparse-checkout', 'init', '--cone', '--sparse-index'); g(top, 'sparse-checkout', 'set', 'a')
    expect(g(top, 'ls-files', '-s', '--sparse')).toContain('040000 ')
    expect((await innerGits([top]))?.missing).toEqual([path.join(top, 'c/later')])
    g(top, 'sparse-checkout', 'disable'); g(top, 'update-index', '--split-index')
    expect((await innerGits([top]))?.missing).toEqual([path.join(top, 'c/later')])
    const other = mk(tmp, 'j/other'); g(other, 'init', '-q', '--object-format=sha256')
    expect(await innerGits([other])).toBeUndefined()
  })
  it('받지 않은 자리는 디스크에 있는 폴더의 이름으로 적는다', async () => {
    const top = repo(tmp, 'i/top'), sha = g(top, 'rev-parse', 'HEAD').trim(), at = mk(top, 'Sub')
    g(top, 'update-index', '--add', '--cacheinfo', `160000,${sha},sub/One`)
    const same = fs.existsSync(path.join(top, 'sub')) // 대소문자를 가리지 않는 디스크
    expect((await innerGits([top]))?.missing).toEqual([path.join(same ? at : path.join(top, 'sub'), 'One')])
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
    // 읽기만 하는 자리 안의 것도 읽지 못하고, 이 대화의 저장소는 그대로 읽는다
    const wb = path.join(repo(proj, 'workbench/in'), '.git'), more = of(false, { ...found, deny: [...found.deny, wb, path.join(proj, '.git')] }).filesystem
    expect([accessAt(more, path.join(proj, 'workbench/n')), accessAt(more, wb), accessAt(more, path.join(proj, '.git'))]).toEqual(['read', 'deny', 'read'])
    expect([pinned(of(false)), pinned(of(false, found)), pinned(of(true, found))]).toEqual([true, false, true])
    // 꾸민 .git 파일이 쓰는 폴더 안의 다른 저장소를 가리켜도 그 .git은 읽지 못한다 (12/27 피드백)
    const theirs = path.join(repo(side, 'in/theirs'), '.git'), cwd = mk(home, 'work/forged'); fs.writeFileSync(path.join(cwd, '.git'), `gitdir: ${theirs}\n`)
    const plan = sandboxFor({ cwd, configDir: path.join(home, 'cfg'), readOnly: false, readable: [], app: false, central: false, home, env: {}, ready: true })!
    const wall = { closed: [], opened: [cwd, side], allowWrite: [side], denyWrite: [], dirs: [], open: [], write: [side], rules: [] }
    const seen = async () => accessAt(codexProfile(plan, wall, { cwd, readOnly: false, app: false, sites: [], inner: (await innerGits([cwd, side]))! })!.filesystem, theirs)
    expect(await seen()).toBe('deny')
    // 다른 저장소를 품은 폴더를 본체로 꾸며 되가리키게 해도 같다
    fs.writeFileSync(path.join(side, 'in/HEAD'), 'ref: refs/heads/main\n'); fs.writeFileSync(path.join(side, 'in/config'), `[core]\n\tworktree = ${cwd}\n`); fs.writeFileSync(path.join(cwd, '.git'), `gitdir: ${path.join(side, 'in')}\n`)
    expect(ownGitDirs(cwd).commonDir).toBe(path.join(side, 'in')); expect(await seen()).toBe('deny')
    // 격리의 쓰기 금지도 곁의 저장소를 빼 주지 않는다
    const body = mk(side, 'in/theirs/x/worktrees/w'); fs.writeFileSync(path.join(body, 'gitdir'), path.join(cwd, '.git')); fs.writeFileSync(path.join(body, 'commondir'), '../..'); fs.writeFileSync(path.join(cwd, '.git'), `gitdir: ${body}\n`)
    expect(ownGitDirs(cwd).gitDir).toBe(body)
    expect(sandboxFor({ cwd, configDir: path.join(home, 'cfg'), readOnly: false, readable: [], app: false, central: false, home, env: {}, ready: true, wall })!.filesystem.denyWrite).toContain(`${side}/*/**/${any}`)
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
    // 경로의 이름은 옵션이 아니고, 값을 받는 전역 옵션은 값까지 건너뛴다
    expect(stayOut(['status', '--', '--ignore-submodules', 'recurse-submodules.md'])).toEqual(['status', '--ignore-submodules=dirty', '--', '--ignore-submodules', 'recurse-submodules.md'])
    expect(stayOut(['diff', 'recurse-submodules.md'])).toEqual(['diff', '--ignore-submodules=dirty', 'recurse-submodules.md'])
    expect(stayOut(['--git-dir', '.git', '--work-tree=.', 'status'])).toEqual(['--git-dir', '.git', '--work-tree=.', 'status', '--ignore-submodules=dirty'])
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
    expect(withoutInner(await innerIn(top, ['workbench']))).toEqual([':(top,exclude,literal)workbench/in'])
    fs.appendFileSync(path.join(top, 'workbench/n'), '2\n')
    const sent = await publishPaths(top, ['workbench'], { message: 'm' })
    expect([sent.pushed, sent.message.includes('workbench/in')]).toEqual([true, true]) // 안의 고침은 올리지 않았다고 알린다
    expect(g(top, 'show', '--name-only', '--format=', 'HEAD').trim()).toBe('workbench/n')
    expect(ran()).toBe(false)
    g(path.join(top, 'in'), '-c', 'core.fsmonitor=false', 'commit', '-qam', 'moved')
    expect(await git(top, ['status', '--porcelain'])).toBe('M in')
    expect(ran()).toBe(false)
    // 가리키는 커밋이 바뀌면 한 번 올리고, 다음에는 바뀐 것이 없다
    g(path.join(top, 'workbench/in'), '-c', 'core.fsmonitor=false', 'commit', '-qam', 'moved'); fs.appendFileSync(path.join(top, 'workbench/in/f'), '3\n')
    expect(await publishPaths(top, ['workbench'], { message: 'm' })).toMatchObject({ pushed: true, files: ['workbench/in'] })
    expect(await git(top, ['status', '--porcelain', '--', 'workbench'])).toBe('')
    expect(await publishPaths(top, ['workbench'], { message: 'm' })).toMatchObject({ commit: null, pushed: false })
    expect(ran()).toBe(false)
  }, 60_000)
  it('글이 든 폴더에 따로 있는 저장소에서는 git을 돌리지 않는다', async () => {
    const lib = repo(tmp, 'k/lib'), note = path.join(mk(lib, 'concepts'), 'a.md'), mark = path.join(tmp, 'k/ran')
    fs.writeFileSync(note, '글.\n'); g(lib, 'add', '.'); g(lib, 'commit', '-qm', 'n')
    expect([await repoTopOf(note, lib), [...(await humanBlocks(note, undefined, lib))!]]).toEqual([lib, ['글.']])
    const inner = path.join(lib, 'concepts'); g(inner, 'init', '-q'); fs.writeFileSync(path.join(inner, '.gitattributes'), '* filter=x\n')
    g(inner, 'config', 'filter.x.clean', `echo x >> '${mark}'; cat`); g(inner, 'add', '.'); g(inner, 'commit', '-qm', 'n')
    fs.rmSync(mark, { force: true }); fs.appendFileSync(note, '더.\n')
    g(inner, 'blame', 'a.md'); expect(fs.existsSync(mark)).toBe(true); fs.rmSync(mark)
    expect([await repoTopOf(note, lib), await humanBlocks(note, undefined, lib)]).toEqual([null, null])
    expect(fs.existsSync(mark)).toBe(false)
  })
})
