import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import type { AgentRunner, RunInput } from './agentRun.js'
import { threadEnv, withThreadShare } from './threadShare.js'

describe('계산 스레드 수의 처음 값 (12/23)', () => {
  it('사용자가 동시 실행 수를 고르면 코어 수를 그 수로 나누고, 적어도 1이다', () => {
    expect(threadEnv(8, 18, {})).toEqual({ OMP_NUM_THREADS: '2', VECLIB_MAXIMUM_THREADS: '2', RW_TEST_SHARE: '2' })
    expect(threadEnv(2, 18, {}).OMP_NUM_THREADS).toBe('9')
    expect(threadEnv(8, 4, {}).OMP_NUM_THREADS).toBe('1')
    // 고른 수가 코어보다 많아도 0이 되지 않는다 (상한이 코어의 1.5배, 1/1)
    expect(threadEnv(16, 12, {})).toEqual({ OMP_NUM_THREADS: '1', VECLIB_MAXIMUM_THREADS: '1', RW_TEST_SHARE: '1' })
  })

  it('자동이면 새 대화를 시작할 때 비어 있다고 본 코어 2개다. 늘 도는 셋이 나눠 그보다 적으면 그만큼 (12/26)', () => {
    expect([18, 12, 8, 6, 4, 2].map((n) => threadEnv(undefined, n, {}).OMP_NUM_THREADS)).toEqual(['2', '2', '2', '2', '1', '1'])
  })

  it('이 컴퓨터에 사용자가 정한 값은 덮지 않는다', () => {
    expect(threadEnv(8, 18, { OMP_NUM_THREADS: '12' })).toEqual({ VECLIB_MAXIMUM_THREADS: '2', RW_TEST_SHARE: '2' })
  })

  it('모든 대화의 환경에 들어가고, 프로젝트 대화만 안내를 받는다. 실행기의 다른 기능은 남는다', () => {
    const seen: RunInput[] = []
    const side = async () => 'x'
    const base: AgentRunner = Object.assign(async function* (input: RunInput) { seen.push(input) }, { side })
    const run = withThreadShare(base, () => threadEnv(2, 18, {}))
    expect(run.side).toBe(side)
    const go = (o: Partial<RunInput>) => { void (run({ brief: 'B', ...o } as RunInput) as AsyncGenerator).next() }
    go({ skillsRepo: '/p', env: { CLAUDE_CONFIG_DIR: '/c' } })
    go({ skillsRepo: '/p', appChat: 'a' })
    go({ central: true })
    expect(seen.map((s) => s.env?.OMP_NUM_THREADS)).toEqual(['9', '9', '9'])
    expect(seen[0]!.env).toMatchObject({ CLAUDE_CONFIG_DIR: '/c', VECLIB_MAXIMUM_THREADS: '9' })
    expect(seen[0]!.brief).toContain('OMP_NUM_THREADS=9')
    expect(seen[0]!.brief).not.toContain('RW_TEST_SHARE') // 이 앱의 시험만 읽는 값이라 프로젝트 대화에는 알리지 않는다
    expect(seen.slice(1).map((s) => s.brief)).toEqual(['B', 'B'])
  })

  it.skipIf(process.platform === 'win32')('명령 앞에 적은 값이 처음 값을 이긴다', () => {
    const out = execFileSync('/bin/sh', ['-c', 'echo $OMP_NUM_THREADS; OMP_NUM_THREADS=12 sh -c \'echo $OMP_NUM_THREADS\''], { env: { ...process.env, ...threadEnv(8, 18, {}) } }).toString()
    expect(out.trim().split('\n')).toEqual(['2', '12'])
  })
})
