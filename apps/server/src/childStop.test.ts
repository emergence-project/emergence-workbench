import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { ownChild, stopChild, stopChildSurely, stopOwned } from './childStop.js'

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

describe('서버가 끝날 때', () => {
  // 종료 신호를 무시하는 아이. 시험이 잘못돼도 15초 뒤 스스로 끝난다
  const DEAF = "process.on('SIGTERM',()=>{});setTimeout(()=>process.exit(0),15000);process.stdout.write('up')"
  const start = async (code: string) => { const p = spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'ignore'] }); await new Promise((ok) => p.stdout!.once('data', ok)); return p }

  it('띄운 에이전트가 짧은 틈 안에 끝나지 않으면 강제로 끄고, 다른 프로세스는 건드리지 않는다', async () => {
    const deaf = ownChild(await start(DEAF)), kind = ownChild(await start("setInterval(()=>{},1000);process.stdout.write('up')")), other = await start(DEAF)
    try {
      await stopOwned(300)
      await vi.waitFor(() => expect([deaf.signalCode, kind.signalCode]).toEqual(['SIGKILL', 'SIGTERM']))
      expect([other.exitCode, other.signalCode]).toEqual([null, null])
      const at = Date.now()
      await stopOwned(5000) // 남은 것이 없으면 기다리지 않는다
      expect(Date.now() - at).toBeLessThan(1000)
    } finally { other.kill('SIGKILL') }
  })
  it('기한보다 서버가 먼저 끝나도 띄운 에이전트를 남기지 않는다', async () => {
    const mod = fileURLToPath(new URL('./childStop.ts', import.meta.url)), tsx = import.meta.resolve('tsx')
    const code = `import { spawn } from 'node:child_process'
const { ownChild, stopChildSurely } = await import(${JSON.stringify(mod)})
const p = ownChild(spawn(process.execPath, ['-e', ${JSON.stringify(DEAF)}], { stdio: ['ignore', 'pipe', 'ignore'] }))
p.stdout.once('data', () => { stopChildSurely(p); setTimeout(() => { console.log(p.pid); process.exit(0) }, 100) })`
    const r = spawnSync(process.execPath, ['--import', tsx, '--input-type=module', '-e', code], { encoding: 'utf8', timeout: 20_000 })
    const pid = Number(r.stdout.trim())
    expect(pid, r.stderr).toBeGreaterThan(0)
    await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(), { timeout: 3000 })
  }, 30_000)
})
