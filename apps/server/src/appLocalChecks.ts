/**
 * 앱 고치기 대화가 올리기 전에 작업 폴더에서 돌리는 빠른 검사 (app_submit, appWorktree.ts에서 나눔 12/25).
 * 떨어진 검사의 출력은 실패한 줄을 앞에 싣는다 (ciLog.ts)
 */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { failedFirst } from './ciLog.js'

const exec = promisify(execFile)

/** 올리기 전에 작업 폴더에서 돌리는 빠른 검사 (CI에서 떨어져 한 번 더 오가는 일을 줄인다, 11/20). 파일이 없는 저장소에서는 건너뛴다 */
export interface LocalCheck { name: string; needs: string; cmd: string; args: string[]; env?: Record<string, string> }
export const LOCAL_CHECKS: LocalCheck[] = [
  { name: 'type-check', needs: 'package.json', cmd: 'pnpm', args: ['type-check'] },
  { name: 'check-ports', needs: 'scripts/ci/check-ports.mjs', cmd: 'node', args: ['scripts/ci/check-ports.mjs'] },
  { name: 'check-about', needs: 'scripts/ci/check-about.mjs', cmd: 'node', args: ['scripts/ci/check-about.mjs'] },
  { name: 'check-ratchet', needs: 'scripts/ci/check-ratchet.mjs', cmd: 'node', args: ['scripts/ci/check-ratchet.mjs'] },
  { name: 'check-wording', needs: 'scripts/ci/check-wording.mjs', cmd: 'node', args: ['scripts/ci/check-wording.mjs'] },
]
export type CheckRun = (cmd: string, args: string[], cwd: string, env?: Record<string, string>) => Promise<unknown>
const runCheck: CheckRun = (cmd, args, cwd, env) => exec(cmd, args, { cwd, timeout: 5 * 60_000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', ...env } })

/** 통과한 검사가 남긴 알림 줄 ("※ "로 시작, 예: 소개 검사가 짚는 소개 절, 11/27) */
export const checkNotes = (out: unknown): string[] => {
  const stdout = out && typeof out === 'object' && 'stdout' in out ? out.stdout : undefined
  return typeof stdout === 'string' ? stdout.split('\n').filter((l) => l.startsWith('※ ')).map((l) => l.slice(2).trim()) : []
}

/**
 * 빠른 검사들을 돌려 떨어진 것의 출력 끝부분을 모은다 (모두 통과면 undefined). 명령이 없으면(ENOENT) 그 검사는 건너뛴다.
 * notes를 주면 통과한 검사의 알림 줄을 거기에 모은다 (막지 않고 에이전트에게 돌려줄 것)
 */
export async function localChecks(dir: string, run: CheckRun = runCheck, list: LocalCheck[] = LOCAL_CHECKS, notes?: string[]): Promise<string | undefined> {
  const failed: string[] = []
  for (const c of list) {
    if (!fs.existsSync(path.join(dir, c.needs))) continue
    try {
      const out = await run(c.cmd, c.args, dir, c.env)
      notes?.push(...checkNotes(out))
    } catch (e) {
      const { code, stdout, stderr, message } = Object.assign({ code: '', stdout: '', stderr: '', message: '' }, e)
      if (code === 'ENOENT') continue
      failed.push(`✗ ${[c.cmd, ...c.args].join(' ')}\n${failedFirst(`${stdout ?? ''}\n${stderr ?? ''}`.trim() || (message ?? ''), 4000)}`)
    }
  }
  return failed.length ? failed.join('\n\n') : undefined
}
