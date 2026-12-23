import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { agentCacheDir, KEEP, leanDirFor, leanEnv, leanFor, wantsLean } from './agentCache.js'
import { repoIdentity, sandboxBrief, sandboxFor, type SandboxInput } from './agentSandbox.js'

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

  it('조건: 쓰는 연구 대화만 Lean 폴더를 받는다 (wantsLean · leanFor)', () => {
    expect(wantsLean({ write: 'write' })).toBe(true)
    expect(wantsLean({ write: 'notes' })).toBe(true)
    expect(wantsLean({ write: 'read' })).toBe(false)
    expect(wantsLean({ appChat: 'x', write: 'write' })).toBe(false)
    expect(wantsLean({ central: true, write: 'write' })).toBe(false)
    const repo = mk('f', 'repo'), got = leanFor(repoIdentity(repo), cfg, root)!
    expect(got.dir).toBe(leanDirFor(repoIdentity(repo), cfg, root))
    expect(got.env.RW_LEAN_DIR).toBe(got.dir)
  })

  it('저장소 신원: 본 폴더와 worktree 는 같은 Lean 폴더, 다른 저장소는 다른 폴더', () => {
    const main = mk('m', 'main'), gitDir = mk('m', 'main', '.git')
    const wtGit = mk('m', 'main', '.git', 'worktrees', 'wt')
    fs.writeFileSync(path.join(wtGit, 'commondir'), '../..\n')
    fs.writeFileSync(path.join(wtGit, 'gitdir'), `${path.join(tmp, 'm', 'wt', '.git')}\n`)
    const wt = mk('m', 'wt')
    fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${wtGit}\n`)
    const other = mk('m', 'other'); mk('m', 'other', '.git')
    expect(repoIdentity(wt)).toBe(repoIdentity(main))
    expect(leanFor(repoIdentity(wt), cfg, root)!.dir).toBe(leanFor(repoIdentity(main), cfg, root)!.dir)
    expect(repoIdentity(other)).not.toBe(repoIdentity(main))
    expect(leanFor(repoIdentity(other), cfg, root)!.dir).not.toBe(leanFor(repoIdentity(main), cfg, root)!.dir)
    expect(gitDir).toBeTruthy()
  })

  it('.git 을 바꿔치기해도 다른 저장소의 Lean 폴더를 열지 못한다', () => {
    const main = mk('s', 'main'); mk('s', 'main', '.git')
    // 1) .git 이 다른 저장소의 git 폴더를 가리키는 꼴: commondir 가 저장소 밖(본 저장소의 worktrees/ 아래가 아님)이라 믿지 않는다
    const evil = mk('s', 'evil'), fake = mk('s', 'evil', 'fake')
    fs.writeFileSync(path.join(fake, 'commondir'), `${path.join(tmp, 's', 'main', '.git')}\n`)
    fs.writeFileSync(path.join(evil, '.git'), `gitdir: ${fake}\n`)
    expect(repoIdentity(evil)).toBe(fs.realpathSync(evil))
    expect(leanFor(repoIdentity(evil), cfg, root)!.dir).not.toBe(leanFor(repoIdentity(main), cfg, root)!.dir)
    // 2) 본 저장소의 진짜 worktree 를 가리켜도 그 worktree 의 gitdir 가 이 폴더를 되가리키지 않으면 믿지 않는다
    const wtGit = mk('s', 'main', '.git', 'worktrees', 'real')
    fs.writeFileSync(path.join(wtGit, 'commondir'), '../..\n')
    fs.writeFileSync(path.join(wtGit, 'gitdir'), `${path.join(tmp, 's', 'real', '.git')}\n`)
    const evil2 = mk('s', 'evil2')
    fs.writeFileSync(path.join(evil2, '.git'), `gitdir: ${wtGit}\n`)
    expect(repoIdentity(evil2)).toBe(fs.realpathSync(evil2))
    expect(leanFor(repoIdentity(evil2), cfg, root)!.dir).not.toBe(leanFor(repoIdentity(main), cfg, root)!.dir)
  })

  it('안내: 쓰는 대화에만 링크하는 방법을 알린다', () => {
    expect(sandboxBrief()).toContain('$RW_LEAN_DIR')
    for (const o of [{ readOnly: true }, { central: true }]) expect(sandboxBrief(o)).not.toContain('$RW_LEAN_DIR')
  })
})
