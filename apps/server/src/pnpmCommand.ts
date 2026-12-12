import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { t } from './i18n.js'

/**
 * 앱이 스스로 부르는 pnpm(업데이트 빌드, 앱 작업 폴더 설치 · 검사)을 찾는다 (12/12 맥 미니: 「spawn pnpm ENOENT」로 업데이트 빌드 실패).
 * 서비스(launchd)나 창 앱이 켠 서버의 PATH는 사용자 셸의 PATH보다 짧다. 그래서 GUI 앱들이 흔히 하듯
 * (VS Code의 셸 환경 읽기, fix-path) 로그인 셸에서 PATH를 한 번 읽어 와 뒤에 붙이고, 그래도 없으면 Node 옆 폴더와 흔한 설치 자리를 본다.
 * pnpm이 끝내 없으면 Node 22에 들어 있는 corepack으로 package.json의 packageManager(pnpm 버전)를 그대로 부른다.
 */

/** 셸 설정이 찍는 다른 출력과 섞이지 않게 PATH 앞뒤에 붙이는 표시 */
const MARK = '__RW_LOGIN_PATH__'

export type ShellRun = (shell: string, args: string[], env: NodeJS.ProcessEnv) => Promise<string>

const runShell: ShellRun = (shell, args, env) => new Promise((resolve, reject) => {
  const child = execFile(shell, args, { timeout: 8000, env, maxBuffer: 1024 * 1024 }, (e, stdout) => (e ? reject(e) : resolve(String(stdout))))
  child.stdin?.end()
})

let cached: Promise<string[]> | undefined

/** 로그인 셸(-il)이 쓰는 PATH. 윈도우이거나 읽지 못하면 빈 목록. 서버가 도는 동안 한 번만 읽는다 */
export function loginShellPath(run: ShellRun = runShell, env: NodeJS.ProcessEnv = process.env, platform = process.platform): Promise<string[]> {
  if (platform === 'win32') return Promise.resolve([])
  if (run === runShell && cached) return cached
  const shell = env.SHELL && path.isAbsolute(env.SHELL) ? env.SHELL : platform === 'darwin' ? '/bin/zsh' : '/bin/sh'
  // oh-my-zsh 등이 셸을 켤 때 묻거나 업데이트하지 않게 한다 (VS Code도 같은 값을 준다)
  const shellEnv = { ...env, DISABLE_AUTO_UPDATE: 'true', ZSH_TMUX_AUTOSTARTED: 'true', ZSH_TMUX_AUTOSTART: 'false' }
  const p = run(shell, ['-ilc', `printf '%s%s%s' '${MARK}' "$PATH" '${MARK}'`], shellEnv)
    .then((out) => {
      const m = out.split(MARK)
      return m.length >= 3 ? m[m.length - 2]!.split(':').filter((d) => d && path.isAbsolute(d)) : []
    })
    .catch(() => [])
  if (run === runShell) cached = p
  return p
}

/** 시험용: 읽어 둔 로그인 셸 PATH를 지운다 */
export const forgetLoginShellPath = () => { cached = undefined }

const isExe = (f: string) => {
  try { return fs.statSync(f).isFile() && (fs.accessSync(f, fs.constants.X_OK), true) } catch { return false }
}

/** pnpm을 찾아볼 폴더 차례: 지금 PATH → 이 서버를 돌리는 Node 옆 → 로그인 셸 PATH → pnpm · Homebrew Node 22의 흔한 자리 */
export function pnpmDirs(env: NodeJS.ProcessEnv, login: string[], execPath = process.execPath, home = os.homedir()): string[] {
  const dirs = [
    ...(env.PATH ?? '').split(path.delimiter),
    path.dirname(execPath),
    ...login,
    ...(env.PNPM_HOME ? [env.PNPM_HOME] : []),
    path.join(home, 'Library/pnpm'),
    path.join(home, '.local/share/pnpm'),
    '/opt/homebrew/opt/node@22/bin',
    '/usr/local/opt/node@22/bin',
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ]
  return [...new Set(dirs.filter((d) => d && path.isAbsolute(d)))]
}

export interface PnpmCommand {
  /** 실행할 파일 (pnpm 또는 corepack의 전체 경로) */
  cmd: string
  /** pnpm 인자 앞에 붙일 것 (corepack이면 ['pnpm']) */
  pre: string[]
  /** 찾은 폴더들을 PATH에 넣은 환경: pnpm이 부르는 node · vite도 같은 PATH로 찾는다 */
  env: NodeJS.ProcessEnv
}

export class PnpmNotFound extends Error {
  constructor(public readonly searched: string[]) {
    super(t(`pnpm을 찾지 못했습니다. 찾아본 곳: ${searched.join(', ')}`, `pnpm was not found. Searched: ${searched.join(', ')}`))
  }
}

/** pnpm을 찾는다. 없으면 corepack, 그것도 없으면 찾아본 폴더를 담은 PnpmNotFound */
export async function pnpmCommand(env: NodeJS.ProcessEnv = process.env, opts: { login?: () => Promise<string[]>; execPath?: string; home?: string; exe?: (f: string) => boolean } = {}): Promise<PnpmCommand> {
  // 윈도우는 pnpm.cmd라 이 찾기가 맞지 않는다: 예전처럼 이름으로 부른다 (소스 업데이트는 맥에서만 쓴다)
  if (process.platform === 'win32') return { cmd: 'pnpm', pre: [], env }
  const exe = opts.exe ?? isExe
  const execPath = opts.execPath ?? process.execPath
  const home = opts.home ?? os.homedir()
  const near = (login: string[]) => pnpmDirs(env, login, execPath, home)
  const withDirs = (dirs: string[]): NodeJS.ProcessEnv => ({ ...env, PATH: dirs.join(path.delimiter), COREPACK_ENABLE_DOWNLOAD_PROMPT: '0' })
  const pick = (dirs: string[]): PnpmCommand | undefined => {
    for (const d of dirs) if (exe(path.join(d, 'pnpm'))) return { cmd: path.join(d, 'pnpm'), pre: [], env: withDirs(dirs) }
    for (const d of dirs) if (exe(path.join(d, 'corepack'))) return { cmd: path.join(d, 'corepack'), pre: ['pnpm'], env: withDirs(dirs) }
    return undefined
  }
  // 로그인 셸은 몇 초 걸릴 수 있어, 지금 PATH · Node 옆 · 흔한 자리에 pnpm이 있으면 읽지 않는다
  const quick = near([])
  for (const d of quick) if (exe(path.join(d, 'pnpm'))) return { cmd: path.join(d, 'pnpm'), pre: [], env: withDirs(quick) }
  const all = near(await (opts.login ?? (() => loginShellPath(undefined, env)))())
  const found = pick(all)
  if (found) return found
  throw new PnpmNotFound(all)
}
