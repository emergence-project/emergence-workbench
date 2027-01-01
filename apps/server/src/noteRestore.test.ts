// 버전 기록의 되돌리기 (routes/noteRestore.ts): 되돌릴 글을 git에서 읽는 사이에 저장된 글을 덮지 않는다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { buildApp } from './app.js'

/** 되돌리기가 앞의 글을 읽는 때(커밋하지 않은 고침을 본 뒤)에 할 일 */
let meanwhile: (() => void) | undefined
vi.mock('./fileHistory.js', async (load) => {
  const real = await load<typeof import('./fileHistory.js')>()
  return { ...real, textAt: async (...a: Parameters<typeof real.textAt>) => { const text = await real.textAt(...a); meanwhile?.(); return text } }
})

const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
const FILE = 'workbench/operations/symbols.md', FIRST = '# Symbols\n\nFirst.\n', SECOND = '# Symbols\n\nSecond.\n', SAVED = '# Symbols\n\nSecond.\n\nSaved meanwhile.\n'
let tmp: string, repo: string, app: ReturnType<typeof buildApp>, first: string
const text = () => fs.readFileSync(path.join(repo, FILE), 'utf8')
const put = (body: string) => fs.writeFileSync(path.join(repo, FILE), body)
const commit = () => { g(repo, 'add', '.'); g(repo, 'commit', '-qm', 'mine'); return g(repo, 'rev-parse', 'HEAD') }
const restore = () => app.inject({ method: 'POST', url: '/api/researches/p/history/restore', payload: { path: FILE, commit: first } })

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-restore-')); repo = path.join(tmp, 'mac')
  fs.mkdirSync(path.join(repo, path.dirname(FILE)), { recursive: true }); fs.mkdirSync(path.join(tmp, 'config'))
  g(repo, 'init', '-q', '-b', 'main'); g(repo, 'config', 'user.name', 'Researcher'); g(repo, 'config', 'user.email', 'me@example.com')
  fs.writeFileSync(path.join(repo, 'workbench/research.yaml'), 'title: P\n')
  put(FIRST); first = commit(); put(SECOND); commit()
  fs.writeFileSync(path.join(tmp, 'config/config.yaml'), `researches:\n  - id: p\n    path: ${repo}\n`)
  app = buildApp({ configDir: path.join(tmp, 'config') }); await app.ready()
})
afterEach(async () => { meanwhile = undefined; await app.close(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) })

it('그사이 바뀐 것이 없으면 앞의 글로 되돌린다', async () => {
  const r = await restore()
  expect(r.statusCode, r.body).toBe(200); expect(text()).toBe(FIRST)
})
it('되돌리는 사이에 저장된 글이 있으면 409로 멈추고 그 글을 그대로 둔다', async () => {
  meanwhile = () => put(SAVED)
  expect((await restore()).statusCode).toBe(409); expect(text()).toBe(SAVED)
})
it('되돌리는 사이에 저장하고 커밋까지 한 글도 덮지 않는다', async () => {
  meanwhile = () => { put(SAVED); commit() }
  expect((await restore()).statusCode).toBe(409); expect(text()).toBe(SAVED)
})
it('저장본 정보: 커밋하지 않은 고침과 브랜치를 알리고, 저장소 밖의 경로는 읽지 않는다', async () => {
  put(SAVED)
  const saved = (file: string) => app.inject({ url: `/api/researches/p/history/saved?path=${encodeURIComponent(file)}` })
  const r = await saved(FILE)
  expect(r.statusCode, r.body).toBe(200)
  expect(r.json()).toMatchObject({ git: { branch: 'main', last: { uncommitted: true } } })
  expect((await saved('../config/config.yaml')).statusCode).toBe(400)
})
