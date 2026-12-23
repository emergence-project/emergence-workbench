import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { agentCacheDir, KEEP, leanDirFor, leanEnv } from './agentCache.js'
import { sandboxBrief, sandboxFor, type SandboxInput } from './agentSandbox.js'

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
    for (const o of [{ readOnly: true }, { central: true }]) expect(sandboxFor({ ...base, ...o })!.filesystem.allowWrite).toEqual([])
  })

  it('안내: 쓰는 대화에만 링크하는 방법을 알린다', () => {
    expect(sandboxBrief()).toContain('$RW_LEAN_DIR')
    for (const o of [{ readOnly: true }, { central: true }]) expect(sandboxBrief(o)).not.toContain('$RW_LEAN_DIR')
  })
})
