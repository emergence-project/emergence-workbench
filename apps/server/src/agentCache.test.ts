import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { agentCacheDir, KEEP, leanDirFor, leanEnv } from './agentCache.js'
import { leanRepoFor, leanRepoOf, sandboxBrief,sandboxFor, type SandboxInput } from './agentSandbox.js'

// 명세 125 PR 2: 격리된 연구 대화의 Lean 꾸러미 폴더
describe.skipIf(process.platform === 'win32')('Lean 꾸러미 폴더', () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-lean-')))
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const mk = (...p: string[]) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d }
  const cfg = mk('cfg'), root = path.join(tmp, 'cache')

  it('자리: 맥은 Library/Caches, 그 밖은 XDG_CACHE_HOME · ~/.cache, RW_AGENT_CACHE_DIR이 앞선다', () => {
    expect(agentCacheDir({ env: {}, home: '/h', platform: 'darwin' })).toBe('/h/Library/Caches/emergence-workbench/agents')
    expect(agentCacheDir({ env: {}, home: '/h', platform: 'linux' })).toBe('/h/.cache/emergence-workbench/agents')
    expect(agentCacheDir({ env: { XDG_CACHE_HOME: '/x' }, home: '/h', platform: 'linux' })).toBe('/x/emergence-workbench/agents')
    expect(agentCacheDir({ env: { RW_AGENT_CACHE_DIR: '/c' }, home: '/h', platform: 'darwin' })).toBe('/c')
  })

  it('저장소마다 다른 폴더를 만들고, 다시 부르면 같은 폴더다', () => {
    const a = leanDirFor(mk('x', 'repo'), cfg, root)!, b = leanDirFor(mk('y', 'repo'), cfg, root)!
    expect(path.dirname(a)).toBe(path.join(root, 'lean'))
    expect(a).not.toBe(b)
    expect(fs.existsSync(path.join(a, KEEP))).toBe(true)
    expect(leanDirFor(path.join(tmp, 'x', 'repo'), cfg, root)).toBe(a)
    expect(leanEnv(a)).toEqual({ RW_LEAN_DIR: a, MATHLIB_CACHE_DIR: path.join(a, 'mathlib-cache') })
  })

  it('폴더가 링크로 바뀌었으면 치우고 진짜 폴더로 되살린다', () => {
    const repo = mk('z', 'repo'), dir = leanDirFor(repo, cfg, root)!, home = mk('home')
    fs.rmSync(dir, { recursive: true }); fs.symlinkSync(home, dir)
    const again = leanDirFor(repo, cfg, root)
    expect(again).toBe(dir)
    expect(fs.lstatSync(again!).isSymbolicLink()).toBe(false)
    expect(fs.realpathSync(again!)).not.toBe(fs.realpathSync(home))
  })

  it('그 안의 KEEP이 링크로 바뀌었으면 열지 않는다', () => {
    const repo = mk('z2', 'repo'), dir = leanDirFor(repo, cfg, root)!, home = mk('home2')
    fs.rmSync(path.join(dir, KEEP)); fs.symlinkSync(home, path.join(dir, KEEP))
    expect(leanDirFor(repo, cfg, root)).toBeUndefined()
  })

  it('앱 설정 폴더나 작업 폴더와 겹치면 열지 않는다', () => {
    const repo = mk('w', 'repo')
    expect(leanDirFor(repo, cfg, path.join(cfg, 'cache'))).toBeUndefined()
    expect(leanDirFor(repo, cfg, path.join(repo, 'cache'))).toBeUndefined()
    expect(leanDirFor(path.join(tmp, 'none'), cfg, root)).toBeUndefined()
  })

  it('격리: 쓰는 연구 대화에만 그 폴더 하나를 열고 KEEP은 막는다', () => {
    const repo = mk('v', 'repo'), leanDir = leanDirFor(repo, cfg, root)!
    const base: SandboxInput = { cwd: repo, readable: [], app: false, central: false, readOnly: false, configDir: cfg, home: '/h', env: {}, appHosts: [], addresses: [], ready: false, leanDir }
    const s = sandboxFor(base)!
    expect(s.filesystem.allowWrite).toEqual([leanDir])
    expect(s.filesystem.denyWrite).toContain(path.join(leanDir, KEEP))
    // 읽기 전용 · 중앙은 아무 것도 열지 않는다
    for (const o of [{ readOnly: true }, { central: true }]) expect(sandboxFor({ ...base, ...o })!.filesystem.allowWrite).toEqual([])
    // 앱 고치기 대화는 Lean 폴더를 열지 않는다 (agentSandbox 의 !o.app 조건을 빼면 leanDir 가 allowWrite 에 들어와 이 줄이 실패한다)
    const clone = mk('appclone', 'repo'); mk('appclone', 'repo', '.git')
    const appS = sandboxFor({ ...base, cwd: clone, app: true, appBox: true, leanDir })!
    expect(appS.filesystem.allowWrite).not.toContain(leanDir)
  })

  const leanOf = (cwd: string) => leanDirFor(leanRepoOf(cwd), cfg, root, cwd)
  const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd, stdio: 'pipe' })

  it('본 폴더와 worktree(git이 만든 것)는 같은 Lean 폴더, 다른 저장소는 다른 폴더', () => {
    const main = mk('m', 'main'), other = mk('m', 'other'), wt = path.join(tmp, 'm', 'wt')
    for (const d of [main, other]) { git(d, 'init', '-q'); git(d, 'commit', '-q', '--allow-empty', '-m', 'x') }
    git(main, 'worktree', 'add', '-q', '--detach', wt)
    expect(leanOf(main)).toBeDefined()
    expect(leanOf(wt)).toBe(leanOf(main))
    expect(leanOf(other)).toBeDefined()
    expect(leanOf(other)).not.toBe(leanOf(main))
    // 캐시 자리가 worktree 안이면 열지 않는다
    expect(leanDirFor(leanRepoOf(wt), cfg, path.join(wt, 'cache'), wt)).toBeUndefined()
  })

  it('.git 을 바꿔치기해도 다른 저장소의 Lean 폴더를 열지 못한다', () => {
    const main = mk('s', 'main'); mk('s', 'main', '.git')
    // 1) .git 이 다른 저장소의 git 폴더를 가리키는 꼴: commondir 가 저장소 밖(본 저장소의 worktrees/ 아래가 아님)이라 믿지 않는다
    const evil = mk('s', 'evil'), fake = mk('s', 'evil', 'fake')
    fs.writeFileSync(path.join(fake, 'commondir'), `${path.join(tmp, 's', 'main', '.git')}\n`)
    fs.writeFileSync(path.join(evil, '.git'), `gitdir: ${fake}\n`)
    expect(leanRepoOf(evil)).toBe(evil)
    expect(leanOf(evil)).not.toBe(leanOf(main))
    // 2) 본 저장소의 진짜 worktree 를 가리켜도 그 worktree 의 gitdir 가 이 폴더를 되가리키지 않으면 믿지 않는다
    const wtGit = mk('s', 'main', '.git', 'worktrees', 'real')
    fs.writeFileSync(path.join(wtGit, 'commondir'), '../..\n')
    fs.writeFileSync(path.join(wtGit, 'gitdir'), `${path.join(tmp, 's', 'real', '.git')}\n`)
    const evil2 = mk('s', 'evil2')
    fs.writeFileSync(path.join(evil2, '.git'), `gitdir: ${wtGit}\n`)
    expect(leanRepoOf(evil2)).toBe(evil2)
    expect(leanOf(evil2)).not.toBe(leanOf(main))
  })

  it('.git 이 다른 저장소의 .git 을 바로 가리키거나 그리로 가는 링크여도 열지 못한다', () => {
    const git = mk('d', 'main', '.git')
    const direct = mk('d', 'direct'), link = mk('d', 'link')
    fs.writeFileSync(path.join(direct, '.git'), `gitdir: ${git}\n`)
    fs.symlinkSync(git, path.join(link, '.git'))
    expect(leanRepoOf(direct)).toBe(direct)
    expect(leanRepoOf(link)).toBe(link)
  })

  it('되가리키는 기록까지 꾸며도, 작업 폴더 안이거나 worktrees/ 아래가 아니면 믿지 않는다', () => {
    const forge = (cwd: string, gitDir: string) => {
      fs.writeFileSync(path.join(gitDir, 'gitdir'), `${path.join(cwd, '.git')}\n`)
      fs.writeFileSync(path.join(cwd, '.git'), `gitdir: ${gitDir}\n`)
      return leanRepoOf(cwd)
    }
    // 다른 저장소(n/outer) 안에 있는 작업 폴더가 제 안에 꾸민 것: 믿으면 바깥 저장소의 자리가 나온다
    const inner = mk('n', 'outer', 'worktrees')
    expect(forge(inner, mk('n', 'outer', 'worktrees', 'fake'))).toBe(inner)
    const cwd = mk('n', 'cwd')
    expect(forge(cwd, mk('n', 'outer', 'sub', 'fake'))).toBe(cwd)
  })

  it('폴더만 지운 worktree 의 기록이 남아 있어도, 그 자리나 그 위에 둔 링크로는 열지 못한다', () => {
    const main = mk('l', 'main')
    git(main, 'init', '-q'); git(main, 'commit', '-q', '--allow-empty', '-m', 'x')
    for (const [name, at] of [['gone', 'gone'], ['w', 'up/w']] as const) {
      const old = path.join(tmp, 'l', at)
      git(main, 'worktree', 'add', '-q', '--detach', old)
      fs.rmSync(path.join(tmp, 'l', at.split('/')[0]!), { recursive: true })
      // 작업 폴더 이름을 같게 해, 위 폴더를 링크로 바꾼 꼴도 이 작업 폴더로 이어지게 한다
      const mine = mk('l', `mine-${name}`, 'w')
      fs.writeFileSync(path.join(mine, '.git'), `gitdir: ${path.join(main, '.git', 'worktrees', name)}\n`)
      fs.symlinkSync(at.includes('/') ? path.dirname(mine) : mine, path.join(tmp, 'l', at.split('/')[0]!))
      expect(fs.realpathSync(old)).toBe(mine)
      expect(leanRepoOf(mine)).toBe(mine)
      expect(leanOf(mine)).not.toBe(leanOf(main))
    }
  })

  it('링크를 거친 경로(맥의 /tmp · /var)로 만들거나 옮긴 진짜 worktree 는 알아본다', () => {
    const main = mk('t', 'main'), alias = path.join(tmp, 't', 'alias')
    fs.symlinkSync(mk('t', 'deep'), alias)
    git(main, 'init', '-q'); git(main, 'commit', '-q', '--allow-empty', '-m', 'x')
    git(main, 'worktree', 'add', '-q', '--detach', path.join(alias, 'w1'))
    git(main, 'worktree', 'add', '-q', '--detach', path.join(tmp, 't', 'w2'))
    git(main, 'worktree', 'move', path.join(tmp, 't', 'w2'), path.join(alias, 'moved'))
    // os.tmpdir() 는 맥에서 /var/… (→ /private/var/…)다
    const sys = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-lean-sys-'))
    try {
      git(main, 'worktree', 'add', '-q', '--detach', path.join(sys, 'w3'))
      for (const wt of [path.join(alias, 'w1'), path.join(alias, 'moved'), path.join(sys, 'w3')]) expect([wt, leanRepoOf(wt)]).toEqual([wt, main])
    } finally { fs.rmSync(sys, { recursive: true, force: true }) }
  })

  it('판정한 뒤에 그 자리를 다른 저장소로 가는 링크로 바꿔도 열지 않는다', () => {
    const main = mk('r', 'main'), cwd = mk('r', 'cwd'), x = path.join(tmp, 'r', 'x'), g = mk('r', 'x', '.git', 'worktrees', 'a')
    fs.writeFileSync(path.join(g, 'gitdir'), `${path.join(cwd, '.git')}\n`)
    fs.writeFileSync(path.join(cwd, '.git'), `gitdir: ${g}\n`)
    const repo = leanRepoOf(cwd)
    expect(repo).toBe(x)
    fs.rmSync(x, { recursive: true }); fs.symlinkSync(main, x)
    expect(leanDirFor(repo, cfg, root, cwd)).toBeUndefined()
  })

  it('대소문자가 다른 경로로 만든 진짜 worktree 를 알아보고, 이름만 비슷한 다른 폴더나 링크는 믿지 않는다', () => {
    const main = mk('c', 'main'), wt = path.join(mk('c', 'Upper'), 'w'), typed = path.join(tmp, 'c', 'upper', 'w')
    git(main, 'init', '-q'); git(main, 'commit', '-q', '--allow-empty', '-m', 'x')
    if (fs.existsSync(path.dirname(typed))) { // 대소문자를 가리지 않는 디스크 (맥)
      git(main, 'worktree', 'add', '-q', '--detach', typed)
      expect(fs.readFileSync(path.join(main, '.git', 'worktrees', 'w', 'gitdir'), 'utf8')).toContain('/upper/')
      expect(leanRepoOf(wt)).toBe(main)
    } else { // 가리는 디스크 (리눅스): 두 이름은 다른 폴더다
      git(main, 'worktree', 'add', '-q', '--detach', typed)
      fs.mkdirSync(wt); fs.copyFileSync(path.join(typed, '.git'), path.join(wt, '.git'))
      expect(leanRepoOf(wt)).toBe(wt)
      fs.rmSync(path.dirname(typed), { recursive: true }); fs.symlinkSync(path.dirname(wt), path.dirname(typed))
      expect(leanRepoOf(wt)).toBe(wt)
    }
  })

  /** 실행기가 받는 폴더: 저장소를 정하고(적고) 그 폴더를 만든다 */
  const pinned = (cwd: string, conf: string) => { const r = leanRepoFor(cwd, conf); return r && leanDirFor(r.repo, conf, root, cwd, r.own) }
  const withWorktree = (at: string) => {
    const conf = mk(at, 'conf'), main = mk(at, 'main'), wt = path.join(tmp, at, 'wt')
    git(main, 'init', '-q'); git(main, 'commit', '-q', '--allow-empty', '-m', 'x'); git(main, 'worktree', 'add', '-q', '--detach', wt)
    return { conf, main, wt, shared: pinned(wt, conf)!, stale: path.join(main, '.git', 'worktrees', 'wt') }
  }

  it('정상 worktree 를 다시 열면 같은 폴더를 그대로 쓰고, 적어 둔 것을 고치지 않는다', () => {
    const { conf, main, wt, shared } = withWorktree('p1'), file = path.join(conf, 'lean-repos.json'), before = fs.readFileSync(file, 'utf8')
    expect(shared).toBeDefined()
    fs.writeFileSync(path.join(wt, 'note.md'), 'x')
    for (const d of [wt, main, wt]) expect(pinned(d, conf)).toBe(shared)
    expect(fs.readFileSync(file, 'utf8')).toBe(before)
  })

  it('worktree 를 지운 자리에 다른 저장소를 두면 앞 저장소의 폴더를 주지 않는다. 남은 등록에 맞춰 .git 을 꾸며도 같다', () => {
    const { conf, main, wt, shared, stale } = withWorktree('p2')
    fs.rmSync(wt, { recursive: true }); fs.mkdirSync(wt); git(wt, 'init', '-q')
    const own = pinned(wt, conf)
    expect(own).toBeDefined()
    expect(own).not.toBe(shared)
    // 새 저장소의 에이전트가 앞 저장소에 남은 등록을 가리킨다: leanRepoOf 만으로는 막지 못한다
    fs.rmSync(path.join(wt, '.git'), { recursive: true }); fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${stale}\n`)
    expect(leanRepoOf(wt)).toBe(main)
    expect(pinned(wt, conf)).toBe(own)
    expect(pinned(main, conf)).toBe(shared)
  })

  it('앱이 다시 열기 전에 .git 이 이미 꾸며져 있어도, 새로 만든 폴더면 앞 저장소의 폴더를 주지 않는다', () => {
    const { conf, main, wt, shared, stale } = withWorktree('p3')
    fs.renameSync(wt, `${wt}-old`); fs.mkdirSync(wt); fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${stale}\n`)
    expect(leanRepoOf(wt)).toBe(main)
    expect(pinned(wt, conf)).not.toBe(shared)
  })

  it('폴더는 그대로 두고 안만 다른 저장소로 바꾼 뒤 .git 을 되돌려도 앞 저장소의 폴더로 돌아가지 않는다', () => {
    const { conf, main, wt, shared } = withWorktree('p4'), dotGit = path.join(wt, '.git'), was = fs.readFileSync(dotGit)
    fs.rmSync(dotGit); git(wt, 'init', '-q')
    const own = pinned(wt, conf)
    expect(own).not.toBe(shared)
    fs.rmSync(dotGit, { recursive: true }); fs.writeFileSync(dotGit, was)
    expect(leanRepoOf(wt)).toBe(main)
    expect(pinned(wt, conf)).toBe(own)
  })

  it('본 폴더 자리에 다른 저장소를 두면 새 폴더를 쓰고, 그 저장소의 worktree 와 함께 쓴다', () => {
    const { conf, main, wt, shared } = withWorktree('p5')
    fs.renameSync(main, `${main}-old`); fs.mkdirSync(main)
    git(main, 'init', '-q'); git(main, 'commit', '-q', '--allow-empty', '-m', 'y')
    const wt2 = path.join(tmp, 'p5', 'wt2'); git(main, 'worktree', 'add', '-q', '--detach', wt2)
    const next = pinned(wt2, conf)
    expect(next).toBeDefined()
    expect(next).not.toBe(shared)
    expect(pinned(main, conf)).toBe(next)
    // 앞 저장소의 worktree 는 본체를 잃었다: 둘 가운데 어느 폴더도 받지 않는다
    expect([shared, next]).not.toContain(pinned(wt, conf))
  })

  it('적을 수 없는 자리면 열지 않는다', () => {
    const conf = mk('p', 'conf'), wt = mk('p', 'wt'), file = path.join(conf, 'lean-repos.json')
    expect(leanRepoFor(wt, conf)).toEqual({ repo: wt })
    // 설정 폴더가 작업 폴더 안이면 에이전트가 그 파일을 쓸 수 있다
    expect(leanRepoFor(path.join(tmp, 'p'), conf)).toBeUndefined()
    // 설정 폴더 자리에 파일이 있어 적지 못함
    expect(leanRepoFor(wt, file)).toBeUndefined()
  })

  it('상대 경로로 이은 worktree 도 알아보고, 한 폴더에 있는 bare 저장소 둘은 섞지 않는다', () => {
    const add = (common: string, name: string) => {
      const g = mk('b', common, 'worktrees', name), wt = mk('b', name)
      fs.writeFileSync(path.join(g, 'commondir'), '../..\n')
      fs.writeFileSync(path.join(g, 'gitdir'), `${path.relative(g, path.join(wt, '.git'))}\n`)
      fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${path.relative(wt, g)}\n`)
      return leanRepoOf(wt)
    }
    expect(add('main/.git', 'wt')).toBe(path.join(tmp, 'b', 'main'))
    expect(add('one.git', 'w1')).not.toBe(add('two.git', 'w2'))
    expect(leanRepoOf(path.join(tmp, 'b', 'w1'))).toBe(path.join(tmp, 'b', 'one.git'))
  })

  it('안내: 쓰는 대화에만 링크하는 방법을 알린다', () => {
    expect(sandboxBrief()).toContain('$RW_LEAN_DIR')
    for (const o of [{ readOnly: true }, { central: true }]) expect(sandboxBrief(o)).not.toContain('$RW_LEAN_DIR')
  })
})
