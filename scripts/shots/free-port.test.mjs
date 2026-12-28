import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import net from 'node:net'
import path from 'node:path'
import test from 'node:test'
import { freePort } from './free-port.mjs'

test('a free port is kept, and a taken one is replaced by another free port', async () => {
  const taken = net.createServer()
  await new Promise((ok) => { taken.listen(0, '127.0.0.1', () => ok(undefined)) })
  const at = taken.address()
  const wanted = at && typeof at === 'object' ? at.port : 0
  const other = await freePort(wanted)
  assert.ok(other > 0)
  assert.notEqual(other, wanted)
  await new Promise((ok) => { taken.close(() => ok(undefined)) })
  assert.equal(await freePort(wanted), wanted)
})

test('run by hand it prints only the port', () => {
  const out = execFileSync(process.execPath, [path.join(import.meta.dirname, 'free-port.mjs')], { encoding: 'utf8' })
  assert.match(out, /^\d+\n$/)
})
