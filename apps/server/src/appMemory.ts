/**
 * 대화를 더 시작할지는 정한 개수가 아니라 이 컴퓨터의 남은 메모리와 쉬는 CPU로 정한다
 * (11/19 사용자 "작업 올리는 숫자는 고정된 숫자가 아니라 작업 중인 메모리를 기준으로", 12/26 "앱 개수보다 메모리나 cpu 기준으로 하자").
 *
 * - 남은 메모리: macOS는 `sysctl kern.memorystatus_level`(memory_pressure의 "free percentage"와 같은 값, 커널이 압박을 판단하는 기준).
 *   os.freemem()은 inactive · purgeable 페이지를 빼고 세서 실제로 쓸 수 있는 양보다 훨씬 적다 (32GB 맥에서 free 2.5GB일 때 이 값은 60%).
 *   리눅스는 /proc/meminfo의 MemAvailable, 그 밖에는 os.freemem().
 * - CPU: os.cpus()의 시간 차이로 잰 최근 1분의 실제 사용률. loadavg는 쓰지 않는다: 윈도우에서는 늘 0이고, 기다리는 스레드 수라 코어를 얼마나 썼는지가 아니다.
 * - 기준: 남은 메모리가 MEM_FREE_MIN · MEM_FREE_GB 이상이고 CPU 사용이 CPU_BUSY_MAX 이하면 하나 더 시작한다. 막 시작한 대화(freshOf)는 아직 덜 써서
 *   하나마다 PER_CHAT_GB · CHAT_CPUS를 미리 빼 둔다 (한꺼번에 몰리는 것과 오락가락하는 것 막기).
 * - 시작만 막는다. 도는 대화는 멈추지 않는다 (make -l · GNU parallel --load와 같은 방식).
 */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { CHAT_PICK_MAX } from '@rw/core'
import type { QueueWhy } from '@rw/core/contract/agentChats'
import { t } from './i18n.js'

/** 컴퓨터의 여유: free = 쓸 수 있는 메모리 비율(0–1), total = 전체 바이트, cpus = 코어 수(없으면 CPU를 보지 않는다), busy = 최근 1분 CPU 사용률(0–1, 아직 못 쟀으면 없음) */
export type Mem = { free: number; total: number; cpus?: number; busy?: number }

export const APP_LIVE_MIN = 1
export const MEM_FREE_MIN = 0.25
export const MEM_FREE_GB = 6
/** 막 연 대화 하나가 곧 쓸 메모리 (Claude 프로세스 + worktree의 테스트 · 빌드 · 그림 찍기) */
export const PER_CHAT_GB = 3
/** 막 연 대화 하나가 곧 쓸 코어. 셸이 받는 스레드 수의 처음 값(threadShare.ts)도 이 값을 따른다 */
export const CHAT_CPUS = 2
/** CPU 사용이 이만큼을 넘으면 새 대화를 시작하지 않는다 */
export const CPU_BUSY_MAX = 0.8
/** 메모리 몫을 미리 빼는 동안: 메모리는 천천히 늘 수 있어 길게 본다 */
const MEM_FRESH_MS = 3 * 60_000
/** CPU 사용률을 재는 창: 짧게 튀는 값에 흔들리지 않게. CPU 몫도 이 동안만 미리 뺀다: 그 뒤에는 쓰는 만큼이 잰 값에 들어 있어 두 번 세게 된다 (1/2) */
const CPU_WINDOW_MS = 60_000

/** 막 시작해 몫을 미리 뺄 대화 수: memory = MEM_FRESH_MS 안, cpu = CPU_WINDOW_MS 안 */
export type Fresh = { memory: number; cpu: number }
/** starts = 일하는 대화마다 시작한 때(ms) */
export function freshOf(starts: readonly number[], now = Date.now()): Fresh {
  const within = (ms: number) => starts.filter((at) => now - at < ms).length
  return { memory: within(MEM_FRESH_MS), cpu: within(CPU_WINDOW_MS) }
}

const GB = 1024 ** 3

type CpuTimes = { idle: number; total: number }
const cpuTimes = (): CpuTimes => os.cpus().reduce((a, { times: x }) => ({ idle: a.idle + x.idle, total: a.total + x.user + x.nice + x.sys + x.idle + x.irq }), { idle: 0, total: 0 })

/** 부를 때마다 재어, 최근 1분(또는 처음 잰 때부터)의 CPU 사용률을 준다. 처음 한 번은 견줄 값이 없어 모른다 */
export class CpuMeter {
  private readonly seen: ({ at: number } & CpuTimes)[] = []
  constructor(private readonly read: () => CpuTimes = cpuTimes, private readonly now: () => number = Date.now) {}
  busy(): number | undefined {
    const cur = { at: this.now(), ...this.read() }
    // 창보다 오래된 것은 하나만 남긴다 (견줄 값이 늘 있게)
    while (this.seen.length > 1 && this.seen[1]!.at <= cur.at - CPU_WINDOW_MS) this.seen.shift()
    const old = this.seen[0]
    this.seen.push(cur)
    const all = old ? cur.total - old.total : 0
    return old && all > 0 ? Math.min(1, Math.max(0, 1 - (cur.idle - old.idle) / all)) : undefined
  }
}
const meter = new CpuMeter()

/** 지금의 여유: 쓸 수 있는 메모리와 최근 1분의 CPU 사용률 */
export async function readMemory(): Promise<Mem> {
  const total = os.totalmem(), busy = meter.busy()
  const rest = { total, cpus: os.availableParallelism(), ...(busy !== undefined && { busy }) }
  const fallback = { free: os.freemem() / total, ...rest }
  if (process.platform === 'darwin') {
    const level = await new Promise<number>((res) => {
      execFile('sysctl', ['-n', 'kern.memorystatus_level'], { timeout: 5000 }, (e, out) => res(e ? NaN : Number(out.trim())))
    })
    return Number.isFinite(level) && level > 0 ? { free: Math.min(level, 100) / 100, ...rest } : fallback
  }
  if (process.platform === 'linux') {
    try {
      const m = /^MemAvailable:\s+(\d+)\s+kB/m.exec(fs.readFileSync('/proc/meminfo', 'utf8'))
      if (m) return { free: (Number(m[1]) * 1024) / total, ...rest }
    } catch { /* 아래로 */ }
  }
  return fallback
}

/** 더 시작하지 않는 까닭: memory · cpu = 여유가 모자람, limit = 사용자가 고른 동시 실행 수, cap = 이 컴퓨터의 안전 상한 */
export type Room = { ok: true } | { ok: false; why: QueueWhy }

const OK: Room = { ok: true }
const full = (why: QueueWhy): Room => ({ ok: false, why })

/** 새 대화 하나를 더 받을 여유가 있나. 막 시작한 대화(fresh)가 곧 쓸 몫을 미리 뺀다 */
function spare(fresh: Fresh, m: Mem, cpu: boolean): Room {
  const left = m.free * m.total - fresh.memory * PER_CHAT_GB * GB
  if (left < Math.max(MEM_FREE_MIN * m.total, MEM_FREE_GB * GB)) return full('memory')
  // 아직 재지 못했으면(앱을 막 켠 15초) 쉬는 것으로 보되, 막 시작한 대화의 몫은 그대로 뺀다
  return cpu && m.cpus && (m.busy ?? 0) + (fresh.cpu * CHAT_CPUS) / m.cpus > CPU_BUSY_MAX ? full('cpu') : OK
}

/** 앱 고치기 대화를 하나 더 열어도 되는가. live = 일하는 수, fresh = 그 가운데 막 연 수 */
export function appRoom(live: number, fresh: Fresh, m: Mem): Room {
  if (live < APP_LIVE_MIN) return OK
  return live >= chatCap(m.total, m.cpus ?? CHAT_MAX) ? full('cap') : spare(fresh, m, true)
}

/** 모든 대화(프로젝트 · 앱 고치기 · 피드백)가 늘 돌 수 있는 수 */
export const CHAT_MIN = 3
/** 아무리 큰 컴퓨터라도 넘지 않는 수 (고를 수 있는 가장 큰 값과 같다) */
export const CHAT_MAX = CHAT_PICK_MAX

/**
 * 이 컴퓨터의 안전 상한을 세는 몫: gb = 대화 하나의 메모리, perCore = 코어 하나의 대화 수. 막 연 대화의 몫(PER_CHAT_GB · CHAT_CPUS)과는 따로 정한다.
 * 32GB부터는 넉넉히 센다 (2027-01-01 사용자 「메모리와 cpu가 많이 남는데 상한을 늘리자.」: 32GB · 12코어에서 11개가 돌 때 메모리 77%가 남고 부하는 2.35였다).
 * 그보다 작으면 macOS와 앱이 쓰는 몫이 크고 잰 값이 없어 전의 몫을 그대로 둔다.
 */
const CAP_BIG_GB = 32
const CAP_BIG = { gb: 2, perCore: 1.5 }
const CAP_SMALL = { gb: 3, perCore: 1 }

/**
 * 이 컴퓨터의 안전 상한 (16GB · 8코어 → 5, 24GB · 12코어 → 8, 32GB · 12코어 → 16, 64GB · 18코어 → 27).
 * 평소에는 여유(spare)가 먼저 막는다. 쉬던 대화들이 함께 무거운 일을 시작할 때를 위한 마지막 선이다.
 */
export function chatCap(total = os.totalmem(), cpus = os.availableParallelism()): number {
  const { gb, perCore } = total >= CAP_BIG_GB * GB ? CAP_BIG : CAP_SMALL
  return Math.max(CHAT_MIN, Math.min(CHAT_MAX, Math.floor(total / (gb * GB)), Math.floor(cpus * perCore)))
}

/**
 * 대화를 하나 더 시작해도 되는가. CHAT_MIN개까지는 늘, 그 위는 여유가 있을 때 안전 상한 cap까지.
 * picked = 사용자가 고른 동시 실행 수: 그 수까지 CPU를 보지 않고 돈다 (메모리는 본다: 모자라면 컴퓨터가 멈출 수 있다). 없으면 「자동」.
 * m = 아직 재지 못했으면 없음: 늘 도는 수까지만
 */
export function chatRoom(live: number, fresh: Fresh, m: Mem | undefined, cap: number, picked?: number): Room {
  const top = Math.min(cap, picked ?? cap)
  if (live >= top) return full(picked !== undefined && picked <= cap ? 'limit' : 'cap')
  if (live < CHAT_MIN) return OK
  return m ? spare(fresh, m, picked === undefined) : full('memory')
}

/** 여유를 몇 초마다 재어 두고, 줄을 세울지 정할 때는 그 값을 바로 쓴다 (대화 시작은 재는 것을 기다리지 않는다) */
export class MemoryGauge {
  private last: Mem | undefined
  constructor(private readonly read: () => Promise<Mem> = readMemory) {}
  get current(): Mem | undefined { return this.last }
  async refresh(): Promise<Mem | undefined> {
    this.last = await this.read().catch(() => this.last)
    return this.last
  }
}

/** 줄 선 까닭 한 문장 (작업 현황의 「지금」). restart = 업데이트로 다시 시작하기를 기다림 (화면 입력란과 같은 말). 까닭을 모르면 자리가 나면 */
export function queueLine(why: QueueWhy | 'restart' | undefined): string {
  switch (why) {
    case 'restart': return t('업데이트 기다림이 끝나면 시작합니다', 'Starts once the update wait is over')
    case 'memory': return t('메모리에 여유가 생기면 시작합니다', 'Starts when enough memory is free')
    case 'cpu': return t('막 시작한 대화의 몫까지 CPU에 여유가 생기면 시작합니다', 'Starts when the CPU has room, new conversations included')
    case 'limit': return t('동시 실행 수가 차서, 하나가 끝나면 시작합니다', 'The number you set is reached: starts when one finishes')
    case 'cap': return t('이 컴퓨터의 상한이 차서, 하나가 끝나면 시작합니다', 'This computer\'s maximum is reached: starts when one finishes')
    default: return t('자리가 나면 시작합니다', 'Starts when there is room')
  }
}

/** 짧은 상태: 「앱 고치기 2개 일함 · 남은 메모리 18%(5.8GB) · CPU 사용 92%」 */
export function memLine(live: number, m: Mem): string {
  const pct = Math.round(m.free * 100)
  const gb = ((m.free * m.total) / GB).toFixed(1)
  const cpu = m.busy === undefined ? '' : t(` · CPU 사용 ${Math.round(m.busy * 100)}%`, ` · CPU ${Math.round(m.busy * 100)}% busy`)
  return t(`앱 고치기 ${live}개 일함 · 남은 메모리 ${pct}%(${gb}GB)`, `${live} app conversations working · ${pct}% memory free (${gb} GB)`) + cpu
}

/** 열리는 기준 한 줄 */
export function roomRule(): string {
  const [pct, busy, cap] = [MEM_FREE_MIN * 100, CPU_BUSY_MAX * 100, chatCap()]
  return t(`남은 메모리가 ${pct}% · ${MEM_FREE_GB}GB 이상이고 CPU 사용이 ${busy}% 이하이면 엽니다(최소 ${APP_LIVE_MIN}개 · 최대 ${cap}개)`, `opens while at least ${pct}% and ${MEM_FREE_GB} GB of memory stay free and the CPU is at most ${busy}% busy (at least ${APP_LIVE_MIN}, at most ${cap})`)
}
