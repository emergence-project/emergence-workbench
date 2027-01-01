// 막힘 알림 (12/1, 공개 이슈 #880): 자동 업데이트가 받을 것이 있는데 막힌 채로 3시간이 지나면 알릴 것이 된다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'
import { STUCK_NOTIFY_MS, trackStuck } from './appUpdateStuck.js'

const HOUR = 3600_000
const T0 = Date.parse('2026-12-01T00:00:00Z')
const FILE = 'app-update-blocked.json'
const dir = () => fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-update-stuck-'))
afterEach(() => { vi.useRealTimers() })

describe('막힌 때 세기 (trackStuck)', () => {
  const blocked = { behind: 2, blocked: '고친 파일이 있어 자동으로 받지 않습니다: docs/a.md' }
  it('받을 것이 있는데 막힌 것을 처음 본 때를 적고, 3시간이 지나면 알릴 것이 된다', () => {
    const config = dir()
    expect(STUCK_NOTIFY_MS).toBe(3 * HOUR)
    expect(trackStuck(config, '/app', blocked, T0)).toEqual({ since: '2026-12-01T00:00:00.000Z', long: false })
    expect(trackStuck(config, '/app', blocked, T0 + STUCK_NOTIFY_MS - 1)).toEqual({ since: '2026-12-01T00:00:00.000Z', long: false })
    expect(trackStuck(config, '/app', blocked, T0 + STUCK_NOTIFY_MS)).toEqual({ since: '2026-12-01T00:00:00.000Z', long: true })
  })
  it('앱이 다시 켜져도(메모리가 비어도) 처음 막힌 때부터 센다: 때는 설정 폴더의 파일에 있다', () => {
    const config = dir()
    trackStuck(config, '/app', blocked, T0)
    expect(JSON.parse(fs.readFileSync(path.join(config, FILE), 'utf8'))).toEqual({ root: '/app', since: '2026-12-01T00:00:00.000Z' })
    // 다시 켜진 프로세스는 같은 파일을 읽을 뿐이다
    expect(trackStuck(config, '/app', blocked, T0 + 50 * HOUR)).toEqual({ since: '2026-12-01T00:00:00.000Z', long: true })
  })
  it('막힘이 풀리면 적어 둔 때를 지우고, 다시 막히면 그때부터 새로 센다', () => {
    const config = dir()
    trackStuck(config, '/app', blocked, T0)
    expect(trackStuck(config, '/app', { behind: 2, blocked: null }, T0 + 5 * HOUR)).toBeUndefined()
    expect(fs.existsSync(path.join(config, FILE))).toBe(false)
    expect(trackStuck(config, '/app', blocked, T0 + 6 * HOUR)).toEqual({ since: new Date(T0 + 6 * HOUR).toISOString(), long: false })
  })
  it('받을 것이 없으면 고친 파일이 있어도 세지 않는다', () => {
    const config = dir()
    expect(trackStuck(config, '/app', { behind: 0, blocked: blocked.blocked }, T0)).toBeUndefined()
    expect(fs.existsSync(path.join(config, FILE))).toBe(false)
    // 막힌 채로 세다가 받을 것이 없어져도 지운다
    trackStuck(config, '/app', blocked, T0)
    expect(trackStuck(config, '/app', { behind: 0, blocked: blocked.blocked }, T0 + 9 * HOUR)).toBeUndefined()
    expect(trackStuck(config, '/app', blocked, T0 + 10 * HOUR)?.long).toBe(false)
  })
  it('다른 앱 폴더의 때 · 깨진 파일 · 앞날의 때는 버리고 지금부터 센다', () => {
    const config = dir()
    trackStuck(config, '/other', blocked, T0)
    expect(trackStuck(config, '/app', blocked, T0 + 9 * HOUR)).toEqual({ since: new Date(T0 + 9 * HOUR).toISOString(), long: false })
    fs.writeFileSync(path.join(config, FILE), '{ 깨짐')
    expect(trackStuck(config, '/app', blocked, T0 + 10 * HOUR)?.since).toBe(new Date(T0 + 10 * HOUR).toISOString())
    fs.writeFileSync(path.join(config, FILE), JSON.stringify({ root: '/app', since: new Date(T0 + 99 * HOUR).toISOString() }))
    expect(trackStuck(config, '/app', blocked, T0 + 11 * HOUR)).toEqual({ since: new Date(T0 + 11 * HOUR).toISOString(), long: false })
  })
})

/** GitHub에 새 커밋이 하나 있는 앱 저장소 (받기 전) */
function behindRepo(tmp: string): { root: string; running: string } {
  const origin = path.join(tmp, 'origin.git'), root = path.join(tmp, 'app'), other = path.join(tmp, 'other')
  const g = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8' }).trim()
  execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', origin])
  execFileSync('git', ['clone', '--quiet', origin, root], { stdio: 'ignore' })
  g(root, 'checkout', '--quiet', '-b', 'main')
  fs.mkdirSync(path.join(root, 'src')); fs.mkdirSync(path.join(root, 'feedback'))
  for (const f of ['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts', 'feedback/2026-12-01.md']) fs.writeFileSync(path.join(root, f), 'v1\n')
  g(root, 'add', '-A'); g(root, 'commit', '--quiet', '-m', '첫 업데이트 (#1)'); g(root, 'push', '--quiet', '-u', 'origin', 'main')
  const running = g(root, 'rev-parse', 'HEAD')
  execFileSync('git', ['clone', '--quiet', origin, other], { stdio: 'ignore' })
  g(other, 'commit', '--quiet', '--allow-empty', '-m', '둘째 (#2)'); g(other, 'push', '--quiet', 'origin', 'main')
  g(root, 'fetch', '--quiet', 'origin')
  return { root, running }
}
const steps = (canRestart: boolean) => ({ install: async () => {}, build: async () => {}, restart: () => false, canRestart: () => canRestart })
const auto = { everyMs: 600_000, idleMs: 300_000 }

describe('GET /api/app/status의 막힘', () => {
  it('자동 업데이트가 도는 앱: 고친 파일이 막으면 그 파일과 처음 막힌 때를 돌려주고, 3시간 뒤 알릴 것이 되며, 되돌리면 사라진다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(T0)
    const tmp = dir()
    const repo = behindRepo(tmp)
    const configDir = path.join(tmp, 'config')
    const open = () => buildApp({ configDir, appRepo: { ...repo, steps: steps(true) }, appAutoUpdate: auto })
    let app = open()
    const status = async () => (await app.inject({ method: 'GET', url: '/api/app/status' })).json().status
    // 받을 것은 있지만 막는 것이 없다
    expect(await status()).toMatchObject({ behind: 1, blocked: null })
    expect(await status()).not.toHaveProperty('blockedSince')

    // feedback/ 안의 고침은 막지 않는다
    fs.appendFileSync(path.join(repo.root, 'feedback/2026-12-01.md'), '새 피드백\n')
    expect(await status()).not.toHaveProperty('blockedBy')
    for (const f of ['a', 'b', 'c', 'd']) fs.appendFileSync(path.join(repo.root, `src/${f}.ts`), '고침\n')
    const first = await status()
    expect(first).toMatchObject({ behind: 1, blockedBy: { kind: 'edited', files: ['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts'], total: 4 }, blockedSince: '2026-12-01T00:00:00.000Z', blockedLong: false })
    expect(first.blocked).toMatch(/src\/a\.ts, src\/b\.ts, src\/c\.ts 외 1개/)

    // 앱이 다시 켜져도 처음 막힌 때부터 센다
    await app.close()
    vi.setSystemTime(T0 + STUCK_NOTIFY_MS + 60_000)
    app = open()
    expect(await status()).toMatchObject({ blockedSince: '2026-12-01T00:00:00.000Z', blockedLong: true })
    // 때는 설정 폴더에만 두고 앱 폴더에는 아무것도 만들지 않는다 (만들면 그 파일이 또 막는다)
    expect(fs.existsSync(path.join(configDir, FILE))).toBe(true)
    expect(execFileSync('git', ['-C', repo.root, 'status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' }).split('\n').filter(Boolean).map((l) => l.slice(3)).sort())
      .toEqual(['feedback/2026-12-01.md', 'src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts'])

    // 고친 것을 되돌리면(사용자가 한다) 사라진다
    execFileSync('git', ['-C', repo.root, 'checkout', '--quiet', '--', 'src'])
    const after = await status()
    expect(after).toMatchObject({ behind: 1, blocked: null })
    expect(after).not.toHaveProperty('blockedSince')
    expect(after).not.toHaveProperty('blockedLong')
    expect(fs.existsSync(path.join(configDir, FILE))).toBe(false)
    await app.close()
  })

  it('스스로 받지 않는 앱(서비스로 돌지 않음 · 업데이트를 수동으로 둠)은 막혀도 세지 않는다', async () => {
    const tmp = dir()
    const repo = behindRepo(tmp)
    fs.appendFileSync(path.join(repo.root, 'src/a.ts'), '고침\n')
    const dev = buildApp({ configDir: path.join(tmp, 'config-dev'), appRepo: { ...repo, steps: steps(false) }, appAutoUpdate: auto })
    const got = (await dev.inject({ method: 'GET', url: '/api/app/status' })).json().status
    expect(got).toMatchObject({ behind: 1, blockedBy: { kind: 'edited', files: ['src/a.ts'], total: 1 } })
    expect(got).not.toHaveProperty('blockedSince')
    expect(fs.existsSync(path.join(tmp, 'config-dev', FILE))).toBe(false)
    await dev.close()

    const manual = buildApp({ configDir: path.join(tmp, 'config-manual'), appRepo: { ...repo, steps: steps(true) }, appAutoUpdate: auto })
    expect((await manual.inject({ method: 'PUT', url: '/api/settings/sync', headers: { 'x-rw-screen': '1' }, payload: { update: { mode: 'manual' } } })).statusCode).toBe(200)
    expect((await manual.inject({ method: 'GET', url: '/api/app/status' })).json().status).not.toHaveProperty('blockedSince')
    expect(fs.existsSync(path.join(tmp, 'config-manual', FILE))).toBe(false)
    await manual.close()
  })

  it('앱 저장소가 없는 앱(예제 · 설치 파일로 깐 앱)은 상태도 때도 없다', async () => {
    const tmp = dir()
    const app = buildApp({ configDir: path.join(tmp, 'config') })
    expect((await app.inject({ method: 'GET', url: '/api/app/status' })).json()).toEqual({ enabled: false })
    expect(fs.existsSync(path.join(tmp, 'config', FILE))).toBe(false)
    await app.close()
  })
})
