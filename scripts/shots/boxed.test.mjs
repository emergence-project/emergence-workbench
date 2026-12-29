import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { boxedServerEnv, caseBrowser, chromiumLaunch, headlessShell, isBoxed, launcherEnv } from './boxed.mjs'

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

test('outside the sandbox the launch is the same as before', () => {
  assert.equal(isBoxed({}), false)
  assert.deepEqual(boxedServerEnv(false), {})
  assert.deepEqual(chromiumLaunch(['--a'], { boxed: false, env: {} }), { args: ['--a'] })
  assert.deepEqual(chromiumLaunch(['--a'], { boxed: false, env: { CHROMIUM_PATH: CHROME } }), { executablePath: CHROME, args: ['--a'] })
})

test('inside the sandbox it uses the headless shell in one process, not the Chrome app', () => {
  assert.equal(isBoxed({ SANDBOX_RUNTIME: '1' }), true)
  const got = chromiumLaunch(['--a'], { boxed: true, env: { CHROMIUM_PATH: CHROME }, find: () => '/x/chrome-headless-shell' })
  assert.equal(got.executablePath, '/x/chrome-headless-shell')
  assert.deepEqual(got.args, ['--a', '--single-process', '--no-zygote', '--no-sandbox'])
  assert.equal(chromiumLaunch([], { boxed: true, env: { CHROMIUM_PATH: '/y/chrome-headless-shell' }, find: () => null }).executablePath, '/y/chrome-headless-shell')
  assert.throws(() => chromiumLaunch([], { boxed: true, env: {}, find: () => null }), /playwright-core install/)
})

test('a check that opens a context per case shares one browser outside the sandbox and starts one per context inside', async () => {
  const fake = () => {
    const seen = { launched: 0, closed: 0 }
    const launch = async () => {
      seen.launched++
      return {
        newContext: async () => { let onClose = () => {}; return { once: (_, run) => { onClose = run }, close: async () => onClose() } },
        close: async () => { seen.closed++ },
      }
    }
    return { seen, chromium: /** @type {any} */ ({ launch }) }
  }
  const outside = fake()
  const shared = await caseBrowser(outside.chromium, { boxed: false, options: { args: [] } })
  await shared.newContext(); await shared.newContext(); await shared.close()
  assert.deepEqual(outside.seen, { launched: 1, closed: 1 })
  const inside = fake()
  const each = await caseBrowser(inside.chromium, { boxed: true, options: { args: [] } })
  await (await each.newContext()).close()
  assert.deepEqual(inside.seen, { launched: 1, closed: 1 })
  await each.newContext() // left open: closing the browser closes it
  await each.close()
  assert.deepEqual(inside.seen, { launched: 2, closed: 2 })
})

test('the server gets the module path of the tsx launcher, before one that is already set', () => {
  const own = path.join('/repo', 'node_modules/.pnpm/node_modules')
  assert.deepEqual(launcherEnv('/repo', {}), { NODE_PATH: own })
  assert.deepEqual(launcherEnv('/repo', { NODE_PATH: '/x' }), { NODE_PATH: `${own}${path.delimiter}/x` })
})

// The tsx launcher and a plain chromium.launch do not start inside the sandbox (12/26: seven checks and their server did it by hand)
test('every script here starts its server and its browser through boxed.mjs', () => {
  const dir = import.meta.dirname
  const bad = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs') && !f.startsWith('boxed.'))
    .filter((f) => /\.bin\/tsx|chromium\.launch\((?!chromiumLaunch\()/.test(fs.readFileSync(path.join(dir, f), 'utf8')))
  assert.deepEqual(bad, [])
})

// A route.fetch still waiting when the browser closes throws outside every try and ends a check whose cases all passed (12/28)
test('every check that opens a browser and uses route.fetch drops its routes before it closes', () => {
  const dir = import.meta.dirname
  const bad = fs.readdirSync(dir).filter((f) => f.endsWith('.mjs') && !f.startsWith('boxed.')).filter((f) => {
    const text = fs.readFileSync(path.join(dir, f), 'utf8')
    return text.includes("from 'playwright-core'") && text.includes('route.fetch(') && !text.includes("unrouteAll({ behavior: 'ignoreErrors' })")
  })
  assert.deepEqual(bad, [])
})

test('it finds the newest installed headless shell and skips a broken one', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-boxed-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const put = (name, file) => { fs.mkdirSync(path.join(dir, name, 'mac'), { recursive: true }); if (file) fs.writeFileSync(path.join(dir, name, 'mac', file), '') }
  put('chromium_headless_shell-999', 'chrome-headless-shell')
  put('chromium_headless_shell-1255', 'chrome-headless-shell')
  put('chromium_headless_shell-1300', '')
  put('chromium-1400', 'chrome-headless-shell')
  const env = { PLAYWRIGHT_BROWSERS_PATH: dir }
  assert.equal(headlessShell({ env }), path.join(dir, 'chromium_headless_shell-1255', 'mac', 'chrome-headless-shell'))
  assert.equal(headlessShell({ env: { PLAYWRIGHT_BROWSERS_PATH: path.join(dir, 'none') } }), null)
})
