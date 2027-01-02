import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { chatCap, chatRoom as roomFor, CHAT_CPUS, CHAT_MAX, CHAT_MIN, CpuMeter, CPU_BUSY_MAX, freshOf, MemoryGauge, queueLine, type Mem, type Room } from './appMemory.js'
import { AgentChats, type RunEvent } from './agentChats.js'

const GB = 1024 ** 3
const mem = (freePct: number, totalGb: number): Mem => ({ free: freePct / 100, total: totalGb * GB })
/** n개가 방금 시작했을 때 (메모리 몫과 CPU 몫을 모두 뺀다) */
const chatRoom = (live: number, n: number, m: Mem | undefined, cap: number, picked?: number): Room => roomFor(live, { memory: n, cpu: n }, m, cap, picked)

describe('동시에 도는 대화 수 (11/19)', () => {
  it('안전 상한은 컴퓨터 크기로: 32GB부터 메모리 2GB에 하나 · 코어의 1.5배 (1/1)', () => {
    expect(chatCap(32 * GB, 12)).toBe(16)
    expect(chatCap(64 * GB, 18)).toBe(27)
    expect(chatCap(512 * GB, 80)).toBe(CHAT_MAX)
    // 코어가 적으면 코어로
    expect(chatCap(64 * GB, 8)).toBe(12)
    expect(chatCap(32 * GB, 5)).toBe(7)
  })
  it('32GB보다 작은 컴퓨터의 상한은 그대로: 메모리 3GB · 코어 하나에 하나, 아무리 작아도 3', () => {
    expect(chatCap(16 * GB, 8)).toBe(5)
    expect(chatCap(16 * GB, 4)).toBe(4)
    expect(chatCap(24 * GB, 12)).toBe(8)
    expect(chatCap(8 * GB, 2)).toBe(CHAT_MIN)
  })
  it('상한이 늘어도 여유의 선은 그대로: 32GB · 12코어에서 16개까지, 메모리 25%나 CPU 80%에서 멈춘다 (1/1)', () => {
    const cap = chatCap(32 * GB, 12)
    const at = (free: number, busy: number): Mem => ({ ...mem(free, 32), cpus: 12, busy })
    expect(chatRoom(15, 0, at(77, 0.2), cap).ok).toBe(true)
    expect(chatRoom(16, 0, at(77, 0.2), cap)).toEqual({ ok: false, why: 'cap' })
    expect(chatRoom(11, 0, at(24, 0.2), cap)).toEqual({ ok: false, why: 'memory' })
    expect(chatRoom(11, 0, at(77, 0.81), cap)).toEqual({ ok: false, why: 'cpu' })
    // 막 연 대화의 몫은 상한의 2GB가 아니라 3GB다: 45%(14.4GB)에서 셋이면 5.4GB, 2GB로 세면 8.4GB라 열렸을 것이다
    expect(chatRoom(11, 3, at(45, 0), cap)).toEqual({ ok: false, why: 'memory' })
  })
  it('자동은 남은 메모리로: 3개까지는 늘, 그 위는 남은 메모리가 25% · 6GB 이상일 때만', () => {
    expect(chatRoom(2, 0, mem(5, 32), 10).ok).toBe(true)
    expect(chatRoom(3, 0, mem(74, 32), 10).ok).toBe(true)
    expect(chatRoom(3, 0, mem(20, 32), 10)).toEqual({ ok: false, why: 'memory' })
    // 막 시작한 대화는 곧 쓸 메모리(3GB씩)를 미리 뺀다: 32GB의 40% = 12.8GB에서 둘이면 6.8GB < 8GB(25%)
    expect(chatRoom(4, 2, mem(40, 32), 10).ok).toBe(false)
    expect(chatRoom(10, 0, mem(90, 32), 10)).toEqual({ ok: false, why: 'cap' })
    // 아직 재지 못했으면 늘 도는 수까지만
    expect(chatRoom(2, 0, undefined, 10).ok).toBe(true)
    expect(chatRoom(3, 0, undefined, 10).ok).toBe(false)
  })
  it('자동은 CPU로도: 메모리와 CPU에 여유가 있으면 8개를 넘어도 시작하고, 바쁘면 3개까지만 (12/26)', () => {
    const at = (busy: number | undefined, cpus = 18, gb = 64): Mem => ({ ...mem(88, gb), cpus, ...(busy !== undefined && { busy }) })
    expect(chatRoom(8, 0, at(0.5), 18).ok).toBe(true)
    expect(chatRoom(17, 0, at(CPU_BUSY_MAX), 18).ok).toBe(true)
    expect(chatRoom(18, 0, at(0.1), 18)).toEqual({ ok: false, why: 'cap' })
    expect(chatRoom(8, 0, at(0.81), 18)).toEqual({ ok: false, why: 'cpu' })
    expect(chatRoom(2, 2, at(1), 18).ok).toBe(true)
    expect(chatRoom(3, 0, at(1), 18)).toEqual({ ok: false, why: 'cpu' })
    // 둘 다 모자라면 메모리를 말한다
    expect(chatRoom(3, 0, { ...mem(10, 64), cpus: 18, busy: 1 }, 18)).toEqual({ ok: false, why: 'memory' })
  })
  it('CPU 몫은 재는 창과 같은 1분만 미리 뺀다: 그 뒤에는 잰 값에 들어 있어 두 번 세지 않는다. 메모리 몫은 3분 (1/2)', () => {
    const now = 10 * 60_000, ago = (...secs: number[]) => freshOf(secs.map((s) => now - s * 1000), now)
    const at = (busy: number, free = 77): Mem => ({ ...mem(free, 32), cpus: 12, busy })
    expect(ago(0, 59, 60, 179, 180)).toEqual({ memory: 4, cpu: 2 })
    // 12코어 · 사용 45%: 1분이 지난 셋이면 시작하고, 막 시작한 셋이면 기다린다 (45% + 3 × 2코어 = 95%)
    expect(roomFor(6, ago(61, 90, 170), at(0.45), 16)).toEqual({ ok: true })
    expect(roomFor(6, ago(5, 20, 40), at(0.45), 16)).toEqual({ ok: false, why: 'cpu' })
    // 실제로 바쁘면 막 시작한 것이 없어도 기다린다
    expect(roomFor(6, ago(61, 90, 170), at(0.81), 16)).toEqual({ ok: false, why: 'cpu' })
    // 1분이 지나도 메모리 몫은 그대로 뺀다: 45%(14.4GB) − 3 × 3GB < 8GB
    expect(roomFor(6, ago(61, 90, 170), at(0.45, 45), 16)).toEqual({ ok: false, why: 'memory' })
  })
  it('한꺼번에 몰리지 않는다: 막 시작한 대화마다 코어 2개를 미리 빼, 쉬는 컴퓨터에서도 1분에 몇 개씩만 는다', () => {
    /** 아무도 끝나지 않고 CPU도 아직 그대로일 때 한 번에 시작하는 수 */
    const burst = (cpus: number, gb: number, busy?: number) => {
      let n = 0
      while (chatRoom(n, n, { ...mem(88, gb), cpus, ...(busy !== undefined && { busy }) }, chatCap(gb * GB, cpus)).ok) n++
      return n
    }
    expect(burst(18, 64, 0)).toBe(8)
    expect(burst(18, 64, 0.5)).toBe(3)
    expect(burst(12, 32, 0)).toBe(5)
    expect(burst(8, 16, 0)).toBe(3)
    // 앱을 막 켜 CPU를 아직 못 쟀어도 몰리지 않는다
    expect(burst(18, 64)).toBe(8)
    expect(burst(CHAT_CPUS, 8, 0)).toBe(CHAT_MIN)
  })
  it('사용자가 고른 수: 그 수까지 CPU를 보지 않고 돌고 넘지 않는다. 메모리와 이 컴퓨터의 상한은 지킨다', () => {
    const busy: Mem = { ...mem(88, 64), cpus: 18, busy: 1 }
    expect(chatRoom(7, 3, busy, 18, 8).ok).toBe(true)
    expect(chatRoom(8, 0, { ...busy, busy: 0 }, 18, 8)).toEqual({ ok: false, why: 'limit' })
    expect(chatRoom(1, 0, busy, 18, 1)).toEqual({ ok: false, why: 'limit' })
    expect(chatRoom(4, 0, mem(10, 64), 18, 8)).toEqual({ ok: false, why: 'memory' })
    // 다른 컴퓨터에서 고른 수가 이 컴퓨터의 상한보다 크면 상한까지
    expect(chatRoom(5, 0, mem(88, 16), 5, 12)).toEqual({ ok: false, why: 'cap' })
  })
  it('CPU 사용률은 시간 차이로 잰 최근 1분의 평균이고, 처음 한 번은 모른다', () => {
    let at = 0, idle = 0, total = 0
    const m = new CpuMeter(() => ({ idle, total }), () => at)
    const step = (busy: number) => { at += 15_000; total += 100; idle += 100 * (1 - busy); return m.busy() }
    expect(m.busy()).toBeUndefined()
    expect(step(1)).toBeCloseTo(1)
    expect(step(0)).toBeCloseTo(0.5)
    // 잠깐 튄 값은 1분에 걸쳐 섞이고, 1분이 지나면 사라진다
    expect(step(0)).toBeCloseTo(1 / 3)
    expect(step(0)).toBeCloseTo(0.25)
    expect(step(0)).toBeCloseTo(0)
  })
  it('줄 선 까닭을 저마다 다른 말로 적는다', () => {
    expect(queueLine('memory')).toBe('메모리에 여유가 생기면 시작합니다')
    expect(queueLine('cpu')).toBe('막 시작한 대화의 몫까지 CPU에 여유가 생기면 시작합니다')
    expect(queueLine('limit')).toBe('동시 실행 수가 차서, 하나가 끝나면 시작합니다')
    expect(queueLine('cap')).toBe('이 컴퓨터의 상한이 차서, 하나가 끝나면 시작합니다')
  })
  it('메모리를 못 읽으면 지난 값을 그대로 둔다', async () => {
    let n = 0
    const g = new MemoryGauge(async () => { if (n++) throw new Error('x'); return mem(50, 32) })
    expect(g.current).toBeUndefined()
    await g.refresh()
    await g.refresh()
    expect(g.current).toEqual(mem(50, 32))
  })

  it('줄 선 대화는 메모리가 풀리면 drain으로 시작하고, 새 대화는 줄 선 대화를 앞지르지 않는다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-chat-room-'))
    const release: (() => void)[] = []
    const runner = async function* (): AsyncIterable<RunEvent> {
      yield { type: 'session', id: `s${release.length}` }
      await new Promise<void>((res) => release.push(res))
      yield { type: 'result', ok: true }
    }
    let allowed = 1, why: 'memory' | 'cpu' = 'memory'
    const told: string[] = []
    const room = (live: number): Room => live < allowed ? { ok: true } : { ok: false, why }
    const chats = new AgentChats({ dir, runner, limit: 6, room, project: () => ({ repo: dir, title: 'p' }), readable: () => [], extraDirs: () => [], notify: (x) => { told.push(x.id) } })
    const a = chats.create({ rid: 'p', text: '하나' })
    await vi.waitFor(() => expect(chats.get(a.id).state).toBe('running'))
    const b = chats.create({ rid: 'p', text: '둘' })
    expect(chats.get(b.id).state).toBe('queued')
    expect(chats.drain()).toBe(0)
    // 까닭을 하나 읽기와 목록에 싣고, 바뀌면 줄 선 대화만 한 번 알린다. 도는 대화는 그대로 돈다
    expect(chats.get(b.id).queueWhy).toBe('memory')
    expect(chats.get(a.id).queueWhy).toBeUndefined()
    chats.tellQueue()
    told.length = 0; why = 'cpu'
    chats.tellQueue(); chats.tellQueue()
    expect(told).toEqual([b.id])
    expect(chats.list().find((x) => x.id === b.id)).toMatchObject({ queue: 1, queueWhy: 'cpu' })
    expect(chats.get(a.id).state).toBe('running')
    allowed = 3
    const c = chats.create({ rid: 'p', text: '셋' })
    // 자리가 나도 먼저 줄 선 둘이 먼저 시작한다
    await vi.waitFor(() => expect(chats.get(b.id).state).toBe('running'))
    await vi.waitFor(() => expect(chats.get(c.id).state).toBe('running'))
    release.forEach((r) => r())
    for (const x of [a, b, c]) await vi.waitFor(() => expect(chats.get(x.id).state).toBe('idle'))
    chats.stopAll()
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
