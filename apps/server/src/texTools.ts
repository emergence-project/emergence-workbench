// TeX 찾기와 누락 꾸러미 설치 (설정 › LaTeX 「TeX」 절 · 서식을 만들거나 쓸 때 묻는 줄, 명세 84).
// 찾기: kpsewhich로 TeX 뿌리 · 빠진 클래스 · 패키지를, PATH로 프로그램을, tlmgr info로 설치된 꾸러미를 본다.
// 설치: 사용자가 묻는 줄에서 누를 때만, 그 서식(또는 오류 줄의 파일)의 누락만 tlmgr install (관리자 권한은 쓰지 않는다).
// TeX가 아예 없으면 TinyTeX 공식 설치 스크립트로 내 폴더(~/Library/TinyTeX)에 받는다.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { texFilesUsed, texPackageOf, templateTex, type LatexTemplate } from '@rw/core'
import type { TexInstallRequest, TexJob, TexPackages, TexStatus, TexUse } from '@rw/core/contract/tex'
import { tikzDocument } from './figures.js'
import { t } from './i18n.js'
import { onPath } from './routes/setup.js'
import { WorkbenchError } from './workbench.js'

/** TinyTeX 공식 설치 스크립트 (rstudio/tinytex). 받는 묶음은 rstudio/tinytex-releases의 TinyTeX-1 (12/12 darwin 약 67MB) */
export const TINYTEX_SCRIPT_URL = 'https://raw.githubusercontent.com/rstudio/tinytex/main/tools/install-bin-unix.sh'
const TIMEOUT_MS = 15 * 60 * 1000
const LOG_LINES = 400

export interface TexEnv {
  /** PATH (TinyTeX 경로는 더하기 전) */
  path: string
  home: string
  platform: NodeJS.Platform
}
export const processTexEnv = (): TexEnv => ({ path: process.env.PATH ?? process.env.Path ?? '', home: os.homedir(), platform: process.platform })

/** TinyTeX 폴더 (맥 ~/Library/TinyTeX, 리눅스 ~/.TinyTeX). 윈도우는 null (안내만) */
export function tinytexDir(env: Pick<TexEnv, 'home' | 'platform'>): string | null {
  if (env.platform === 'darwin') return path.join(env.home, 'Library', 'TinyTeX')
  if (env.platform === 'linux') return path.join(env.home, '.TinyTeX')
  return null
}

/** PATH에 TinyTeX의 bin/<기계> 폴더를 더한다 (이미 있으면 그대로). 설치판 서버의 PATH에는 TinyTeX가 없다 */
export function withTinyTex(env: TexEnv): string {
  const dir = tinytexDir(env)
  if (!dir) return env.path
  let bins: string[] = []
  try { bins = fs.readdirSync(path.join(dir, 'bin')).map((b) => path.join(dir, 'bin', b)).filter((b) => fs.statSync(b).isDirectory()) } catch { return env.path }
  const parts = env.path.split(path.delimiter).filter(Boolean)
  const add = bins.filter((b) => !parts.includes(b))
  return add.length ? [...parts, ...add].join(path.delimiter) : env.path
}

/** 서버의 PATH에 TinyTeX를 더한다 (시작할 때 · 찾을 때 · 설치한 뒤). 컴파일 · 계정 › TeX 줄도 이 PATH를 쓴다 */
export function addTinyTexToProcessPath(): void {
  const next = withTinyTex(processTexEnv())
  if (next !== (process.env.PATH ?? '')) process.env.PATH = next
}

/** 쓰는 곳마다 필요한 것을 정하는 재료 */
export interface TexUseSource {
  templates: LatexTemplate[]
  /** 서식의 스타일 파일(files:) 이름 → 글 (없으면 null) */
  readFile: (name: string) => string | null
  /** 연구노트 스타일(rw-research-note.sty)의 글 */
  noteStyle: string
}

/** 쓰는 곳 (빠진 것은 아직 모름) */
export type TexUseNeed = Omit<TexUse, 'missing' | 'packages'>

/** 쓰는 곳: 노트 PDF · 서식마다 · tikz 미리 보기 (빠진 것은 아직 비움) */
export function texUses(src: TexUseSource): TexUseNeed[] {
  const uses: TexUseNeed[] = [
    { key: 'note', label: t('노트 PDF', 'Note PDF'), files: texFilesUsed(src.noteStyle), programs: ['latexmk', 'xelatex'] },
  ]
  for (const tpl of src.templates) {
    const extra = (tpl.files ?? []).filter((f) => /\.(sty|cls)$/.test(f)).map(src.readFile).filter((x): x is string => x !== null)
    uses.push({ key: `template:${tpl.id}`, label: tpl.name, files: texFilesUsed([templateTex(tpl), ...extra].join('\n')), programs: [] })
  }
  // tikz 미리 보기는 standalone의 tikz 선택지로 tikz를 부른다 (figures.ts의 tikzDocument), latex 다음 dvisvgm
  uses.push({ key: 'tikz', label: t('tikz 미리 보기', 'TikZ preview'), files: [...new Set([...texFilesUsed(tikzDocument('')), 'tikz.sty'])].sort(), programs: ['latex', 'dvisvgm'] })
  return uses
}

interface RunResult { code: number | null; out: string; missingCommand: boolean }
/** 명령 하나를 돌려 출력을 모은다. 명령이 없으면 missingCommand */
function run(cmd: string, args: string[], PATH: string, onLine?: (line: string) => void, signal?: AbortSignal): Promise<RunResult> {
  return new Promise((resolve) => {
    let out = ''
    let rest = ''
    const feed = (chunk: Buffer) => {
      const s = chunk.toString('utf8')
      out += s
      if (!onLine) return
      rest += s
      const lines = rest.split(/\r?\n/)
      rest = lines.pop() ?? ''
      for (const l of lines) if (l.trim()) onLine(l)
    }
    let child
    try {
      child = spawn(cmd, args, { env: { ...process.env, PATH }, stdio: ['ignore', 'pipe', 'pipe'], signal })
    } catch {
      resolve({ code: null, out: '', missingCommand: true })
      return
    }
    child.stdout.on('data', feed)
    child.stderr.on('data', feed)
    child.on('error', (e: NodeJS.ErrnoException) => resolve({ code: null, out, missingCommand: e.code === 'ENOENT' }))
    child.on('close', (code) => {
      if (onLine && rest.trim()) onLine(rest)
      resolve({ code, out, missingCommand: false })
    })
  })
}

/** 뿌리 폴더로 배포판을 가른다 */
export function texDist(root: string, platform: NodeJS.Platform): NonNullable<TexStatus['dist']> {
  if (/tinytex/i.test(root)) return 'tinytex'
  if (/miktex/i.test(root)) return 'miktex'
  if (platform === 'darwin' && (root.startsWith('/usr/local/texlive') || root.startsWith('/Library/TeX'))) return 'mactex'
  return 'texlive'
}

/** 뿌리 폴더에 쓸 수 있는가 (tlmgr가 관리자 권한 없이 설치할 수 있는가) */
export function canWrite(dir: string): boolean {
  try { fs.accessSync(dir, fs.constants.W_OK); return true } catch { return false }
}

/** 지금 상태: 배포판 · 연도 · 쓰는 곳마다 빠진 것 · 설치 길 */
export async function texStatus(env: TexEnv, uses: TexUseNeed[], job: TexJob | null): Promise<TexStatus> {
  const PATH = withTinyTex(env)
  const rootRun = await run('kpsewhich', ['-var-value=SELFAUTOPARENT'], PATH)
  const found = !rootRun.missingCommand && rootRun.code === 0
  const root = found ? rootRun.out.trim().split('\n')[0]!.trim() || null : null
  const tlmgr = found && onPath('tlmgr', PATH, env.platform)
  let year: number | null = null
  if (tlmgr) {
    const v = await run('tlmgr', ['--version'], PATH)
    const m = /version (\d{4})/i.exec(v.out)
    year = m ? Number(m[1]) : null
  }
  const files = [...new Set(uses.flatMap((u) => u.files))]
  const have = new Set<string>()
  if (found && files.length) {
    // kpsewhich는 찾은 것만 한 줄씩 적는다 (하나라도 없으면 종료 코드가 0이 아니다)
    const r = await run('kpsewhich', files, PATH)
    for (const l of r.out.split('\n')) if (l.trim()) have.add(path.basename(l.trim()))
  }
  const programHave = (p: string) => onPath(p, PATH, env.platform)
  const withMissing: TexUse[] = uses.map((u) => {
    const missing = [...u.files.filter((f) => !have.has(f)), ...u.programs.filter((p) => !programHave(p))]
    return { ...u, missing, packages: [...new Set(missing.map(texPackageOf))].sort() }
  })
  const packages = [...new Set(withMissing.flatMap((u) => u.missing).map(texPackageOf))].sort()
  const install: TexStatus['install'] = !found ? (tinytexDir(env) ? 'tinytex' : 'manual')
    : !tlmgr ? 'manual'
    : root && canWrite(root) ? 'app' : 'admin'
  return {
    found,
    dist: root ? texDist(root, env.platform) : null,
    year,
    root,
    install,
    uses: withMissing,
    packages,
    job,
  }
}

/**
 * 설치된 꾸러미 목록 (설정 › LaTeX 「TeX」 절). `tlmgr info --only-installed --data name` 한 번.
 * 기계별 실행 파일 꾸러미(이름.기계)와 묶음(collection- · scheme-)은 뺀다. 꾸러미마다 그것을 쓰는 곳 이름을 붙인다.
 */
export async function texPackages(env: TexEnv, uses: TexUseNeed[]): Promise<TexPackages> {
  const PATH = withTinyTex(env)
  if (!onPath('tlmgr', PATH, env.platform)) return { available: false, packages: [] }
  const r = await run('tlmgr', ['info', '--only-installed', '--data', 'name'], PATH)
  if (r.code !== 0) return { available: false, packages: [] }
  const usedBy = new Map<string, string[]>()
  for (const u of uses) {
    for (const name of new Set([...u.files, ...u.programs].map(texPackageOf))) usedBy.set(name, [...(usedBy.get(name) ?? []), u.label])
  }
  const names = [...new Set(r.out.split('\n').map((l) => l.trim()).filter((l) => /^[\w-]+$/.test(l) && !/^(collection|scheme)-/.test(l)))].sort()
  return { available: true, packages: names.map((name) => ({ name, uses: usedBy.get(name) ?? [] })) }
}

/** 설치를 묻는 자리의 이름 (TexJob.target) */
export function texTarget(req: TexInstallRequest): string {
  return req.use ? `use:${req.use}` : req.files ? 'files' : 'tinytex'
}

/** tlmgr search --global --file /<파일> 의 답에서 꾸러미 이름 (그 파일을 실은 첫 꾸러미) */
export function packageFromSearch(out: string, file: string): string | null {
  let current: string | null = null
  for (const line of out.split('\n')) {
    const head = /^([\w.-]+):\s*$/.exec(line)
    if (head) { current = head[1]!; continue }
    if (current && /^\s+\S/.test(line) && path.basename(line.trim()) === file) return current
  }
  return null
}

export interface TexInstallerOptions {
  env: () => TexEnv
  /** 지금 쓰는 곳 (서식이 바뀌면 따라온다) */
  uses: () => TexUseNeed[]
  timeoutMs?: number
  /** TinyTeX 설치 스크립트를 내 컴퓨터의 파일로 (기본: 공식 주소에서 받는다. 테스트는 가짜 스크립트) */
  tinytexScript?: () => Promise<string>
  /** PATH가 바뀐 뒤 (TinyTeX를 받은 뒤): 서버가 process.env.PATH를 고친다 */
  onPathChange?: () => void
}

async function downloadTinyTexScript(): Promise<string> {
  const res = await fetch(TINYTEX_SCRIPT_URL)
  if (!res.ok) throw new Error(t(`TinyTeX 설치 스크립트를 받지 못했습니다 (${res.status})`, `Could not download the TinyTeX installer (${res.status})`))
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rw-tinytex-')), 'install-bin-unix.sh')
  fs.writeFileSync(file, await res.text())
  return file
}

/** 설치하는 일. 한 번에 하나만 돈다 */
export class TexInstaller {
  job: TexJob | null = null
  constructor(private readonly opts: TexInstallerOptions) {}

  get running(): boolean { return this.job?.state === 'running' }

  status(): Promise<TexStatus> { return texStatus(this.opts.env(), this.opts.uses(), this.job) }

  packages(): Promise<TexPackages> { return texPackages(this.opts.env(), this.opts.uses()) }

  /**
   * 설치를 시작하고 바로 돌려준다. 끝은 job으로 읽는다.
   * req.use = 그 쓰는 곳의 누락 전부, req.files = 오류 줄이 없다고 한 파일, 둘 다 없음 = TeX가 없을 때 TinyTeX만.
   */
  async start(req: TexInstallRequest = {}): Promise<TexJob> {
    if (this.running) throw new WorkbenchError(409, t('이미 설치하는 중입니다', 'An install is already running'))
    const before = await this.status()
    if (before.install === 'admin') throw new WorkbenchError(400, t('이 TeX는 관리자 권한으로 설치합니다. 화면의 명령을 터미널에 붙이세요', 'This TeX needs admin rights. Paste the command shown into Terminal'))
    if (before.install === 'manual') throw new WorkbenchError(400, t('앱이 이 TeX에 설치하지 못합니다 (tlmgr 없음)', 'The app cannot install into this TeX (no tlmgr)'))
    if (!before.found && (req.use || req.files)) throw new WorkbenchError(400, t('TeX가 없습니다. 설정 › 문서에서 TinyTeX를 먼저 설치하세요', 'No TeX found. Install TinyTeX in Settings › Documents first'))
    let packages: string[] = []
    if (req.use) {
      const use = before.uses.find((u) => u.key === req.use)
      if (!use) throw new WorkbenchError(404, t(`쓰는 곳을 찾지 못했습니다: ${req.use}`, `No such use: ${req.use}`))
      packages = use.packages
    } else if (req.files) {
      packages = [...new Set(req.files.map(texPackageOf))].sort()
    } else if (before.found) {
      throw new WorkbenchError(400, t('무엇을 설치할지 정하지 않았습니다', 'Nothing chosen to install'))
    }
    if (before.found && !packages.length) throw new WorkbenchError(400, t('누락된 것이 없습니다', 'Nothing is missing'))
    const job: TexJob = {
      target: texTarget(req), state: 'running', stage: before.found ? 'install' : 'tinytex', done: 0, total: 0, packages,
      log: [], message: null, startedAt: new Date().toISOString(), endedAt: null,
    }
    this.job = job
    void this.work(job, before, req).catch((e: Error) => this.finish(job, 'failed', e.message))
    return job
  }

  /** 설치한 뒤 그 자리에 아직 없는 꾸러미 수 */
  private async left(req: TexInstallRequest): Promise<number> {
    if (req.files) {
      const r = await run('kpsewhich', req.files, withTinyTex(this.opts.env()))
      const have = new Set(r.out.split('\n').map((l) => path.basename(l.trim())).filter(Boolean))
      return new Set(req.files.filter((f) => !have.has(f)).map(texPackageOf)).size
    }
    const now = await this.status()
    return req.use ? now.uses.find((u) => u.key === req.use)?.packages.length ?? 0 : 0
  }

  private log(job: TexJob, line: string): void {
    job.log.push(line)
    if (job.log.length > LOG_LINES) job.log.splice(0, job.log.length - LOG_LINES)
  }

  private finish(job: TexJob, state: 'done' | 'failed', message: string): void {
    if (job.state !== 'running') return
    job.state = state
    job.message = message
    job.endedAt = new Date().toISOString()
  }

  private async work(job: TexJob, before: TexStatus, req: TexInstallRequest): Promise<void> {
    const started = Date.now()
    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), this.opts.timeoutMs ?? TIMEOUT_MS)
    const PATH = () => withTinyTex(this.opts.env())
    const onLine = (l: string) => this.log(job, l)
    try {
      if (!before.found) {
        const env = this.opts.env()
        const dir = tinytexDir(env)
        // 공식 스크립트는 TinyTeX 폴더를 지우고 새로 푼다: 폴더가 이미 있으면(망가진 TinyTeX 등) 사용자가 정하게 멈춘다
        if (!dir || fs.existsSync(dir)) return this.finish(job, 'failed', t(`TinyTeX 폴더가 이미 있지만 TeX를 찾지 못했습니다 (${dir}). 폴더를 확인한 뒤 다시 시도하세요`, `A TinyTeX folder already exists but TeX was not found (${dir}). Check the folder and try again`))
        const script = await (this.opts.tinytexScript ?? downloadTinyTexScript)()
        // 공식 스크립트는 첫 인자를 「받은 묶음을 옮길 폴더」로 읽는다: 빈 값이면 묶음을 지운다 (12/12 Mac 확인: 첫 인자가 --no-path면 mv가 실패해 멈췄다).
        // --no-path: PATH를 고치려고 sudo를 부르지 않는다 (서버가 PATH에 더한다)
        const r = await run('/bin/sh', [script, '', '--no-path'], env.path, onLine, abort.signal)
        if (abort.signal.aborted) return this.finish(job, 'failed', timeoutMessage(0, null))
        if (r.code !== 0) return this.finish(job, 'failed', t(`TinyTeX를 설치하지 못했습니다: ${lastError(job.log)}`, `Could not install TinyTeX: ${lastError(job.log)}`))
        this.opts.onPathChange?.()
        const now = await this.status()
        if (!now.found) return this.finish(job, 'failed', t('TinyTeX를 받았지만 TeX를 찾지 못했습니다', 'TinyTeX was downloaded but TeX was not found'))
        // 서식에 필요한 꾸러미는 그 서식을 쓸 때 묻는다 (12/12 고친 시안)
        return this.finish(job, 'done', t(`TinyTeX를 설치했습니다 (${took(started)}). 서식에 필요한 패키지는 그 서식을 쓸 때 묻습니다.`, `Installed TinyTeX (${took(started)}). Packages a template needs are offered when you use it.`))
      }
      job.stage = 'install'
      const progress = (l: string) => {
        onLine(l)
        const m = /^\[(\d+)\/(\d+)/.exec(l)
        if (m) { job.done = Number(m[1]); job.total = Number(m[2]) }
      }
      let pkgs = job.packages
      let selfUpdated = false
      let searched = false
      for (;;) {
        const r = await run('tlmgr', ['install', ...pkgs], PATH(), progress, abort.signal)
        if (abort.signal.aborted) break
        if (r.code === 0) break
        if (/tlmgr itself needs to be updated/i.test(r.out) && !selfUpdated) {
          selfUpdated = true
          job.stage = 'self-update'
          const u = await run('tlmgr', ['update', '--self'], PATH(), onLine, abort.signal)
          if (abort.signal.aborted) break
          if (u.code !== 0) return this.finish(job, 'failed', t(`tlmgr를 업데이트하지 못했습니다: ${lastError(job.log)}`, `Could not update tlmgr: ${lastError(job.log)}`))
          job.stage = 'install'
          continue
        }
        const old = /older than remote repository \((\d{4})\)/i.exec(r.out) ?? /remote repository is newer/i.exec(r.out)
        if (old) {
          const local = before.year
          return this.finish(job, 'failed', t(
            `설치하지 못했습니다. 이 TeX는 ${local ?? '예전'}년 판이고 받는 곳은 ${old[1] ?? '새'}년 판이라 tlmgr가 설치를 거절했습니다. TeX(TinyTeX)를 새 판으로 다시 설치해야 합니다.`,
            `Could not install. This TeX is the ${local ?? 'older'} release and the repository is ${old[1] ?? 'newer'}, so tlmgr refused. Reinstall TeX (TinyTeX) at the new release.`))
        }
        // 표에 없어 파일 이름으로 고른 꾸러미가 받는 곳에 없으면, 파일로 꾸러미를 찾아 한 번 다시 한다
        const absent = [...r.out.matchAll(/package (\S+) not present in (?:the )?repository/gi)].map((m) => m[1]!)
        if (absent.length && !searched) {
          searched = true
          const missingFiles = req.files ?? before.uses.flatMap((u) => u.missing)
          const swap = new Map<string, string>()
          for (const name of absent) {
            const file = missingFiles.find((f) => texPackageOf(f) === name && /\.(sty|cls)$/.test(f))
            if (!file) continue
            const s = await run('tlmgr', ['search', '--global', '--file', `/${file}`], PATH(), undefined, abort.signal)
            const found = packageFromSearch(s.out, file)
            if (found) swap.set(name, found)
          }
          if (swap.size) {
            pkgs = [...new Set(pkgs.map((p) => swap.get(p) ?? p))]
            job.packages = pkgs
            continue
          }
        }
        break
      }
      job.stage = 'check'
      const left = await this.left(req)
      const installed = Math.max(0, job.packages.length - left)
      if (abort.signal.aborted) return this.finish(job, 'failed', timeoutMessage(installed, left))
      if (!left) return this.finish(job, 'done', t(`${installed}개를 설치했습니다 (${took(started)}).`, `Installed ${installed} (${took(started)}).`))
      return this.finish(job, 'failed', t(
        `${installed}개를 설치하고 멈췄습니다: ${lastError(job.log)}. 남은 ${left}개는 다시 누르면 이어서 설치합니다.`,
        `Installed ${installed} and stopped: ${lastError(job.log)}. Press again to install the remaining ${left}.`))
    } finally {
      clearTimeout(timer)
    }
  }
}

function timeoutMessage(installed: number, left: number | null): string {
  return left === null
    ? t('15분이 넘어 멈췄습니다.', 'Stopped after 15 minutes.')
    : t(`15분이 넘어 멈췄습니다. ${installed}개를 설치했고 ${left}개가 남았습니다. 다시 누르면 이어서 설치합니다.`, `Stopped after 15 minutes. Installed ${installed}, ${left} left. Press again to continue.`)
}

/** 로그에서 마지막 오류 줄 (없으면 마지막 줄) */
function lastError(log: string[]): string {
  const err = [...log].reverse().find((l) => /error|fail|cannot|could not|not present|unable/i.test(l))
  return (err ?? log[log.length - 1] ?? t('이유를 알 수 없음', 'unknown reason')).trim().slice(0, 300)
}

function took(started: number): string {
  const s = Math.round((Date.now() - started) / 1000)
  return s < 60 ? t(`${s}초`, `${s}s`) : t(`${Math.floor(s / 60)}분 ${s % 60}초`, `${Math.floor(s / 60)}m ${s % 60}s`)
}
