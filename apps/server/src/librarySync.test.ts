// librarySync: folder (명세 91 PR 3): 동기화 폴더가 맞추는 라이브러리는 앱이 GitHub에서 저절로 받지도, 기록을 저절로 올리지도 않는다
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { Registry } from './registry.js'

let tmp: string
beforeAll(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-libsync-')) })
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
const write = (dir: string, file: string, text: string) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text) }
async function until(check: () => boolean, ms = 10_000): Promise<boolean> {
  for (const end = Date.now() + ms; Date.now() < end;) { if (check()) return true; await new Promise((r) => setTimeout(r, 25)) }
  return false
}

/** GitHub(맨 저장소)와 이 컴퓨터의 라이브러리. 다른 컴퓨터가 개념노트 하나를 올려 둔다 */
async function run(name: string, sync: string) {
  const [remote, lib, other] = ['remote.git', 'lib', 'other'].map((d) => path.join(tmp, name, d))
  fs.mkdirSync(path.join(tmp, name))
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote!])
  for (const d of [lib!, other!]) {
    execFileSync('git', ['clone', '-q', remote!, d], { stdio: 'ignore' })
    g(d, 'config', 'user.name', 't'); g(d, 'config', 'user.email', 't@t')
  }
  write(lib!, 'README.md', 'v1\n'); g(lib!, 'add', '.'); g(lib!, 'commit', '-qm', 'init'); g(lib!, 'push', '-q', '-u', 'origin', 'main')
  g(other!, 'pull', '-q'); write(other!, 'concepts/new.md', '# New\n'); g(other!, 'add', '.'); g(other!, 'commit', '-qm', 'new'); g(other!, 'push', '-q')
  const configDir = path.join(tmp, name, 'config')
  write(configDir, 'config.yaml', `library: ${lib}\n${sync}`)
  const app = buildApp({ configDir, researchAutoPullMs: 100, recordsAutoPublishMs: 50 })
  return { app, remote: remote!, lib: lib! }
}
/** 라이브러리 기록 하나를 앱으로 더한다 */
const addRecord = (app: Awaited<ReturnType<typeof run>>['app']) =>
  app.inject({ method: 'POST', url: '/api/researches/_library/comments/concept-new', payload: { kind: '메모', title: 'New', text: '기록 하나' } })
const published = (remote: string) => g(remote, 'ls-tree', '-r', '--name-only', 'main').includes('comments/')

it('github(기본)면 지금처럼 받고 올린다', async () => {
  const { app, remote, lib } = await run('github', '')
  try {
    expect(await until(() => fs.existsSync(path.join(lib, 'concepts/new.md')))).toBe(true)
    expect((await addRecord(app)).statusCode).toBeLessThan(300)
    expect(await until(() => published(remote))).toBe(true)
  } finally { await app.close() }
}, 30_000)

it('folder면 받지도 올리지도 않는다', async () => {
  const { app, remote, lib } = await run('folder', 'librarySync: folder\n')
  try {
    write(lib, 'concepts/new.md', '# New\n') // 동기화 폴더가 가져온 파일
    expect((await addRecord(app)).statusCode).toBeLessThan(300)
    const before = g(lib, 'rev-parse', 'HEAD')
    await new Promise((r) => setTimeout(r, 2_500))
    expect(published(remote)).toBe(false)
    expect(g(lib, 'rev-parse', 'HEAD')).toBe(before)
    expect(g(lib, 'log', '-1', '--format=%s')).toBe('init')
  } finally { await app.close() }
}, 30_000)

it('모르는 값은 github로 본다', () => {
  const dir = path.join(tmp, 'odd'); write(dir, 'config.yaml', 'librarySync: dropbox\n')
  expect(new Registry(dir).librarySync).toBe('github')
})
