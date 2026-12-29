/**
 * 앱 안 대화가 돌리는 시험의 일꾼 수 (12/26). 세 vitest 설정(apps/server · apps/web · packages/core)이 함께 쓴다.
 *
 * 왜: vitest는 정하지 않으면 실행마다 코어 수만큼 일꾼을 띄운다. 여러 대화가 함께 시험을 돌리면 그 수가 곱해져 18코어에서 부하 평균이 40을 넘었다.
 * - 앱이 대화의 셸에 준 몫(RW_TEST_SHARE, apps/server/src/threadShare.ts)이 있을 때만 정한다. CI와 사용자의 터미널에는 없어 vitest의 처음 값 그대로다.
 * - 시작할 때 CPU를 잠깐 재서, 쉬는 코어의 절반까지 쓴다. 절반인 까닭: 같은 때 시작한 다른 시험도 같은 코어를 쉬는 것으로 본다.
 * - 코어가 다 차 있어도 몫만큼은 쓴다. 명령에 적은 --maxWorkers와 VITEST_MAX_WORKERS가 이 값보다 앞선다.
 */
import os from 'node:os'

const SAMPLE_MS = 400
/** 앱 안 대화의 시험 하나의 제한 시간. 순위가 낮아(threadShare.ts yieldCpu) CPU가 바쁘면 몇 배 느려지므로 넉넉히 둔다 (12/29) */
const LIMIT_MS = 120_000

/** 몫과 쉬는 코어로 정한 일꾼 수. busy = 쓰는 중인 비율(0–1) */
export function workersFor(share: number, cores: number, busy: number): number {
  const idle = cores * (1 - busy)
  return Math.max(1, Math.min(Math.max(1, cores - 1), Math.max(share, Math.floor(idle / 2))))
}

type Times = { used: number; total: number }
const cpuTimes = (): Times => os.cpus().reduce((sum, { times: x }) => {
  const total = x.user + x.nice + x.sys + x.idle + x.irq
  return { used: sum.used + total - x.idle, total: sum.total + total }
}, { used: 0, total: 0 })

/** 지금 CPU를 쓰는 비율(0–1). 재지 못하면 다 찬 것으로 본다 (몫만 쓴다) */
async function cpuBusy(): Promise<number> {
  const from = cpuTimes()
  await new Promise((r) => setTimeout(r, SAMPLE_MS))
  const to = cpuTimes()
  return to.total > from.total ? (to.used - from.used) / (to.total - from.total) : 1
}

/** vitest의 test 설정에 펼쳐 넣는 값. 앱 안 대화가 아니면 빈 값 */
export async function testWorkers(env: NodeJS.ProcessEnv = process.env, busy: () => Promise<number> = cpuBusy, cores = os.availableParallelism()): Promise<{ maxWorkers?: number; testTimeout?: number; hookTimeout?: number }> {
  const share = Number(env.RW_TEST_SHARE)
  if (!Number.isInteger(share) || share < 1) return {}
  return { maxWorkers: workersFor(share, cores, await busy()), testTimeout: LIMIT_MS, hookTimeout: LIMIT_MS }
}
