import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { test } from 'node:test'
import { root } from './fake-concepts.mjs'
import { ended, stop } from './server-process.mjs'

const node = (/** @type {string} */ code) => spawn(process.execPath, ['-e', code], { stdio: 'ignore' })

test('stop ends a running process and returns at once for one that is already gone', { timeout: 20_000 }, async () => {
  const running = node('setInterval(() => {}, 1000)')
  assert.equal(ended(running), false)
  await stop(running)
  assert.equal(running.signalCode, 'SIGKILL')

  const failed = node('process.exit(3)')
  await once(failed, 'exit')
  assert.equal(ended(failed), true)
  await stop(failed)

  const killed = node('setInterval(() => {}, 1000)')
  killed.kill('SIGTERM')
  await once(killed, 'exit')
  assert.equal(killed.exitCode, null)
  assert.equal(ended(killed), true)
  await stop(killed)
})

// The port is taken by something that never answers: the script goes on, and the server it starts ends before it is ready
for (const [script, said, folder] of /** @type {const} */ ([
  ['server-start.mjs', /The server did not answer:[\s\S]*EADDRINUSE/, 'scale-start'],
  ['chat-render.mjs', /The sample server did not start/, 'scale-render'],
])) {
  test(`${script}: a server that ends before it is ready gives the reason and leaves no folder`, { timeout: 60_000 }, async () => {
    const taken = net.createServer((c) => c.destroy()).listen(0, '127.0.0.1')
    await once(taken, 'listening')
    const { port } = /** @type {net.AddressInfo} */ (taken.address())
    const run = spawn(process.execPath, [path.join(root, 'scripts/scale', script)], { env: { ...process.env, SCALE_PORT: String(port), SCALE_SKIP_BUILD: '1' }, stdio: ['ignore', 'ignore', 'pipe'] })
    try {
      let err = ''
      run.stderr.on('data', (d) => { err += d })
      const [code] = await once(run, 'close')
      assert.equal(code, 1, err)
      assert.match(err, said)
      assert.doesNotMatch(err, /unsettled top-level await/)
      assert.equal(fs.existsSync(path.join(root, '.sandbox', `${folder}-${run.pid}`)), false)
    } finally {
      await stop(run)
      taken.close()
    }
  })
}
