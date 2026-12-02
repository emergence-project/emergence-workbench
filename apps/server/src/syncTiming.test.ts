import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SyncSettings } from '@rw/core'
import type { Registry } from './registry.js'
import { loop } from './scheduler.js'
import { SYNC_RECHECK_MS, syncDelayMs } from './syncTiming.js'
import type { SyncKind } from '@rw/core'

const syncLoop = (registry: Registry, kind: SyncKind, base: number, first: number, run: () => Promise<unknown>) => loop({ first, every: () => syncDelayMs(registry, kind, base), run })

const DAY = 24 * 60 * 60_000
const fakeRegistry = (sync: Partial<SyncSettings>, newInstall = false) => ({ sync, newInstall }) as unknown as Registry

describe('설정 › 동기화 간격으로 도는 일', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('picks up a shorter interval within a minute instead of waiting out the old one', async () => {
    const sync: Partial<SyncSettings> = { pull: { mode: 'auto', every: DAY / 1000 } }
    const run = vi.fn(async () => undefined)
    const stop = syncLoop(fakeRegistry(sync), 'pull', 10 * 60_000, 60_000, run)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(run).toHaveBeenCalledTimes(1)
    sync.pull = { mode: 'auto', every: 600 }
    await vi.advanceTimersByTimeAsync(10 * 60_000 + SYNC_RECHECK_MS)
    expect(run).toHaveBeenCalledTimes(2)
    stop()
  })

  it('does not run while manual, and runs again once switched back', async () => {
    const sync: Partial<SyncSettings> = { update: { mode: 'manual', every: 600 } }
    const run = vi.fn(async () => undefined)
    const stop = syncLoop(fakeRegistry(sync), 'update', 600_000, 600_000, run)
    await vi.advanceTimersByTimeAsync(3 * 600_000)
    expect(run).not.toHaveBeenCalled()
    sync.update = { mode: 'auto', every: 600 }
    await vi.advanceTimersByTimeAsync(SYNC_RECHECK_MS)
    expect(run).toHaveBeenCalledTimes(1)
    stop()
    await vi.advanceTimersByTimeAsync(DAY)
    expect(run).toHaveBeenCalledTimes(1)
  })

  // 12/2 공개 배포 「알림만」: 새 설치(firstRun)는 저장한 칸이 없으면 앱 업데이트를 스스로 받지 않는다. 옛 설치는 자동 그대로
  it('a new install with no saved choice never runs the update tick; an old install does; a saved choice wins', async () => {
    const run = vi.fn(async () => undefined)
    const fresh: Partial<SyncSettings> = {}
    const stop = syncLoop(fakeRegistry(fresh, true), 'update', 600_000, SYNC_RECHECK_MS, run)
    await vi.advanceTimersByTimeAsync(DAY)
    expect(run).not.toHaveBeenCalled()
    fresh.update = { mode: 'auto', every: 600 }
    await vi.advanceTimersByTimeAsync(SYNC_RECHECK_MS)
    expect(run).toHaveBeenCalledTimes(1)
    stop()
    expect(syncDelayMs(fakeRegistry({}, false), 'update', 600_000)).toBe(600_000)
    expect(syncDelayMs(fakeRegistry({}, true), 'update', 600_000)).toBeNull()
    expect(syncDelayMs(fakeRegistry({}, true), 'pull', 600_000)).toBe(600_000)
    expect(syncDelayMs(fakeRegistry({}, true), 'publish', 30_000)).toBe(30_000)
  })
})
