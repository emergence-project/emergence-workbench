// app_checks의 판정 (12/25 피드백): main과 부딪혀 시험 CI가 시작하지 않은 PR을 통과로 답했다 · 실패한 기록은 끝부분만 남아 실패한 시험 이름이 잘렸다
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { setCi, checksOf } from './agentCi.js'
import type { Stored } from './agentChatsStored.js'
import { appWorktrees, THIS_APP, type AppProfile } from './appWorktree.js'

/** 가짜 gh: PR #7 하나, 검사 줄과 합칠 수 있는지 */
function fakeGh(o: { rows: { name: string; state: string; link?: string }[]; mergeable?: string; log?: string; summary?: string }) {
  const calls: string[][] = []
  const gh = async (_dir: string, args: string[]): Promise<string> => {
    calls.push(args)
    if (args[0] === 'pr' && args[1] === 'list') return JSON.stringify([{ number: 7, url: 'u', isCrossRepository: false }])
    if (args[0] === 'pr' && args[1] === 'checks') return JSON.stringify(o.rows)
    if (args[0] === 'pr' && args[1] === 'view' && args.includes('mergeable')) return JSON.stringify({ mergeable: o.mergeable ?? 'MERGEABLE' })
    if (args[0] === 'run' && args[1] === 'view') return (args.includes('--log-failed') ? o.log : o.summary) ?? ''
    if (args[0] === 'run' && args[1] === 'rerun') return ''
    throw new Error(`unexpected gh ${args.join(' ')}`)
  }
  return { gh, calls }
}
// CI 경로 규칙은 작업 폴더의 git diff를 읽으므로 빼고 본다 (없는 폴더)
const PROFILE: AppProfile = { ...THIS_APP, ciPaths: undefined }
const work = (gh: ReturnType<typeof fakeGh>['gh'], profile = PROFILE) => appWorktrees(path.join(os.tmpdir(), 'rw-no-such-root'), path.join(os.tmpdir(), 'rw-no-such-base'), undefined, profile, gh)
const DIR = path.join(os.tmpdir(), 'rw-no-such-dir')
const PROTECTED = { name: 'protected', state: 'SUCCESS', link: 'https://github.com/o/r/actions/runs/1/job/1' }

describe('app_checks', () => {
  it('main과 부딪혀 시험 검사(check)가 없으면 통과가 아니고 conflict로 알린다. 대화의 CI 줄도 실패와 그 까닭', async () => {
    const r = await work(fakeGh({ rows: [PROTECTED], mergeable: 'CONFLICTING' }).gh).checks(DIR, 'claude/x')
    expect(r).toMatchObject({ pr: 7, done: true, ok: false, conflict: true, log: expect.stringContaining('Call app_sync to merge main') })
    const c = { pr: { number: 7, url: 'u' } } as Stored
    expect(setCi(c, r)).toBe(true)
    expect(checksOf(c)).toMatchObject({ state: 'failed', failed: [{ name: expect.stringMatching(/main/) }] })
  })

  it('부딪히지 않았는데 시험 검사가 아직 없으면 끝나지 않은 것으로 본다. 나오면 전처럼', async () => {
    expect(await work(fakeGh({ rows: [PROTECTED] }).gh).checks(DIR, 'claude/x')).toMatchObject({ done: false, ok: false })
    expect((await work(fakeGh({ rows: [PROTECTED] }).gh).checks(DIR, 'claude/x')).conflict).toBeUndefined()
    expect(await work(fakeGh({ rows: [PROTECTED, { name: 'check', state: 'SKIPPED' }, { name: 'shots', state: 'SUCCESS' }] }).gh).checks(DIR, 'claude/x')).toMatchObject({ done: true, ok: true })
    // 시험 검사를 정하지 않은 앱은 보지 않는다
    expect(await work(fakeGh({ rows: [PROTECTED] }).gh, { ...PROFILE, testCheck: undefined }).checks(DIR, 'claude/x')).toMatchObject({ done: true, ok: true })
  })

  it('시험 검사가 아직 없을 때 새 실행에 밀려 취소된 검사는 실패가 아니라 끝나지 않은 것으로 본다 (12/28 피드백)', async () => {
    const dropped = { ...PROTECTED, state: 'CANCELLED' }, changes = { name: 'changes', state: 'SUCCESS' }
    for (const rows of [[dropped], [dropped, changes]]) {
      const f = fakeGh({ rows }), r = await work(f.gh).checks(DIR, 'claude/x')
      expect(r).toMatchObject({ done: false, ok: false })
      expect(r.log).toBeUndefined()
      const c = { pr: { number: 7, url: 'u' } } as Stored
      setCi(c, r)
      expect(checksOf(c)?.state).not.toBe('failed')
    }
    // 부딪힌 PR, 진짜 실패, 시험 검사가 나온 뒤의 취소는 전처럼 알린다
    expect(await work(fakeGh({ rows: [dropped], mergeable: 'CONFLICTING' }).gh).checks(DIR, 'claude/x')).toMatchObject({ done: true, ok: false, conflict: true })
    expect(await work(fakeGh({ rows: [dropped, { name: 'changes', state: 'FAILURE' }] }).gh).checks(DIR, 'claude/x')).toMatchObject({ done: true, ok: false })
    expect(await work(fakeGh({ rows: [dropped, { name: 'check', state: 'SUCCESS' }] }).gh).checks(DIR, 'claude/x')).toMatchObject({ done: true, ok: false })
  })

  it('실패한 검사가 있으면 실패한 기록에서 실패한 줄을 앞에 싣는다', async () => {
    const log = ['check\tTest\t FAIL  src/a.test.ts > keeps the title', ...Array.from({ length: 3000 }, (_, i) => `check\tTest\tline ${i}`), 'check\tTest\t실패: 패키지 테스트'].join('\n')
    const f = fakeGh({ rows: [PROTECTED, { name: 'check', state: 'FAILURE', link: 'https://github.com/o/r/actions/runs/51309218939/job/2' }], log })
    const r = await work(f.gh).checks(DIR, 'claude/x')
    expect(r).toMatchObject({ done: true, ok: false })
    expect(r.conflict).toBeUndefined()
    expect(r.log!.startsWith('Failures (1):\nFAIL src/a.test.ts > keeps the title\n')).toBe(true)
    expect(r.log!.endsWith('실패: 패키지 테스트')).toBe(true)
    expect(f.calls).toContainEqual(['run', 'view', '51309218939', '--log-failed'])
    expect(r.log).not.toContain('Timed out')
  })

  it('시간 초과로 끝난 검사는 실패 기록이 비어 있어도 검사 이름과 까닭을 알린다 (12/26 피드백)', async () => {
    const summary = 'JOBS\n✓ check in 10m21s (ID 2)\nX shots in 15m6s (ID 1)\n\nANNOTATIONS\nX The job has exceeded the maximum execution time of 15m0s\nshots: .github#1\n\n! Node.js 20 is deprecated.\ncheck: .github#2\n'
    const rows = [PROTECTED, { name: 'check', state: 'SUCCESS' }, { name: 'shots', state: 'CANCELLED', link: 'https://github.com/o/r/actions/runs/5/job/1' }]
    const r = await work(fakeGh({ rows, summary }).gh).checks(DIR, 'claude/x')
    expect(r).toMatchObject({ done: true, ok: false })
    expect(r.log).toMatch(/^Timed out: shots .*15m0s/)
    expect(r.log).not.toContain('check')
    // 다른 작업이 시험에서도 실패했으면 그 기록도 함께
    const both = await work(fakeGh({ rows, summary, log: 'check\tTest\t FAIL  a.test.ts' }).gh).checks(DIR, 'claude/x')
    expect(both.log).toMatch(/^Timed out: shots[^]*FAIL {2}a\.test\.ts$/)
  })

  it('다시 돌리기는 떨어진 검사의 실행만 한 번씩 부르고, 부를 것이 없으면 까닭을 던진다', async () => {
    const f = fakeGh({ rows: [] }), at = (run: number, job: number) => `https://github.com/o/r/actions/runs/${run}/job/${job}`
    await work(f.gh).rerun!(DIR, [PROTECTED, { name: 'check', state: 'FAILURE', link: at(5, 1) }, { name: 'shots', state: 'CANCELLED', link: at(5, 2) }, { name: 'windows', state: 'FAILURE', link: at(6, 1) }])
    expect(f.calls).toEqual([['run', 'rerun', '5', '--failed'], ['run', 'rerun', '6', '--failed']])
    await expect(work(f.gh).rerun!(DIR, [PROTECTED, { name: 'x', state: 'FAILURE' }])).rejects.toThrow('다시 돌릴 검사')
  })
})
