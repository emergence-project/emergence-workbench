// 다른 기기가 쓰는 맥이 저절로 잠자지 않게 (12/29)
import { EventEmitter } from 'node:events'
import type { ChildProcess } from 'node:child_process'
import { describe, expect, it, vi } from 'vitest'
import { keepAwake } from './keepAwake.js'

const fake = () => {
  const procs: (EventEmitter & { kill: ReturnType<typeof vi.fn> })[] = []
  const start = () => {
    const p = Object.assign(new EventEmitter(), { pid: 1000 + procs.length, exitCode: null, signalCode: null, kill: vi.fn(() => true) })
    procs.push(p)
    return p as unknown as ChildProcess
  }
  return { procs, start }
}

describe('keepAwake', () => {
  it('필요할 때 하나만 띄우고, 필요 없어지면 끈다', () => {
    const { procs, start } = fake()
    let needed = false
    const a = keepAwake(() => needed, start)
    a.check()
    expect(procs).toHaveLength(0)
    needed = true
    a.check(); a.check()
    expect(procs).toHaveLength(1)
    needed = false
    a.check()
    expect(procs[0]!.kill).toHaveBeenCalledOnce()
    needed = true
    a.check()
    expect(procs).toHaveLength(2)
  })
  it('저절로 끝났거나 띄우지 못했으면 다음에 볼 때 다시 띄운다', () => {
    const { procs, start } = fake()
    const a = keepAwake(() => true, start)
    a.check()
    procs[0]!.emit('exit', 0, null)
    a.check()
    procs[1]!.emit('error', new Error('ENOENT'))
    a.check()
    expect(procs).toHaveLength(3)
  })
  it('앱을 닫으면 끈다. 옛 프로세스가 늦게 끝나도 새 것을 잊지 않는다', () => {
    const { procs, start } = fake()
    const a = keepAwake(() => true, start)
    a.check(); a.stop(); a.check()
    procs[0]!.emit('exit', null, 'SIGTERM')
    a.check()
    expect(procs).toHaveLength(2)
    a.stop()
    expect(procs[1]!.kill).toHaveBeenCalledOnce()
  })
})
