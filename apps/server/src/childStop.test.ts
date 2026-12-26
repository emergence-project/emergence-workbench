import type { ChildProcess } from 'node:child_process'
import { describe, expect, it, vi } from 'vitest'
import { stopChild, stopChildSurely } from './childStop.js'

// 가짜 객체로 본다: 진짜로 띄우지 못한 프로세스에 kill()을 보내면, 고친 것이 되돌아갔을 때 시험 프로세스째 꺼진다
const fake = (p: Partial<ChildProcess>) => {
  const kill = vi.fn(() => true)
  return { proc: { pid: 123, exitCode: null, signalCode: null, ...p, kill } as unknown as ChildProcess, kill }
}

describe('stopChild', () => {
  it('도는 프로세스만 끈다', () => {
    const run = fake({})
    stopChild(run.proc)
    expect(run.kill).toHaveBeenCalledOnce()
  })
  it('띄우지 못했거나(pid 없음) 이미 끝난 프로세스는 건드리지 않는다', () => {
    for (const p of [{ pid: undefined }, { exitCode: 0 }, { signalCode: 'SIGTERM' as const }]) {
      const x = fake(p)
      stopChild(x.proc)
      expect(x.kill).not.toHaveBeenCalled()
    }
  })
})

describe('stopChildSurely', () => {
  it('종료 신호로 끝나면 그대로 두고, 남아 있으면 강제로 끈다', () => {
    vi.useFakeTimers()
    try {
      const stays = fake({}), ends = fake({}), gone = fake({ exitCode: 0 })
      for (const x of [stays, ends, gone]) stopChildSurely(x.proc, 100)
      Object.assign(ends.proc, { signalCode: 'SIGTERM' })
      vi.advanceTimersByTime(100)
      expect(stays.kill.mock.calls).toEqual([[], ['SIGKILL']])
      expect(ends.kill.mock.calls).toEqual([[]])
      expect(gone.kill).not.toHaveBeenCalled()
    } finally { vi.useRealTimers() }
  })
})
