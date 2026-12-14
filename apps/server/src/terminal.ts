// 이 컴퓨터의 터미널 (오른쪽 사이드바 › 터미널). 사용자가 직접 치는 셸이라 에이전트 권한과 상관없다.
// node-pty는 플랫폼마다 미리 빌드한 부품(@lydell/node-pty-<플랫폼>-<arch>)을 쓴다. 없으면 터미널만 끄고 앱은 그대로 돈다
import fs from 'node:fs'
import os from 'node:os'
import type { IPty } from '@lydell/node-pty'
import { APP_RID, CENTRAL_RID } from '@rw/core/contract/agentChats'

export type PtyModule = Pick<typeof import('@lydell/node-pty'), 'spawn'>

/** 오류의 글 */
export const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e))

let loading: Promise<PtyModule | string> | undefined
/** node-pty를 처음 쓸 때 한 번 읽는다. 못 읽으면 그 까닭 */
export function loadPty(): Promise<PtyModule | string> {
  loading ??= import('@lydell/node-pty').then((m): PtyModule => ({ spawn: m.spawn }), messageOf)
  return loading
}

/** 사용자의 셸. 맥 · 리눅스는 로그인 셸(-l)로 열어 PATH 등 평소 설정을 읽는다 (Finder에서 연 앱은 PATH가 짧다) */
export function shellOf(env: NodeJS.ProcessEnv = process.env, platform = process.platform): { file: string; args: string[] } {
  if (platform === 'win32') return { file: 'powershell.exe', args: ['-NoLogo'] }
  return { file: env.SHELL || (platform === 'darwin' ? '/bin/zsh' : '/bin/sh'), args: ['-l'] }
}

/** 셸에 넘기는 환경: 앱 서버의 것(RW_로 시작: 앱 열쇠 등)은 뺀다 */
export function shellEnv(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(env)) if (v !== undefined && !k.startsWith('RW_')) out[k] = v
  return { ...out, TERM: 'xterm-256color', COLORTERM: 'truecolor' }
}

/** 보고 있는 것의 폴더: 중앙(_central) · 앱 고치기(_app)는 작업 폴더나 앱 저장소(appRoot = workFolder.ts startRoot, 내려받은 앱 · 예제 모드는 없음), 연구 · 지식 라이브러리는 그 저장소. 모르면 null (홈에서 연다) */
export function folderFor(rid: string | undefined, where: { appRoot?: string; repoPath(rid: string): string }): string | null {
  if (!rid) return null
  if (rid === CENTRAL_RID || rid === APP_RID) return where.appRoot ?? null
  try { return where.repoPath(rid) } catch { return null }
}

/** 시작 폴더: 있는 폴더면 그곳, 아니면 홈 */
export function startDir(dir: string | null): string {
  try { if (dir && fs.statSync(dir).isDirectory()) return dir } catch { /* 없는 폴더 */ }
  return os.homedir()
}

/** 셸 하나를 연다 */
export function openShell(pty: PtyModule, cwd: string, size: { cols: number; rows: number }): { proc: IPty; shell: string } {
  const sh = shellOf()
  return { proc: pty.spawn(sh.file, sh.args, { name: 'xterm-256color', cwd, cols: size.cols, rows: size.rows, env: shellEnv() }), shell: sh.file }
}

/** 터미널 출력에서 지우는 제어 글 (색 · 커서 이동 · 창 제목): 에이전트는 글만 읽는다 */
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g

/** 터미널 하나의 최근 출력 (12/14 피드백 19:34 2단계 안 A): 에이전트가 묻지 않고 읽는다. 줄 수만 남기고 오래된 줄은 버린다 */
export class TermLog {
  private lines: string[] = ['']
  constructor(private readonly max = 500) {}
  add(data: string): void {
    const parts = data.replace(ANSI, '').split(/\r?\n/)
    // \r만 있는 줄(진행 표시)은 그 줄을 새로 쓴 것이라 마지막 \r 뒤만 남긴다
    const fix = (s: string) => s.slice(s.lastIndexOf('\r') + 1)
    this.lines[this.lines.length - 1] = fix((this.lines.at(-1) ?? '') + (parts[0] ?? ''))
    for (const p of parts.slice(1)) this.lines.push(fix(p))
    if (this.lines.length > this.max + 1) this.lines.splice(0, this.lines.length - this.max - 1) // 끝의 쓰는 중인 줄은 세지 않는다
  }
  /** 끝에서 n줄 (빈 끝줄은 뺀다) */
  tail(n: number): string[] {
    const all = this.lines.at(-1) === '' ? this.lines.slice(0, -1) : this.lines
    return all.slice(-Math.max(1, n))
  }
}
