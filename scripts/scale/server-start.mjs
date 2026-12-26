// How long the server takes from its start to its first answer, with a network that answers and one that does not.
// It starts the real server.ts with an empty home and settings folder, a made-up personal repository, and stand-ins for ssh and gh: it never reaches GitHub.
// Run: node scripts/scale/server-start.mjs
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { root, sandboxPath } from './fake-concepts.mjs'
import { midMax, RUNS } from './stats.mjs'

const port = Number(process.env.SCALE_PORT ?? 8151)
const url = `http://127.0.0.1:${port}/api/researches`
/** Seconds the silent network waits before it gives up. The app itself waits up to 60 seconds for git */
const SILENT_S = 1
const base = sandboxPath(path.join(root, '.sandbox', `scale-start-${process.pid}`))
const git = (/** @type {string[]} */ ...args) => execFileSync('git', ['-c', 'user.name=example', '-c', 'user.email=example@localhost', ...args], { stdio: 'pipe' })
const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms))

const stand = (/** @type {string} */ name, /** @type {string} */ body) => {
  const file = path.join(base, 'bin', name)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 })
  return file
}

/** One start: ms to the first answer, and the server's own line about its steps */
async function start(/** @type {boolean} */ silent) {
  const config = path.join(base, 'config')
  const server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: path.join(root, 'apps/server'), stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      PATH: `${path.join(base, 'bin')}:${process.env.PATH}`, HOME: path.join(base, 'home'), TMPDIR: process.env.TMPDIR, LANG: process.env.LANG,
      RW_CONFIG_DIR: config, RW_PORT: String(port), RW_PERSONAL_REMOTE: silent ? 'ssh://git@example.invalid/personal.git' : path.join(base, 'personal.git'),
      GIT_SSH_COMMAND: path.join(base, 'bin/silent-ssh'), SCALE_SILENT: silent ? '1' : '',
      // Nothing of the made-up app may reach the real network
      HTTPS_PROXY: 'http://127.0.0.1:9', HTTP_PROXY: 'http://127.0.0.1:9', NO_PROXY: '127.0.0.1',
    },
  })
  let out = ''
  server.stdout.on('data', (d) => { out += d }); server.stderr.on('data', (d) => { out += d })
  const from = performance.now()
  try {
    for (;;) {
      if (await fetch(url).then((r) => r.ok, () => false)) break
      if (server.exitCode !== null || performance.now() - from > 30_000) throw new Error(`The server did not answer:\n${out}`)
      await wait(5)
    }
    const ms = performance.now() - from
    await wait(50)
    return { ms, line: out.split('\n').find((l) => l.startsWith('켜는 데')) ?? '' }
  } finally {
    await new Promise((r) => { server.once('exit', r); server.kill('SIGKILL') })
  }
}

if (await fetch(url).then(() => true, () => false)) throw new Error(`A server is already running on port ${port}. Set SCALE_PORT to another port`)
try {
  stand('gh', `[ -n "$SCALE_SILENT" ] && { sleep ${SILENT_S}; exit 1; }\necho true`)
  stand('silent-ssh', `sleep ${SILENT_S}; exit 1`)
  fs.mkdirSync(path.join(base, 'home'))
  const seed = path.join(base, 'seed')
  git('init', '-q', '-b', 'main', seed)
  fs.mkdirSync(path.join(seed, 'feedback'))
  fs.writeFileSync(path.join(seed, 'feedback/status.yaml'), '{}\n')
  git('-C', seed, 'add', '.'); git('-C', seed, 'commit', '-qm', 'example')
  git('clone', '-q', '--bare', seed, path.join(base, 'personal.git'))
  // The first start makes the settings folder and the copy of the personal repository: not counted
  await start(false)
  for (const silent of [false, true]) {
    if (silent) git('-C', path.join(base, 'config/personal'), 'remote', 'set-url', 'origin', 'ssh://git@example.invalid/personal.git')
    const runs = []
    for (let i = 0; i < RUNS; i++) runs.push(await start(silent))
    const sorted = [...runs].sort((a, b) => a.ms - b.ms)
    console.log(JSON.stringify({ network: silent ? `silent (gives up after ${SILENT_S} s)` : 'answers at once', first_answer_ms: midMax(runs.map((r) => r.ms)), steps: sorted[Math.floor(RUNS / 2)]?.line }, null, 2))
  }
} finally {
  fs.rmSync(base, { recursive: true, force: true })
}
