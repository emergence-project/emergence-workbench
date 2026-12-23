import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { boxedServerEnv, chromiumLaunch, headlessShell, isBoxed } from './boxed.mjs'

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
