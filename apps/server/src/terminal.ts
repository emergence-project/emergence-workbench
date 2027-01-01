// 이 컴퓨터의 터미널 (오른쪽 사이드바 › 터미널). 사용자가 직접 치는 셸이라 에이전트 권한과 상관없다.
// node-pty는 플랫폼마다 미리 빌드한 부품(@lydell/node-pty-<플랫폼>-<arch>)을 쓴다. 없으면 터미널만 끄고 앱은 그대로 돈다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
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

/**
 * 다른 기기의 ssh 주소: 서버로 정한 기기면 그 Tailscale 주소, 아니면 Tailscale이 아는 그 기기의 주소(found, phone.ts tailnetHost).
 * 찾지 못했으면 이름으로 짐작한다: 서버와 같은 tailnet의 그 이름, 서버를 정하지 않았으면 같은 네트워크의 이름(.local). 주소로 쓸 수 없는 이름이면 null
 */
export function sshHost(name: string, server: { machine: string; url: string } | null, found: string | null = null): string | null {
  let host: string
  let at = ''
  try { at = server ? new URL(server.url).hostname : '' } catch { /* 주소가 아니다 */ }
  const tail = /^[^.]+\.(.+\.ts\.net)$/.exec(at)?.[1]
  if (server?.machine === name && at) host = at
  else host = found ?? `${name.replace(/\.local$/i, '').toLowerCase()}.${tail ?? 'local'}`
  // -로 시작하는 이름은 ssh의 옵션이 된다
  return /^[a-z0-9][a-z0-9.-]*$/i.test(host) ? host : null
}

/** ssh로 들어갈 곳. login = 그 기기가 알린 계정 이름, failed · denied = 닿지 못했을 때 · 로그인이 거절됐을 때의 안내 */
export type SshTarget = { host: string; login?: string; failed: string; denied: string }

/**
 * ssh를 돌리는 글 ($1 주소 · $2 그 기기의 계정 이름 · $3 닿지 못함 · $4 로그인 거절 · $5 임시 폴더).
 * 계정 이름은 사용자가 ~/.ssh/config에 그 주소의 User를 정했으면 그것을, 아니면(ssh가 이 컴퓨터의 이름을 쓰려 하면) 그 기기가 알린 이름을 쓴다.
 * 실패(255)의 까닭은 ssh의 오류 글에만 있어, 화면에 그대로 보이면서 파일에도 적어 둔다. 암호를 한 번 틀렸을 때의 글(Permission denied, please try again)은 거절로 보지 않는다.
 * 까닭을 읽을 수 있게 Enter를 기다린다. 이 컴퓨터의 셸로 돌아오지 않는다: 어느 컴퓨터인지 헷갈리지 않게
 */
const SSH_RUN = `
me=$(ssh -G -- "$1" 2>/dev/null | sed -n 's/^user //p')
if [ -z "$me" ] || [ "$me" = "$(id -un)" ]; then me=\${2:-$me}; fi
printf 'ssh %s\\n' "\${me:+$me@}$1"
mkfifo "$5/pipe" || exit 1
tee "$5/err" <"$5/pipe" &
tee=$!
ssh -o ServerAliveInterval=30 \${me:+-l "$me"} -- "$1" 2>"$5/pipe"
c=$?
if [ "$c" = 255 ]; then
  # 남은 오류 글을 다 적을 때까지. ssh가 뒤에 남긴 연결이 글 통로를 쥐고 있을 수 있어 끝까지 기다리지는 않는다
  for _ in 1 2 3 4 5; do kill -0 "$tee" 2>/dev/null || break; sleep 0.1; done
  if grep -q -e 'Permission denied (' -e 'Too many authentication failures' "$5/err"; then why=$4; else why=$3; fi
  printf '\\n%s\\n' "$why"
  read -r _
fi
exit "$c"`
/** 다른 기기에 ssh로 들어가는 터미널 하나. 로그인(열쇠 · 암호 · 처음 보는 기기 확인)은 ssh가 그 안에서 사용자에게 묻는다 */
export function openSsh(pty: PtyModule, to: SshTarget, size: { cols: number; rows: number }): { proc: IPty; shell: string } {
  // 다른 기기가 보낸 글이라 계정 이름으로 쓸 수 있는 것만 넘긴다
  const login = to.login && /^[a-z0-9_][a-z0-9_.-]*$/i.test(to.login) ? to.login : ''
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-ssh-'))
  const clean = () => fs.rmSync(dir, { recursive: true, force: true })
  try {
    const proc = pty.spawn('/bin/sh', ['-c', SSH_RUN, 'sh', to.host, login, to.failed, to.denied, dir], { name: 'xterm-256color', cwd: os.homedir(), cols: size.cols, rows: size.rows, env: shellEnv() })
    proc.onExit(clean)
    return { proc, shell: '/bin/sh' }
  } catch (e) { clean(); throw e }
}

/** 셸이 낸 출력 그대로(색 · 커서 글 포함)의 끝부분: 화면이 다시 이을 때 이것을 그려 전에 보던 것을 되살린다 */
export class TermBack {
  private data = ''
  constructor(private readonly max = 400_000) {}
  add(d: string): void {
    this.data += d
    // 넘칠 때마다 자르지 않게 두 배까지 두고, 제어 글 가운데가 잘리지 않게 줄이 바뀐 곳에서 자른다
    if (this.data.length > this.max * 2) this.data = this.cut()
  }
  private cut(): string {
    if (this.data.length <= this.max) return this.data
    const from = this.data.length - this.max
    const nl = this.data.indexOf('\n', from)
    return this.data.slice(nl < 0 ? from : nl + 1)
  }
  text(): string { return this.cut() }
}

/** 앞에서 도는 프로그램의 이름과, 그것이 셸이 아닌지. 로그인 셸은 이름 앞에 -가 붙는다 */
export function foreground(running: string | undefined, shell: string): { process: string; busy: boolean } {
  const base = (s: string) => s.split(/[\\/]/).pop()!.replace(/^-/, '')
  const process = base(running || shell) || base(shell)
  return { process, busy: process !== base(shell) }
}

/** 터미널 출력에서 지우는 제어 글 (색 · 커서 이동 · 창 제목): 에이전트는 글만 읽는다 */
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g
/** 제어 글을 뺀 출력 */
export const plainOutput = (d: string): string => d.replace(ANSI, '')

/** 터미널 하나의 최근 출력 (12/14 피드백 19:34 2단계 안 A): 에이전트가 묻지 않고 읽는다. 줄 수만 남기고 오래된 줄은 버린다 */
export class TermLog {
  private lines: string[] = ['']
  private cut = 0
  constructor(private readonly max = 500) {}
  add(data: string): void {
    const parts = plainOutput(data).split(/\r?\n/)
    // \r만 있는 줄(진행 표시)은 그 줄을 새로 쓴 것이라 마지막 \r 뒤만 남긴다
    const fix = (s: string) => s.slice(s.lastIndexOf('\r') + 1)
    this.lines[this.lines.length - 1] = fix((this.lines.at(-1) ?? '') + (parts[0] ?? ''))
    for (const p of parts.slice(1)) this.lines.push(fix(p))
    if (this.lines.length > this.max + 1) this.cut += this.lines.splice(0, this.lines.length - this.max - 1).length // 끝의 쓰는 중인 줄은 세지 않는다
  }
  /** 지금 쓰는 줄의 번호 (버린 줄까지 세어 바뀌지 않는다) */
  here(): number { return this.cut + this.lines.length - 1 }
  /** 그 번호의 줄부터 지금 쓰는 줄까지. 버린 줄은 없다 */
  since(line: number): string[] { return this.lines.slice(Math.max(0, line - this.cut)) }
  /** 끝에서 n줄 (빈 끝줄은 뺀다) */
  tail(n: number): string[] {
    const all = this.lines.at(-1) === '' ? this.lines.slice(0, -1) : this.lines
    return all.slice(-Math.max(1, n))
  }
}
