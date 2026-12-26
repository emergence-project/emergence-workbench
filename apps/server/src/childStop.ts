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
