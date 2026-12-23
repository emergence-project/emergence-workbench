import type { ChildProcess } from 'node:child_process'

/**
 * 띄운 프로세스를 끈다. 띄우지 못했거나(명령이 없어 pid가 없음) 이미 끝났으면 아무것도 하지 않는다.
 * Node는 pid가 없는 ChildProcess의 kill()을 pid 0으로 보내, 서버 자신이 든 프로세스 묶음 전체를 끈다 (12/22 확인)
 */
export function stopChild(proc: ChildProcess): void {
  if (proc.pid === undefined || proc.exitCode !== null || proc.signalCode !== null) return
  proc.kill()
}
