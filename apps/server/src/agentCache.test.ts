import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { agentCacheDir, agentCacheEnv, agentCacheFor } from './agentCache.js'
import { sandboxFor } from './agentSandbox.js'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-cache-')))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

describe('앱 전용 캐시 폴더 (12/15 하네스 1단계)', () => {
  it('자리: 맥은 Library/Caches, 그 밖은 XDG_CACHE_HOME · ~/.cache, RW_AGENT_CACHE_DIR 이 앞선다', () => {
    expect(agentCacheDir({ env: {}, home: '/h', platform: 'darwin' })).toBe('/h/Library/Caches/emergence-workbench/agents')
    expect(agentCacheDir({ env: {}, home: '/h', platform: 'linux' })).toBe('/h/.cache/emergence-workbench/agents')
    expect(agentCacheDir({ env: { XDG_CACHE_HOME: '/x' }, home: '/h', platform: 'linux' })).toBe('/x/emergence-workbench/agents')
    expect(agentCacheDir({ env: { RW_AGENT_CACHE_DIR: '/c' }, home: '/h', platform: 'darwin' })).toBe('/c')
  })
  it('환경 변수: 도구 캐시를 모두 그 폴더로, Julia 는 캐시 먼저 · 홈은 읽기만, 시작 스크립트 끔', () => {
    const e = agentCacheEnv('/c', '/h')
    for (const k of ['UV_CACHE_DIR', 'PIP_CACHE_DIR', 'MPLCONFIGDIR', 'XDG_CACHE_HOME', 'ELAN_HOME', 'HF_HOME', 'TORCH_HOME']) expect(e[k]!.startsWith('/c/'), k).toBe(true)
    expect(e.JULIA_DEPOT_PATH).toBe(['/c/julia', '/h/.julia'].join(path.delimiter))
    expect(e.JULIA_STARTUP_FILE).toBe('no')
  })
  it('폴더를 만들고, 앱 설정 폴더 안이면 쓰지 않는다', () => {
    const r = agentCacheFor(path.join(tmp, 'cfg'), { env: { RW_AGENT_CACHE_DIR: path.join(tmp, 'cache') } })
    expect(r?.dir).toBe(path.join(tmp, 'cache'))
    expect(fs.existsSync(path.join(tmp, 'cache'))).toBe(true)
    expect(agentCacheFor(path.join(tmp, 'cfg'), { env: { RW_AGENT_CACHE_DIR: path.join(tmp, 'cfg', 'cache') } })).toBeUndefined()
  })
  it('격리: 캐시 폴더에 쓰기를 열고 홈은 열지 않는다. 중앙 대화는 열지 않는다', () => {
    const cwd = path.join(tmp, 'repo'), cache = path.join(tmp, 'cache2')
    fs.mkdirSync(cwd, { recursive: true }); fs.mkdirSync(cache, { recursive: true })
    const base = { cwd, readable: [], app: false, central: false, readOnly: false, configDir: path.join(tmp, 'cfg'), home: tmp, env: {}, appHosts: [], addresses: [], ready: true }
    const s = sandboxFor({ ...base, cacheDir: cache })!
    expect(s.filesystem.allowWrite).toContain(cache)
    expect(s.filesystem.allowWrite).not.toContain(tmp)
    expect(sandboxFor({ ...base, readOnly: true, cacheDir: cache })!.filesystem.allowWrite).toContain(cache)
    expect(sandboxFor({ ...base, central: true, cacheDir: cache })!.filesystem.allowWrite).not.toContain(cache)
    expect(sandboxFor({ ...base, cacheDir: path.join(tmp, 'cfg', 'c') })!.filesystem.allowWrite).toEqual([])
  })
})
