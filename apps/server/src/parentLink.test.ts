// 내려받는 앱이 켠 서버는 앱과 함께 끝난다: 앱이 쥔 표준 입력이 닫히면 한 번 끝낸다 (12/16)
import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { exitOnSignal, exitWithParent } from './parentLink.js'

describe('앱과 함께 끝나기', () => {
  it('앱 쪽 파이프가 닫히면 한 번만 끝낸다', async () => {
    const pipe = new PassThrough()
    const stop = vi.fn()
    exitWithParent(pipe, stop)
    pipe.write('x')
    expect(stop).not.toHaveBeenCalled()
    pipe.end()
    await new Promise((r) => setTimeout(r, 10))
    pipe.destroy()
    await new Promise((r) => setTimeout(r, 10))
    expect(stop).toHaveBeenCalledTimes(1)
  })

  it('부모 프로세스가 종료 신호로 끝나면 자식도 끝난다', async () => {
    // 부모(앱 자리)가 자식(서버 자리)의 표준 입력 파이프를 쥐고, 종료 신호를 받으면 정리 없이 끝난다
    const link = fileURLToPath(new URL('./parentLink.ts', import.meta.url))
    const child = `import(${JSON.stringify(pathToFileURL(link).href)}).then((m) => m.exitWithParent(process.stdin, () => process.exit(0))); setInterval(() => {}, 1000)`
    const parent = `const c = require('node:child_process').spawn(process.execPath, ['--import', 'tsx', '-e', ${JSON.stringify(child)}], { stdio: ['pipe', 'ignore', 'inherit'] }); console.log(c.pid); setInterval(() => {}, 1000)`
    const p = spawn(process.execPath, ['-e', parent], { stdio: ['ignore', 'pipe', 'inherit'] })
    let pid = 0
    const alive = (): boolean => { try { process.kill(pid, 0); return true } catch { return false } }
    try {
      // 부모가 자식 번호를 못 쓰고 죽어도 기다림이 끝나게 한다 (안정성 검토 #28: 실패하면 시험이 멈췄다)
      pid = Number(await new Promise<string>((resolve, reject) => {
        p.stdout.once('data', (d: Buffer) => resolve(d.toString().trim()))
        p.once('exit', () => reject(new Error('부모가 자식 번호를 알리기 전에 끝남')))
      }))
      // 자식이 제대로 떠서 기다리는지 먼저 본다 (불러오다 실패해 먼저 끝나면 이 시험은 아무것도 증명하지 않는다)
      await new Promise((r) => setTimeout(r, 1500))
      expect(alive()).toBe(true)
      p.kill('SIGTERM')
      for (let i = 0; i < 50 && alive(); i++) await new Promise((r) => setTimeout(r, 100))
      expect(alive()).toBe(false)
    } finally {
      // 실패해도 남은 프로세스를 치운다
      if (p.exitCode === null) p.kill('SIGKILL')
      if (pid && alive()) process.kill(pid, 'SIGKILL')
    }
  })
})

describe('종료 신호로 끝나기 (안정성 검토 #10)', () => {
  it('신호가 여러 번 와도 한 번만 끝낸다', () => {
    const from = new EventEmitter(), stop = vi.fn()
    exitOnSignal(from, stop)
    expect(stop).not.toHaveBeenCalled()
    from.emit('SIGINT'); from.emit('SIGTERM'); from.emit('SIGINT')
    expect(stop).toHaveBeenCalledTimes(1)
  })
})
