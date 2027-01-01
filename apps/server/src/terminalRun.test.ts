// 대화가 넣은 명령이 끝난 것을 알아본다 (1/1 피드백 13:38). 셸은 흉내다
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import os from 'node:os'
import { loadPty, openShell, TermLog } from './terminal.js'
import { RunWatch, shellWaits, type RunFor } from './terminalRun.js'
import { canPty } from './testEnv.js'

const RUN = { chat: 'c1', rid: 'p' }

const real = await canPty()

// 실제 셸로 본다. 셸과 이름이 같은 프로그램이 조용히 도는 동안(sh -c sleep)에도 끝난 것으로 읽지 않아야 한다
it.skipIf(process.platform === 'win32' || !real)('실제 셸에서 넣은 명령이 끝날 때까지 기다린다', async () => {
  const pty = await loadPty()
  if (typeof pty === 'string') throw new Error(pty)
  vi.stubEnv('SHELL', '/bin/sh')
  const { proc, shell } = openShell(pty, os.tmpdir(), { cols: 120, rows: 24 })
  vi.unstubAllEnvs()
  const log = new TermLog(), done: string[][] = []
  let heard = 0
  proc.onData((d) => { log.add(d); heard = Date.now() })
  const watch = new RunWatch({ log, heard: () => heard, waits: () => shellWaits(proc, shell), done: (_, lines) => { done.push(lines) }, dropped: () => {} })
  try {
    await expect.poll(() => heard, { timeout: 10_000 }).toBeGreaterThan(0)
    await new Promise((r) => { setTimeout(r, 300) })
    watch.put(RUN)
    const at = Date.now(), line = "sh -c 'sleep 3; echo end-$((40+2))'\r"
    watch.typed(line)
    proc.write(line)
    await expect.poll(() => done.length, { timeout: 15_000 }).toBe(1)
    expect(Date.now() - at).toBeGreaterThan(3_000)
    expect(done[0]!.join('\n')).toContain('end-42')
  } finally { watch.stop(); proc.kill() }
}, 30_000)

describe('넣은 명령의 끝 (RunWatch)', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  const make = (ssh = false) => {
    const log = new TermLog(), done: { run: RunFor; lines: string[] }[] = []
    const s = { waits: true, heard: 0, dropped: 0 }
    const out = (d: string) => { log.add(d); s.heard = Date.now() }
    const watch = new RunWatch({ log, heard: () => s.heard, ...(!ssh && { waits: async () => s.waits }), done: (run, lines) => { done.push({ run, lines }) }, dropped: () => { s.dropped++ } })
    out('~ % ')
    return { s, out, watch, done }
  }
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

  it('Enter 뒤 셸이 다시 쉬면 그 명령의 출력만 한 번 준다. 그 뒤 직접 친 명령은 보지 않는다', async () => {
    const { s, out, watch, done } = make()
    watch.put(RUN)
    watch.typed('git push')
    out('git push')
    await pass(10_000)
    expect(done).toEqual([]) // 아직 Enter 전
    watch.typed('\r')
    s.waits = false
    out('\r\nworking\r\n')
    await pass(120_000)
    expect(done).toEqual([]) // 조용해도 도는 중
    out('error: failed\r\n~ % ')
    s.waits = true
    await pass(10_000)
    expect(done).toEqual([{ run: RUN, lines: ['~ % git push', 'working', 'error: failed'] }])
    watch.typed('ls\r')
    out('ls\r\na.txt\r\n~ % ')
    await pass(10_000)
    expect(done).toHaveLength(1)
  })

  it('직접 친 명령만으로는 아무것도 주지 않고, 대화 없이 넣은 명령은 앞의 것을 잊게 한다', async () => {
    const { watch, done } = make()
    watch.typed('ls\r')
    watch.put(RUN)
    watch.put()
    watch.typed('\r')
    await pass(10_000)
    expect(done).toEqual([])
  })

  it('붙여 넣은 글 속의 줄 바꿈은 Enter가 아니고, Enter 전에 Ctrl-C로 지우면 잊는다', async () => {
    const { s, watch, done } = make()
    watch.put(RUN)
    watch.typed('\u001b[200~a\rb\u001b[201~')
    await pass(10_000)
    expect(done).toEqual([])
    watch.typed('\u0003')
    expect(s.dropped).toBe(1)
    watch.typed('ls\r')
    await pass(10_000)
    expect(done).toEqual([])
  })

  it('이어진 명령 사이에 셸이 잠깐 앞에 나온 것은 끝이 아니다', async () => {
    const { s, out, watch, done } = make()
    watch.put(RUN)
    watch.typed('a && b\r')
    s.waits = false
    await pass(2_400)
    s.waits = true
    await pass(200)
    s.waits = false
    await pass(5_000)
    expect(done).toEqual([])
    out('a && b\r\nok\r\n~ % ')
    s.waits = true
    await pass(5_000)
    expect(done).toHaveLength(1)
  })

  it('ssh로 들어간 셸은 명령 전의 프롬프트가 다시 나오면 끝난 것이다', async () => {
    const { out, watch, done } = make(true)
    watch.put(RUN)
    watch.typed('make\r')
    out('make\r\nbuilding\r\n')
    await pass(30_000)
    expect(done).toEqual([])
    out('built\r\n~ % ')
    await pass(10_000)
    expect(done).toEqual([{ run: RUN, lines: ['~ % make', 'building', 'built'] }])
  })

  it('앞의 줄이 버려져도 그 명령의 줄부터 준다', async () => {
    const log = new TermLog(3)
    log.add('1\n2\n3\n4\n5\n')
    const from = log.here()
    log.add('six\nseven\n')
    expect(log.since(from)).toEqual(['six', 'seven', ''])
    log.add('8\n9\n10\n')
    expect(log.since(from)).toEqual(['8', '9', '10', ''])
  })
})
