// How long the feedback list takes: finding the commits of the handled entries, and the whole /api/feedback/all.
// Run:  pnpm --filter @rw/server exec node --import tsx ../../scripts/scale/feedback.ts [entries]
// Real data (only reads, prints only counts, sizes and times): … feedback.ts --dir <feedback folder> --repo <app repository>
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { buildApp } from '../../apps/server/src/app.js'
import { commitChecker, prChecker } from '../../apps/server/src/commitsInApp.js'
// @ts-ignore standalone mjs helpers
import { root, sandboxPath } from './fake-concepts.mjs'
import { loopLag, midMax, RUNS, timed } from './stats.mjs'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { dir: { type: 'string' }, repo: { type: 'string' } } })
const count = Number(positionals[0] ?? 1500)
const repo = values.repo ?? root
const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 }).trim()
const base = sandboxPath(path.join(root, '.sandbox', `scale-feedback-${process.pid}`))

/** Made-up feedback: `n` entries over 60 days, four in five handled by a commit of this repository */
function fakeFeedback(dir: string, n: number): void {
  const commits = git('rev-list', 'HEAD').split('\n')
  const days = new Map<string, string[]>()
  const status: string[] = []
  fs.mkdirSync(dir, { recursive: true })
  for (let i = 0; i < n; i++) {
    const day = new Date(Date.UTC(2026, 0, 1 + (i % 60))).toISOString().slice(0, 10), list = days.get(day) ?? []
    const min = list.length, time = `${String(8 + Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
    list.push(`## ${time} · 수정 · 화면 ${i % 40} › 목록\n- 화면: #/\n- 앱 버전: 0000000\n\n예제 글 ${i}. ${'목록의 글자를 조금 더 크게 보여 줘. '.repeat(6)}\n`)
    days.set(day, list)
    if (i % 5) status.push(`${day} ${time} 화면 ${i % 40} › 목록:\n  state: 반영\n  commit: ${commits[(i * 7) % commits.length]!.slice(0, 7)}\n  note: 예제 처리 ${i}\n  handled_at: ${day}T23:00\n  by: claude\n`)
  }
  for (const [day, list] of days) fs.writeFileSync(path.join(dir, `${day}.md`), `# 피드백 ${day}\n${list.join('\n')}`)
  fs.writeFileSync(path.join(dir, 'status.yaml'), status.join(''))
}

try {
  const dir = values.dir ?? path.join(base, 'feedback')
  if (!values.dir) fakeFeedback(dir, count)
  const running = git('rev-parse', 'HEAD')
  // Read the files here and not through the feedback code: only the listed seams may call it (docs/rules/registry.json, feedback-fence)
  const files = fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))
  const entries = files.reduce((n, text) => n + (text.match(/^## \d{2}:\d{2}/gm)?.length ?? 0), 0)
  const refs = [...fs.readFileSync(path.join(dir, 'status.yaml'), 'utf8').matchAll(/^ +commit: *["']?(.+?)["']? *$/gm)].map((m) => m[1]!)
  // What /api/feedback/all does for each entry, with nothing remembered yet (the app forgets the lists after a minute): how long the server stands still
  const look = async (check: ReturnType<typeof commitChecker>, prs: ReturnType<typeof prChecker>) => {
    await Promise.all(refs.map(async (c) => (await check(c)) ?? Promise.all([...c.matchAll(/#(\d+)/g)].map((m) => prs(Number(m[1]))))))
  }
  const cold: number[] = [], stops: number[] = []
  for (let i = 0; i < (refs.length > 500 ? 1 : RUNS); i++) {
    const lag = loopLag()
    const t = performance.now()
    await look(commitChecker(repo, running), prChecker(repo, running))
    cold.push(performance.now() - t); stops.push(lag())
  }
  const check = commitChecker(repo, running)
  const load = performance.now()
  await check(running)
  const commits_load_ms = +(performance.now() - load).toFixed(1)
  const find = await timed(() => Promise.all(refs.map((c) => check(c))))
  console.log(JSON.stringify({
    data: values.dir ? 'real' : 'made up', entries, handled: refs.length, commits: Number(git('rev-list', '--count', '--all')),
    bytes: files.reduce((n, text) => n + Buffer.byteLength(text), 0), mark_in_app_cold_ms: midMax(cold), server_stop_ms: midMax(stops), commits_load_ms, find_commits_ms: find,
  }, null, 2))
  if (!values.dir) {
    // The whole answer, only with made-up data: the app writes to its settings folder
    const app = buildApp({ configDir: path.join(base, 'config'), feedbackDir: dir, sandbox: true, appRepo: { root: repo, running, steps: { install: async () => undefined, build: async () => undefined, restart: () => false, canRestart: () => false } } })
    const starting = performance.now()
    await app.ready()
    const app_ready_ms = +(performance.now() - starting).toFixed(1)
    const times: number[] = []
    let bytes = 0
    for (let i = 0; i <= RUNS; i++) {
      const t = performance.now()
      const res = await app.inject('/api/feedback/all')
      if (res.statusCode !== 200) throw new Error(`${res.statusCode} ${res.body.slice(0, 200)}`)
      times.push(performance.now() - t); bytes = Buffer.byteLength(res.body)
    }
    console.log(JSON.stringify({ endpoint: '/api/feedback/all', app_ready_ms, bytes, first_ms: +times[0]!.toFixed(1), warm_ms: midMax(times.slice(1)) }, null, 2))
    await app.close()
  }
} finally {
  fs.rmSync(base, { recursive: true, force: true })
}
process.exit(0)
