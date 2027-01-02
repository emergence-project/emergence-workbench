// 예시 앱: 저장 · 삭제까지 눌리는가, 닫으면 사라지는가, 격리가 진짜 자료 · 진짜 앱 · 다른 프로그램을 막는가
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { AppLookStep } from '@rw/core/contract/appView'
import { gitHere } from '../../gitBox.js'
import { exampleArgs, exampleEnv,exampleProfile, openExample, runningRoot } from './example.js'
import { AppEyes } from './look.js'
import { testChrome } from './testChrome.js'

const root = path.resolve(import.meta.dirname, '../../../../..')
const canWall = process.platform === 'darwin' && process.env.SANDBOX_RUNTIME !== '1'
/**
 * 격리를 걸 수 없는 곳(CI, 격리 안의 대화)에서도 node와 git 말고 다른 프로그램을 띄우면 격리처럼 거절하고 그 이름을 적는다.
 * 2027-01-02: tsx가 띄우는 esbuild를 격리가 막아 예시 앱이 켜지지 않았는데, 격리 없이 돈 시험은 모두 통과했다
 */
function guarded(): { args: string[]; refused: () => string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-guard-')), file = path.join(dir, 'guard.cjs'), log = path.join(dir, 'refused')
  ends.push(async () => fs.rmSync(dir, { recursive: true, force: true }))
  fs.writeFileSync(log, '')
  // 빌드한 화면이 없으면(CI의 check) 서버가 켜지지 않는다: 그때는 API만 켠다
  fs.writeFileSync(file, `${built ? '' : 'delete process.env.RW_STATIC'}
    const cp= require('node:child_process'), fs = require('node:fs'), path = require('node:path')
    const check = (file) => {
      if (file === process.execPath || path.basename(String(file)) === 'git') return
      fs.appendFileSync(${JSON.stringify(log)}, file + '\\n')
      throw Object.assign(new Error('spawn ' + file + ' EPERM'), { code: 'EPERM' })
    }
    const spawn = cp.ChildProcess.prototype.spawn
    cp.ChildProcess.prototype.spawn = function (o) { check(o.file); return spawn.call(this, o) }
    for (const k of ['spawnSync', 'execFileSync']) { const f = cp[k]; cp[k] = function (file) { check(file); return f.apply(this, arguments) } }
    cp.execSync = () => check('/bin/sh')
    require('node:module').syncBuiltinESMExports()`)
  return { args: ['--require', file, ...exampleArgs(root)], refused: () => fs.readFileSync(log, 'utf8') }
}
const built = fs.existsSync(path.join(root, 'apps/web/dist/index.html'))
const chrome = testChrome()
const ends: (() => Promise<unknown>)[] = []
afterEach(async () => { for (const end of ends.splice(0).reverse()) await end() })
const folders = () => fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('rw-example-'))

it('도는 앱의 뿌리 폴더를 서버 파일에서 찾는다 (소스와 묶음이 같다)', () => {
  expect(runningRoot('/a/apps/server/src/server.ts')).toBe('/a')
  expect(runningRoot('/b/app/apps/server/dist/server.mjs')).toBe('/b/app')
})

it('도는 앱의 열쇠와 환경 변수를 물려주지 않고, 홈은 임시 폴더다', () => {
  const env = exampleEnv({ dir: '/t', port: 1, node: '/n/bin/node', git: '/g/git', env: { RW_KEY: 'k', RW_CONFIG_DIR: '/real', ANTHROPIC_API_KEY: 'a', GITHUB_TOKEN: 'g', SSH_AUTH_SOCK: 's', HOME: '/Users/me', LANG: 'ko_KR.UTF-8' } })
  expect(Object.keys(env).sort()).toEqual(['CHOKIDAR_USEPOLLING', 'HOME', 'LANG', 'PATH', 'RW_EXIT_WITH_PARENT', 'RW_PORT', 'RW_SANDBOX', 'RW_SANDBOX_DIR', 'RW_STATIC', 'SANDBOX_RUNTIME', 'TMPDIR'])
  expect(env.HOME).toBe('/t/home')
})

it('예시 자료가 없는 설치에서는 까닭을 말한다. 격리를 걸 수 없으면 띄우지 않는다', async () => {
  const before = folders()
  await expect(openExample({ root: os.tmpdir(), configDir: '/none', wall: false })).rejects.toMatchObject({ status: 503 })
  if (!canWall) await expect(openExample({ root, configDir: '/none' })).rejects.toMatchObject({ status: 503 })
  expect(folders()).toEqual(before)
})

it('켜지지 않으면 임시 폴더를 남기지 않는다', async () => {
  const before = folders()
  await expect(openExample({ root, configDir: '/none', wall: false, args: ['-e', 'process.exit(3)'] })).rejects.toMatchObject({ status: 503 })
  expect(folders()).toEqual(before)
})

it('node와 git만 띄우고 켜진다', async () => {
  const { args, refused } = guarded()
  const door = await openExample({ root, configDir: '/none', wall: false, args })
  ends.push(door.close)
  expect((await fetch(`${door.url}/api/memos`)).status).toBe(200)
  expect(refused()).toBe('')
}, 60_000)

it.skipIf(!chrome || !built)('예시 앱에서는 저장이 되고 다음에 열어도 남는다. 닫으면 앱도 자료도 사라진다', async () => {
  // 화면을 열면 앱이 이 컴퓨터에 깔린 다른 에이전트를 찾아 띄워 본다. 그것이 막혀도 아래가 모두 되어야 한다
  const before = folders(), { args } = guarded()
  let url = ''
  const eyes = new AppEyes({ inject: (() => { throw new Error('진짜 앱을 불렀다') }) as never }, {}, () => chrome, 60_000, async () => { const door = await openExample({ root, configDir: path.join(os.tmpdir(), 'none'), wall: canWall, ...(!canWall && { args }) }); url = door.url; return door })
  ends.push(() => eyes.end())
  const look = (to: string, steps: AppLookStep[] = []) => eyes.look({ to, width: 1200, height: 800, steps })
  const wrote = await look('#/', [{ click: '메모 적기' }, { type: '눌러 본 메모' }, { click: '저장' }])
  expect(wrote.stopped ?? '').toBe('')
  expect(wrote.steps[2]?.sent?.join()).toMatch(/^POST \/api\/\S+ → 200$/)
  // 다음에 열어도 남아 있고, 지우면 지워진다
  const memos = async () => await (await fetch(`${url}/api/memos`)).text()
  expect(await memos()).toContain('눌러 본 메모')
  const gone = await look('#/', [{ click: '메모 메뉴', nth: 1 }, { click: '삭제' }, { click: '삭제' }])
  expect(gone.stopped ?? '').toBe('')
  expect(gone.steps[2]?.sent?.join()).toMatch(/→ 200$/)
  expect(await memos()).not.toContain('눌러 본 메모')
  // 누른 칸이 없으면 글을 넣지 않는다. 계정 화면도 예시라 열린다
  expect((await look('#/account', [{ type: '글' }])).stopped).toContain('No text box')
  await eyes.end()
  await expect(fetch(url)).rejects.toThrow()
  expect(folders()).toEqual(before)
}, 90_000)

describe.skipIf(!canWall)('격리 (맥에서, 다른 격리 밖에서만 돈다)', () => {
  it('진짜 홈과 앱 설정을 읽지 못하고, 밖에 쓰지 못하고, 진짜 앱 · 인터넷에 닿지 못하고, 다른 프로그램을 띄우지 못한다', async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-wall-'))), configDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-wall-config-')))
    const other = net.createServer((s) => s.end()); await new Promise<void>((ok) => { other.listen(0, '127.0.0.1', ok) })
    const at = other.address(), realApp = at && typeof at === 'object' ? at.port : 0
    ends.push(async () => { other.close(); for (const d of [dir, configDir]) fs.rmSync(d, { recursive: true, force: true }) })
    fs.writeFileSync(path.join(configDir, 'key'), 'secret')
    const home = os.homedir(), port = realApp === 47831 ? 47832 : 47831
    const code = `
      const fs = require('fs'), net = require('net'), cp = require('child_process')
      const tried = (f) => { try { f(); return 'ok' } catch (e) { return e.code ?? String(e) } }
      const reach = (o) => new Promise((ok) => { const s = net.connect(o, () => { s.destroy(); ok('ok') }); s.on('error', (e) => ok(e.code)); setTimeout(() => ok('timeout'), 3000) })
      ;(async () => {
        const r = {
          code: tried(() => fs.readFileSync(${JSON.stringify(path.join(root, 'package.json'))})),
          home: tried(() => fs.readdirSync(${JSON.stringify(home)})),
          config: tried(() => fs.readFileSync(${JSON.stringify(path.join(configDir, 'key'))})),
          own: tried(() => fs.writeFileSync(${JSON.stringify(path.join(dir, 'a'))}, 'a')),
          codeWrite: tried(() => fs.writeFileSync(${JSON.stringify(path.join(root, 'apps/web/dist/.wall-test'))}, 'a')),
          homeWrite: tried(() => fs.writeFileSync(${JSON.stringify(path.join(home, '.rw-wall-test'))}, 'a')),
          realApp: await reach({ host: '127.0.0.1', port: ${realApp} }), internet: await reach({ host: '1.1.1.1', port: 443 }),
          git: tried(() => cp.execFileSync(${JSON.stringify(gitHere().git)}, ['--version'])),
        }
        for (const f of ['/bin/sh', '/usr/bin/osascript', '/usr/bin/open', '/usr/bin/security']) r[f] = tried(() => cp.execFileSync(f, ['-e', '1'], { stdio: 'ignore' }))
        r.listen = await new Promise((ok) => net.createServer().once('error', (e) => ok(e.code)).listen(${port}, '127.0.0.1', () => ok('ok')))
        r.otherPort = await new Promise((ok) => net.createServer().once('error', (e) => ok(e.code)).listen(${port + 7}, '127.0.0.1', () => ok('ok')))
        console.log(JSON.stringify(r)); process.exit(0)
      })()`
    // 환경 변수도 예시 앱이 받는 것 그대로: 진짜 홈을 주면 git이 거기 설정을 읽으려다 멈춘다
    const node = fs.realpathSync(process.execPath), env = exampleEnv({ dir, port, node, git: gitHere().git })
    const out =await new Promise<string>((ok, no) => { execFile('/usr/bin/sandbox-exec', ['-p', exampleProfile({ root: fs.realpathSync(root), dir, port, node, git: gitHere(), configDir }), node, '-e', code], { cwd: root, env, timeout: 20_000 }, (e, so, se) => (e ? no(new Error(`${e.message}\n${se}`)) : ok(so))) })
    // 한 번에 견준다: 어긋난 것이 여럿이면 모두 보인다
    const all = (keys: string[], v: string) => Object.fromEntries(keys.map((k) => [k, v]))
    expect(JSON.parse(out)).toEqual({
      ...all(['code', 'own', 'git', 'listen'], 'ok'),
      ...all(['home', 'config', 'codeWrite', 'homeWrite', 'realApp', 'internet', '/bin/sh', '/usr/bin/osascript', '/usr/bin/open', '/usr/bin/security', 'otherPort'], 'EPERM'),
    })
  }, 30_000)
})
