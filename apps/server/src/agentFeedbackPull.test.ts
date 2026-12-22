import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

// pnpm agent:feedback의 받기 (scripts/agent-feedback.mjs pull, 12/1): 전에는 늘 git pull --rebase라서, 올리지 않은 합치기 커밋이 있는 이력에서
// rebase가 이미 풀린 충돌을 다시 만나 「받기에 실패」로 끝나고 저장소를 rebase 도중인 채로 남겼다
const root = path.resolve(import.meta.dirname, '../../..')
const FIX = path.join(root, 'fixtures/sandbox-feedback')
const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: '1', TZ: 'Asia/Seoul' }
const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'pipe', env }).toString().trim()
const tries = (cwd: string, ...a: string[]) => { try { g(cwd, ...a); return true } catch { return false } }
const write = (dir: string, name: string, text: string) => fs.writeFileSync(path.join(dir, name), text)
const commit = (dir: string, name: string, text: string) => { write(dir, name, text); g(dir, 'add', '-A'); g(dir, 'commit', '-q', '-m', `${name} ${text}`) }
const claim = (dir: string) => execFileSync('node', ['scripts/agent-feedback.mjs', dir, '--me', 'tester'], { cwd: root, encoding: 'utf8', env })
const inProgress = (dir: string) => ['rebase-merge', 'rebase-apply', 'MERGE_HEAD'].filter((f) => fs.existsSync(path.join(dir, '.git', f)))

let tmp = ''
afterEach(() => { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); tmp = '' })

/** 올릴 곳(bare) · 이 컴퓨터(mine) · 다른 컴퓨터(other). 예제 피드백(에이전트 차례 2개)이 feedback/에 있다 */
function repos() {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-pull-'))
  const [bare, mine, other] = ['origin.git', 'mine', 'other'].map((n) => path.join(tmp, n)) as [string, string, string]
  g(tmp, 'init', '-q', '--bare', '-b', 'main', bare)
  g(tmp, 'clone', '-q', bare, mine)
  fs.cpSync(FIX, path.join(mine, 'feedback'), { recursive: true })
  write(mine, 'notes.txt', '1\n')
  g(mine, 'add', '-A'); g(mine, 'commit', '-q', '-m', '처음'); g(mine, 'push', '-q', '-u', 'origin', 'HEAD:main')
  g(tmp, 'clone', '-q', bare, other)
  return { bare, mine, other }
}
/** 이 컴퓨터가 부딪힌 것을 합치기로 풀어 둔(아직 올리지 않은) 이력: 펴면(rebase) 같은 충돌을 다시 만난다 */
function mergedLocally(r: { mine: string; other: string }) {
  commit(r.other, 'notes.txt', '2\n'); g(r.other, 'push', '-q')
  commit(r.mine, 'notes.txt', '3\n')
  g(r.mine, 'fetch', '-q')
  expect(tries(r.mine, 'merge', '--no-edit', '-q', 'origin/main')).toBe(false)
  write(r.mine, 'notes.txt', '4\n'); g(r.mine, 'add', '-A'); g(r.mine, 'commit', '-q', '--no-edit')
}

describe('pnpm agent:feedback 받기', () => {
  it('올리지 않은 합치기 커밋이 있고 뒤처졌어도 받아서 맡고 올린다 (전에는 rebase가 부딪혀 저장소가 rebase 도중으로 남았다)', () => {
    const r = repos()
    mergedLocally(r)
    commit(r.other, 'more.txt', 'x\n'); g(r.other, 'push', '-q')
    const out = claim(r.mine)
    expect(out).toContain('tester 이름으로 3개를 맡고 올렸습니다')
    expect(inProgress(r.mine)).toEqual([])
    expect(g(r.mine, 'status', '--porcelain')).toBe('')
    expect(fs.readFileSync(path.join(r.mine, 'notes.txt'), 'utf8')).toBe('4\n')
    expect(fs.existsSync(path.join(r.mine, 'more.txt'))).toBe(true)
    expect(g(r.bare, 'show', 'main:feedback/handoff.yaml')).toContain('machine: tester')
  }, 60_000)

  it('뒤처진 것이 없으면 받지 않고 맡음만 올린다 (합치기 커밋이 있는 이력 그대로)', () => {
    const r = repos()
    mergedLocally(r)
    const before = g(r.mine, 'rev-parse', 'HEAD')
    expect(claim(r.mine)).toContain('tester 이름으로 3개를 맡고 올렸습니다')
    expect(g(r.mine, 'rev-parse', 'HEAD~1')).toBe(before)
    expect(g(r.bare, 'rev-parse', 'main')).toBe(g(r.mine, 'rev-parse', 'HEAD'))
  }, 60_000)

  it('받기가 부딪히면 그만두고 저장소를 받기 전 그대로 돌려놓는다 (고치던 파일도)', () => {
    const r = repos()
    commit(r.other, 'notes.txt', '2\n'); g(r.other, 'push', '-q')
    commit(r.mine, 'notes.txt', '3\n')
    write(r.mine, 'draft.txt', '쓰던 글\n'); g(r.mine, 'add', 'draft.txt')
    const before = g(r.mine, 'rev-parse', 'HEAD')
    const out = claim(r.mine)
    expect(out).toContain('⚠ 맡지 못했습니다: 받기(rebase)가 부딪히거나 받을 파일을 고치는 중이라 그만두었습니다. 저장소는 받기 전 그대로입니다')
    expect(inProgress(r.mine)).toEqual([])
    expect(g(r.mine, 'rev-parse', 'HEAD')).toBe(before)
    expect(g(r.mine, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('main')
    expect(fs.readFileSync(path.join(r.mine, 'draft.txt'), 'utf8')).toBe('쓰던 글\n')
    expect(fs.existsSync(path.join(r.mine, 'feedback', 'handoff.yaml'))).toBe(false)
    expect(tries(r.bare, 'show', 'main:feedback/handoff.yaml')).toBe(false)
  }, 60_000)

  it('받을 것과 상관없는 고치던 글은 치우지 않고 그 자리에 둔 채 받는다 (12/22)', () => {
    const r = repos()
    commit(r.other, 'more.txt', 'x\n'); g(r.other, 'push', '-q')
    commit(r.mine, 'mine.txt', '올리지 않은 커밋\n')
    write(r.mine, 'notes.txt', '쓰던 글\n')
    expect(claim(r.mine)).toContain('tester 이름으로 3개를 맡고 올렸습니다')
    expect(fs.readFileSync(path.join(r.mine, 'notes.txt'), 'utf8')).toBe('쓰던 글\n')
    expect(fs.existsSync(path.join(r.mine, 'more.txt'))).toBe(true)
    expect(g(r.mine, 'status', '--porcelain')).toBe('M notes.txt')
  }, 60_000)

  it('받을 파일을 고치는 중이면 받지 않고, 고치던 글을 그대로 둔다 (전에는 --autostash가 치웠다가 충돌 표시를 남겼다)', () => {
    const r = repos()
    commit(r.other, 'notes.txt', '2\n'); g(r.other, 'push', '-q')
    write(r.mine, 'notes.txt', '쓰던 글\n')
    const before = g(r.mine, 'rev-parse', 'HEAD')
    expect(claim(r.mine)).toContain('⚠ 맡지 못했습니다')
    expect(fs.readFileSync(path.join(r.mine, 'notes.txt'), 'utf8')).toBe('쓰던 글\n')
    expect(g(r.mine, 'rev-parse', 'HEAD')).toBe(before)
    expect(g(r.mine, 'stash', 'list')).toBe('')
    expect(inProgress(r.mine)).toEqual([])
  }, 60_000)

  it('이미 진행 중인 합치기에는 손대지 않고 알린다', () => {
    const r = repos()
    commit(r.other, 'notes.txt', '2\n'); g(r.other, 'push', '-q')
    commit(r.mine, 'notes.txt', '3\n')
    g(r.mine, 'fetch', '-q')
    expect(tries(r.mine, 'merge', '--no-edit', '-q', 'origin/main')).toBe(false)
    expect(claim(r.mine)).toContain('끝나지 않은 합치기 · rebase가 있습니다')
    expect(inProgress(r.mine)).toEqual(['MERGE_HEAD'])
  }, 60_000)
})
