import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { commitChecker, prChecker } from './commitsInApp.js'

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
})
