import { localDate } from '@rw/core'
import type { OneComputer } from './oneComputer.js'

/**
 * 기록의 지시를 맥의 Claude에게 넘기는 차례 (10/16 사용자 결정 "설정에서 조절할 수 있게 하자", 설정 › 에이전트).
 * 한 번에 하나씩만 돌린다: Claude 세션 여럿이 함께 떠 맥의 메모리를 다 쓰지 않게 (10/14 느려짐의 원인).
 */
export class ClaudeQueue {
  private jobs: Array<{ key: string; run: () => Promise<unknown> }> = []
  private keys = new Set<string>()
  private running: Promise<void> | null = null

  /** 이미 기다리거나 도는 일이면 더하지 않는다 */
  has(key: string): boolean { return this.keys.has(key) }

  add(key: string, run: () => Promise<unknown>): boolean {
    if (this.keys.has(key)) return false
    this.keys.add(key)
    this.jobs.push({ key, run })
    if (!this.running) this.running = this.drain()
    return true
  }

  /** 기다리는 일이 모두 끝날 때까지 (테스트) */
  async idle(): Promise<void> { while (this.running) await this.running }

  private async drain(): Promise<void> {
    for (let job = this.jobs.shift(); job; job = this.jobs.shift()) {
      try { await job.run() } catch (e) {
        // 서비스 로그(pnpm service:logs)에 남는다. 지시는 대기로 남아 다음 차례에 다시 집힌다
        console.error(`instruction ${job.key} failed: ${(e as Error).message}`)
      } finally { this.keys.delete(job.key) }
    }
    this.running = null
  }
}

/** 하루 한 번 모은 기록 하나 */
export interface DailyRecord { rid: string; target: string; id: string }

/** 맡음의 이름. 프로젝트의 id는 컴퓨터마다 다를 수 있어 (registry.ts uniqueId) 넣지 않는다: 기록 id는 남긴 시각이라 어느 컴퓨터에서나 같다 */
export const dailyKey = (r: Pick<DailyRecord, 'target' | 'id'>): string => `질문 · 지시 ${r.target}/${r.id}`

/** 모은 기록의 맡음을 이만큼까지 다시 본다. 그때까지 맡지 못한 것(개인 저장소에 닿지 않음)은 다음 날 다시 모은다 */
export const DAILY_RETRY_MS = 60 * 60_000

/**
 * 하루 한 번 모은 기록을 한 컴퓨터만 답하게 한다 (12/27 피드백): 「하루 한 번」인 컴퓨터가 둘이면 같은 기록에 저마다 답했다.
 * 기록마다 맡고(oneComputer.ts), 이 컴퓨터가 맡은 것만 run에 넘긴다. 컴퓨터마다 등록한 프로젝트와 받아 둔 기록이 달라 하루 치를 통째로 맡지 않는다.
 * claims가 없으면(개인 저장소 없음) 이 컴퓨터만 쓰는 것으로 보고 모두 넘긴다.
 */
export class DailyRound {
  private left: DailyRecord[] = []
  private until = 0
  constructor(private readonly deps: { claims?: Pick<OneComputer, 'take'>; pending(r: DailyRecord): boolean; run(r: DailyRecord): void; now?: () => number }) {}
  private now(): number { return (this.deps.now ?? Date.now)() }

  start(records: DailyRecord[]): void { this.left = records; this.until = this.now() + DAILY_RETRY_MS }

  /** 1분마다 부른다: 맡는 데 두 차례가 든다 */
  async step(): Promise<void> {
    if (this.now() >= this.until) this.left = []
    const { claims, pending, run } = this.deps
    const wait: DailyRecord[] = []
    for (const [i, r] of this.left.entries()) {
      if (!pending(r)) continue
      const taken = claims ? await claims.take(dailyKey(r)) : 'mine'
      if (taken === 'mine') run(r)
      else if (taken === 'wait') wait.push(r)
      // 하나가 닿지 않으면 나머지도 닿지 않는다: 이번에는 묻지 않는다
      else if (taken === 'offline') { wait.push(...this.left.slice(i)); break }
    }
    this.left = wait
  }
}

/** 하루 한 번 할 때: 지금이 고른 시각(정시)의 그 시간 안이고 오늘 아직 하지 않았는지 */
export function dailyDue(at: string, now: Date, lastDay: string | null): string | null {
  const day = localDate(now)
  if (lastDay === day) return null
  return Number(at.slice(0, 2)) === now.getHours() ? day : null
}
