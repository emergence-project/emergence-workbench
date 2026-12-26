/**
 * 대화 셸의 계산 스레드 수의 처음 값 (12/23 피드백: 다섯 대화가 저마다 많은 스레드로 계산해 서로 느려졌다).
 *
 * - 값: 사용자가 「동시 실행 수」를 고르면 코어 수 ÷ 그 수. 「자동」이면 새 대화를 시작할 때 비어 있다고 본 몫 CHAT_CPUS (12/26, appMemory.ts),
 *   코어가 적으면 늘 도는 CHAT_MIN개가 나눈 몫. 적어도 1.
 * - OMP = OpenMP(torch)와 그 값을 따르는 OpenBLAS · MKL · numexpr, VECLIB = 맥의 numpy가 쓰는 Accelerate.
 * - 이 컴퓨터의 환경에 사용자가 정한 값(own)이 있으면 그 값을 둔다. 에이전트는 명령마다 바꿀 수 있다.
 */
import os from 'node:os'
import type { AgentRunner, RunInput } from './agentRun.js'
import { CHAT_CPUS, CHAT_MIN } from './appMemory.js'

const THREAD_VARS = ['OMP_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS']
/** 이 앱의 시험(vitest)이 읽는 몫 (12/26, scripts/test-workers.ts). vitest는 위의 두 값을 따르지 않는다 */
const TEST_VAR = 'RW_TEST_SHARE'

/** picked = 사용자가 고른 동시 실행 수 (이 컴퓨터의 상한까지). 없으면 「자동」 */
export function threadEnv(picked: number | undefined, cpus = os.availableParallelism(), own: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const share = String(Math.max(1, picked ? Math.floor(cpus / picked) : Math.min(CHAT_CPUS, Math.floor(cpus / CHAT_MIN))))
  return Object.fromEntries([...THREAD_VARS.filter((k) => !own[k]), TEST_VAR].map((k) => [k, share]))
}

/** 프로젝트 대화에 주는 한 줄: 처음 값을 알아야 코어가 비었을 때 올릴 수 있다 */
function threadBrief(env: Record<string, string>): string {
  const set = THREAD_VARS.filter((k) => env[k]).map((k) => `${k}=${env[k]}`).join(' ')
  return set && `\nYour shell starts with ${set}: this conversation's share of the CPU cores, because other conversations may compute at the same time. For a heavy run, check the load first (uptime) and set a higher value on that command only when cores are idle. Tools that ignore these variables (multiprocessing, Julia threads, JAX) need the same limit set by hand.`
}

/** 실행기에 처음 값을 더한다. 대화가 이미 정한 환경 값이 앞선다. 안내는 프로젝트 대화(skillsRepo가 있고 앱 고치기가 아님)에만 */
export function withThreadShare(runner: AgentRunner, envFor: () => Record<string, string>): AgentRunner {
  return Object.assign((input: RunInput) => {
    const env = envFor()
    return runner({ ...input, env: { ...env, ...input.env }, ...(input.skillsRepo && !input.appChat && { brief: input.brief + threadBrief(env) }) })
  }, { ...runner })
}
