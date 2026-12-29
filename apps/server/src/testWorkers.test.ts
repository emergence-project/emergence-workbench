// 앱 안 대화가 돌리는 시험의 일꾼 수 (scripts/test-workers.ts)
import { describe, expect, it } from 'vitest'
import { testWorkers, workersFor } from '../../../scripts/test-workers.js'

describe('시험의 일꾼 수 (12/26)', () => {
  it('코어가 다 차면 몫만, 비면 쉬는 코어의 절반까지 쓴다', () => {
    expect(workersFor(2, 18, 1)).toBe(2)
    expect(workersFor(2, 18, 0.5)).toBe(4)
    expect(workersFor(2, 18, 0)).toBe(9)
    expect(workersFor(18, 18, 0)).toBe(17)
    expect(workersFor(1, 1, 0)).toBe(1)
  })

  it('쉴 때 시험 둘을 함께 시작해도 일꾼의 합이 코어 수를 넘지 않는다', () => {
    for (const cores of [4, 8, 12, 18]) expect(2 * workersFor(1, cores, 0)).toBeLessThanOrEqual(cores)
  })

  it('앱이 준 몫이 없으면(CI · 사용자의 터미널) 재지도 정하지도 않는다. 있으면 제한 시간도 늘린다 (12/29)', async () => {
    const never = async (): Promise<number> => { throw new Error('재지 않아야 한다') }
    expect(await testWorkers({}, never, 18)).toEqual({})
    expect(await testWorkers({ RW_TEST_SHARE: 'x' }, never, 18)).toEqual({})
    expect(await testWorkers({ RW_TEST_SHARE: '2' }, async () => 1, 18)).toEqual({ maxWorkers: 2, testTimeout: 120_000, hookTimeout: 120_000 })
  })
})
