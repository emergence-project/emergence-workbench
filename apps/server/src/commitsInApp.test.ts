import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { commitChecker, prChecker } from './commitsInApp.js'

/** 앱이 띄운 git의 인자 (진짜 git을 부르면서 적는다) */
const calls = vi.hoisted((): string[][] => [])
vi.mock('./git.js', async (load) => {
  const real = await load<typeof import('./git.js')>()
  return { ...real, git: (...a: Parameters<typeof real.git>) => { calls.push(a[1]); return real.git(...a) } }
})

describe('반영 커밋이 앱에 들어 있는가', () => {
  it('돌고 있는 커밋의 조상이면 true, 저장소에만 있으면 false, 모르는 커밋은 undefined', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-inapp-'))
    const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
    const g = (...args: string[]) => execFileSync('git', args, { cwd: dir, env }).toString().trim()
    g('init', '-q', '-b', 'main')
    g('commit', '-q', '--allow-empty', '-m', 'a'); const a = g('rev-parse', 'HEAD')
    g('commit', '-q', '--allow-empty', '-m', 'b'); const b = g('rev-parse', 'HEAD')
    g('commit', '-q', '--allow-empty', '-m', 'c'); const c = g('rev-parse', 'HEAD')
    const check = commitChecker(dir, b)
    expect(await check(a.slice(0, 7))).toBe(true)
    expect(await check(`${a.slice(0, 7)}, ${b.slice(0, 7)}`)).toBe(true)
    expect(await check(c.slice(0, 7))).toBe(false)
    expect(await check(`${a.slice(0, 7)}, ${c.slice(0, 7)}`)).toBe(false)
    expect(await check('deadbee')).toBeUndefined()
    expect(await check('#59')).toBeUndefined()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('PR 번호는 돌고 있는 커밋의 조상 제목 끝 「(#n)」으로 찾고, 되돌린 PR과 앱보다 새 커밋은 false (12/2)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-prinapp-'))
    const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
    const g = (...args: string[]) => execFileSync('git', args, { cwd: dir, env }).toString().trim()
    g('init', '-q', '-b', 'main')
    g('commit', '-q', '--allow-empty', '-m', '목차 고침 (#500)')
    g('commit', '-q', '--allow-empty', '-m', '메뉴 고침 (#501)')
    g('commit', '-q', '--allow-empty', '-m', 'Revert "메뉴 고침 (#501)" (#502)'); const head = g('rev-parse', 'HEAD')
    g('commit', '-q', '--allow-empty', '-m', '새 것 (#503)')
    const check = prChecker(dir, head)
    expect(await check(500)).toBe(true)
    expect(await check(501)).toBe(false)
    expect(await check(502)).toBe(true)
    expect(await check(503)).toBe(false)
    expect(await prChecker(path.join(dir, 'none'), head)(500)).toBeUndefined()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('GitHub의 「Merge pull request」로 합친 PR도 찾고, 그것을 되돌리면 false (12/29 피드백)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-prmerge-'))
    const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
    const g = (...args: string[]) => execFileSync('git', args, { cwd: dir, env }).toString().trim()
    const merge = (pr: number) => {
      g('checkout', '-q', '-b', `b${pr}`); g('commit', '-q', '--allow-empty', '-m', `고침 ${pr}`); g('checkout', '-q', 'main')
      g('merge', '-q', '--no-ff', '-m', `Merge pull request #${pr} from me/b${pr}`, '-m', '목차 고침', `b${pr}`)
    }
    g('init', '-q', '-b', 'main')
    g('commit', '-q', '--allow-empty', '-m', 'a')
    merge(600); merge(601)
    g('commit', '-q', '--allow-empty', '-m', 'Revert "Merge pull request #601 from me/b601" (#602)'); const head = g('rev-parse', 'HEAD')
    merge(603)
    const check = prChecker(dir, head)
    expect(await check(600)).toBe(true)
    expect(await check(60)).toBe(false)
    expect(await check(601)).toBe(false)
    expect(await check(602)).toBe(true)
    expect(await check(603)).toBe(false)
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('여러 항목을 한꺼번에 물어도 git은 목록마다 한 번만 띄우고, 식으면 · 커밋이 바뀌면 · 실패했으면 다시 읽는다 (명세 141)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-oncegit-'))
    const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
    const g = (...args: string[]) => execFileSync('git', args, { cwd: dir, env }).toString().trim()
    g('init', '-q', '-b', 'main')
    g('commit', '-q', '--allow-empty', '-m', '하나 (#1)'); const a = g('rev-parse', 'HEAD')
    g('commit', '-q', '--allow-empty', '-m', '둘 (#2)'); const b = g('rev-parse', 'HEAD')
    let head = a, clock = 1_000_000
    const time = vi.spyOn(Date, 'now').mockImplementation(() => clock)
    const spawned = async (ask: () => Promise<unknown>) => { calls.length = 0; await ask(); return calls.map((c) => c[0]) }
    const commits = commitChecker(dir, () => head), prs = prChecker(dir, () => head)
    const many = () => Promise.all(Array.from({ length: 50 }, (_, i) => Promise.all([commits(i % 2 ? a : b), prs(1 + (i % 2))])))
    let seen: Awaited<ReturnType<typeof many>> = []
    expect((await spawned(async () => { seen = await many() })).sort()).toEqual(['log', 'rev-list', 'rev-list'])
    expect(seen.slice(0, 2)).toEqual([[false, true], [true, false]])
    expect(await spawned(many)).toEqual([])
    clock += 60_000
    expect(await spawned(many)).toHaveLength(3)
    head = b
    expect(await spawned(async () => { seen = await many() })).toHaveLength(3)
    expect(seen.slice(0, 2)).toEqual([[true, true], [true, true]])
    // 기억하지 않는 것(ttl 0: main을 새로 받은 뒤 보는 길)은 물을 때마다 읽는다
    const fresh = prChecker(dir, 'main', 0)
    expect(await spawned(() => Promise.all([fresh(1), fresh(2)]))).toHaveLength(2)
    // 읽지 못한 것은 기억하지 않는다
    const moved = `${dir}-moved`
    clock += 60_000
    fs.renameSync(dir, moved)
    expect(await Promise.all([commits(a), prs(1)])).toEqual([undefined, undefined])
    fs.renameSync(moved, dir)
    expect(await Promise.all([commits(a), prs(1)])).toEqual([true, true])
    time.mockRestore()
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
