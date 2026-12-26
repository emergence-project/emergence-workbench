import type { ChildProcess } from 'node:child_process'

/**
 * 띄운 프로세스를 끈다. 띄우지 못했거나(명령이 없어 pid가 없음) 이미 끝났으면 아무것도 하지 않는다.
 * Node는 pid가 없는 ChildProcess의 kill()을 pid 0으로 보내, 서버 자신이 든 프로세스 묶음 전체를 끈다 (12/22 확인)
 */
export function stopChild(proc: ChildProcess): void {
  if (ended(proc)) return
  proc.kill()
}
const ended = (proc: ChildProcess): boolean => proc.pid === undefined || proc.exitCode !== null || proc.signalCode !== null

/** 끄고, 종료 신호를 무시한 채 남아 있으면 afterMs 뒤에 강제로 끈다 */
export function stopChildSurely(proc: ChildProcess, afterMs = 4000): void {
  if (ended(proc)) return
  stopChild(proc)
  setTimeout(() => { if (!ended(proc)) proc.kill('SIGKILL') }, afterMs).unref()
}

/** 이 서버가 띄웠고 아직 도는 에이전트. 서버가 끝날 때(process.exit) 남아 있으면 강제로 끈다: 강제로 끄는 타이머는 서버와 함께 사라진다 */
const own = new Set<ChildProcess>()
const killOwn = (): void => { for (const p of own) if (!ended(p)) p.kill('SIGKILL') }
export function ownChild<P extends ChildProcess>(proc: P): P {
  if (!own.size) process.once('exit', killOwn)
  own.add(proc)
  const gone = (): void => { if (own.delete(proc) && !own.size) process.off('exit', killOwn) }
  proc.once('exit', gone)
  proc.once('error', () => { if (proc.pid === undefined) gone() })
  return proc
}

/** 서버가 닫히는 중: 띄운 에이전트에게 끝낼 짧은 틈(ms)을 준다. 다 끝났으면 바로, 아니면 강제로 끄고 돌아온다 */
export async function stopOwned(ms: number): Promise<void> {
  const left = [...own].filter((p) => !ended(p))
  if (!left.length) return
  for (const p of left) if (!p.killed) stopChild(p)
  let timer: NodeJS.Timeout | undefined
  await Promise.race([
    Promise.all(left.map((p) => new Promise<void>((ok) => p.once('exit', () => ok())))),
    new Promise<void>((ok) => { timer = setTimeout(ok, ms) }),
  ])
  clearTimeout(timer)
  killOwn()
}
