/**
 * 앱 고치기 대화의 작업 폴더와 PR (2단계, 2026-10-21 사용자 결정 "앱 안 대화", 10/22 "권한 넓히기").
 * - 대화마다 앱 저장소에서 떼어 낸 clone을 따로 둔다 (appClone.ts, 12/22. 전에는 worktree). 실사용 앱이 도는 폴더와 사용자가 고치던 파일은 건드리지 않는다.
 * - 에이전트는 작업 폴더에서 명령(시험 · 형식 검사 · 화면 그림)을 돌린다(10/22 사용자 결정 "권한 넓히기").
 *   올리기 · PR 열기 · CI 결과 받기 · 합치기는 여기의 정해 둔 코드가 한다. 대화마다 자기 브랜치 · PR이라 다른 PR이 열려 있어도 올린다.
 * 작업 폴더는 끝난 대화(PR을 합쳤거나 보관한 것)에서 잃을 것이 없을 때 저절로 치우고(tidy, appWorktreeTidy.ts, 11/25), 대화를 지우면 고치던 것이 있어도 치운다.
 * 올리지 않은 커밋은 앱 저장소의 브랜치로 남긴다. 시안(mockups/)은 치울 때 앱 설정 폴더에 남긴다.
 */
import { execFile, execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { dropClone, handOver, isClone, makeClone, REWOUND, sweepHalves } from './appClone.js'
import { clean, keepMockups, keptMockups, pushed, restoreMockups, type Gh } from './appWorktreeTidy.js'
import { git, GIT_TIMEOUT } from './git.js'
import { HIGH_RISK_AREAS, mergeGuard, prRisk, type MergeRisk, type RiskArea } from './highRisk.js'
import { t } from './i18n.js'
import { withRepoLock } from './repoLock.js'
import type { OtherAppEntry, Warn } from './otherAppsConfig.js'
import { WorkbenchError } from './workbench.js'

const exec = promisify(execFile)

/** notes = 올리기 전 검사가 막지 않고 알린 것 (예: 살펴볼 소개 절) */
export interface AppPr { number: number; url: string; created: boolean; notes?: string[] }
export interface AppCheck { name: string; state: string; link?: string }
export interface AppChecks { pr?: number; checks: AppCheck[]; done: boolean; ok: boolean; log?: string }
/** 작업 폴더에서 main 갈래 이후 바뀐 파일 하나 (올린 것 · 올리지 않은 것 · 새 파일 모두). patch = 그 파일의 git diff (줄임) */
export interface FileDiff { file: string; added: number; removed: number; patch: string }
/** 작업 폴더 한 때의 모습 (되돌리기): 그때 파일 전부의 git tree와 HEAD */
export interface Snap { tree: string; head: string }

/**
 * 대화가 PR을 올렸다: 앞 PR을 합친 대화가 이어서 올렸으면 새 PR이므로 합침 · 반영됨 · 지난 CI 기억 · 보관 표시를 지운다 (11/26).
 * 전에는 「합침」이 남아 열린 PR이 있는 대화를 끝난 것으로 보았다 (app_merge가 "이미 합쳤습니다", 고친 파일을 잡지 않음, 저절로 보관)
 */
export function newPrRound(c: { merged?: string; shipped?: boolean; ciSeen?: string; ciRetries?: number; closed?: boolean }): void {
  if (!c.merged) return
  delete c.merged; delete c.shipped; delete c.ciSeen; delete c.ciRetries; delete c.closed
}

export interface AppWork {
  /** 고치는 앱 (안내 · 화면의 이름). 없으면 이 앱 */
  profile?: AppProfile
  /** 대화 하나의 작업 폴더와 브랜치 (이미 있으면 그대로). origin/main에서 새로 연다 */
  prepare(id: string): Promise<{ dir: string; branch: string }>
  /** 대화를 지울 때: 작업 폴더를 고치던 것이 있어도 치우고 남겨 둔 시안도 지운다. 브랜치는 커밋이 모두 main이나 끝난 PR에 있을 때만 지운다 */
  dispose(dir: string, branch?: string): Promise<void>
  /**
   * 끝난 대화의 작업 폴더 치우기 (11/25): 올리지 않은 고침이 없고 커밋이 모두 main이나 끝난 PR에 있을 때만, 시안을 남기고 폴더와 브랜치를 지운다.
   * still = 지우기 바로 앞에 한 번 더 묻는다 (확인하는 사이 대화가 다시 시작했으면 두려고). 치웠으면 true
   */
  tidy?(dir: string, branch: string, still?: () => boolean): Promise<boolean>
  /** 바뀐 것을 모두 커밋해 브랜치를 올리고, PR이 없으면 연다 */
  submit(dir: string, branch: string, o: { title: string; body: string }): Promise<AppPr>
  /** 그 브랜치 PR의 CI. 실패한 것이 있으면 실패 기록 끝부분 */
  checks(dir: string, branch: string): Promise<AppChecks>
  /**
   * 그 브랜치의 PR을 합친다 (squash, 제목 "<PR 제목> (#n)"). 합친 커밋을 돌려준다.
   * 고위험 영역을 고친 PR은 riskOk(사용자가 허락 카드에서 허락한 끝 커밋)가 지금 끝 커밋일 때만 합친다 (12/1, highRisk.ts mergeGuard): 합치는 모든 길이 여기를 지난다
   */
  merge(dir: string, branch: string, o?: { riskOk?: string }): Promise<{ number: number; sha: string }>
  /** 그 브랜치의 열린 PR이 사용자 승인이 있어야 합쳐지는 고위험 PR이면 그 까닭 (PR이 없거나 고위험이 아니면 없음). 묻는 카드와 알림이 쓴다 */
  risk?(dir: string, branch: string): Promise<MergeRisk | undefined>
  /** 그 브랜치의 PR이 main과 부딪혀 합칠 수 없는지 (모르면 false) */
  conflicted?(dir: string, branch: string): Promise<boolean>
  /** 그 브랜치의 PR을 누가(사용자 · 다른 대화) 이미 합쳤으면 그 번호와 합친 커밋 (중앙이 하위 대화를 닫으려고). 아니면 없음 */
  /** number: 그 대화가 지금 연 PR. 같은 브랜치로 PR을 다시 열면(합친 뒤 다시 맡긴 대화) 옛 합쳐진 PR이 먼저 나오므로 번호로 가린다 */
  prMerged?(dir: string, branch: string, number?: number): Promise<{ number: number; sha: string } | undefined>
  /** 그 브랜치의 마지막 CI가 찍은 화면 그림 하나 (산출물 shots의 <name>.png). 없으면 null */
  shot(dir: string, branch: string, name: string): Promise<Buffer | null>
  /** 개인 저장소 사본의 폴더 (피드백 대화가 공개용 자리를 묻지 않고 읽는다, personalReadable). 12/4 D3 전에는 그 안의 개인 규칙 파일이었다 */
  personal?: string
  /** 작업 폴더에서 바뀐 파일 (명령으로 고친 것도 대화에 보이려고) */
  diff?(dir: string): Promise<FileDiff[]>
  /** 작업 폴더의 지금 모습을 찍어 둔다 (무시하는 파일은 빼고 새 파일은 넣는다) */
  snapshot?(dir: string): Promise<Snap>
  /** 찍어 둔 모습으로 파일과 브랜치를 되돌린다 (되돌리기 전의 모습은 refs/rewound에 남긴다). 바뀐 파일 수를 돌려준다 */
  restore?(dir: string, snap: Snap): Promise<number>
}

/** 대화 id에서 브랜치 이름 (claude/app-<뒤 8자>) */
export const appBranch = (id: string) => `claude/app-${id.replace(/[^\w-]/g, '').slice(-8)}`

/** gh를 정해 둔 인자로만 부른다 (셸 없이) */
async function gh(dir: string, args: string[]): Promise<string> {
  const r = await exec('gh', args, { cwd: dir, timeout: GIT_TIMEOUT.remote, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' } })
  return r.stdout
}

/** CI 기록에서 보일 끝부분 (에이전트가 읽기에 충분하게, 너무 길지 않게) */
const tail = (s: string, n = 12000) => (s.length > n ? s.slice(-n) : s)

/** 올리기 전에 작업 폴더에서 돌리는 빠른 검사 (CI에서 떨어져 한 번 더 오가는 일을 줄인다, 11/20). 파일이 없는 저장소에서는 건너뛴다 */
export interface LocalCheck { name: string; needs: string; cmd: string; args: string[]; env?: Record<string, string> }
export const LOCAL_CHECKS: LocalCheck[] = [
  { name: 'type-check', needs: 'package.json', cmd: 'pnpm', args: ['type-check'] },
  { name: 'check-ports', needs: 'scripts/ci/check-ports.mjs', cmd: 'node', args: ['scripts/ci/check-ports.mjs'] },
  { name: 'check-about', needs: 'scripts/ci/check-about.mjs', cmd: 'node', args: ['scripts/ci/check-about.mjs'] },
  { name: 'check-ratchet', needs: 'scripts/ci/check-ratchet.mjs', cmd: 'node', args: ['scripts/ci/check-ratchet.mjs'] },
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
      failed.push(`✗ ${[c.cmd, ...c.args].join(' ')}\n${tail(`${stdout ?? ''}\n${stderr ?? ''}`.trim() || (message ?? ''), 4000)}`)
    }
  }
  return failed.length ? failed.join('\n\n') : undefined
}

/**
 * 앱 고치기 대화가 고칠 앱 (11/20 사용자 "퀀텀캐드에도"): 이 앱 말고도, 이 앱 저장소 옆 폴더에 받아 둔 앱을 같은 길로 고친다.
 * 작업 폴더 · 올리기 · CI · 합치기는 같고, 올리기 전 검사 · 안내 · 소개 조각 · 화면 그림만 앱마다 다르다
 */
export interface AppProfile {
  /** 대화 범위의 app 값 (이 앱은 없음) */
  id?: string
  name: string
  checks: LocalCheck[]
  /** 이 앱의 소개 이력 조각(about/prs/<번호>.json)을 적는가 */
  about: boolean
  /** 화면 그림 산출물(shots)을 남기는 CI 워크플로 (없으면 그림을 받지 않는다) */
  shotsWorkflow?: string
  /** 에이전트 안내에 더하는 그 앱의 규칙 (영어, 한 줄씩) */
  brief?: string[]
  /** CI가 도는 파일 (워크플로의 paths와 같게): 접두어 · "*.확장자", 앞에 !면 뺀다(뒤 줄이 이김). 바뀐 파일이 모두 밖이면 CI 없이 빠른 검사로 합친다 (11/20) */
  ciPaths?: string[]
  /** app_checks가 기다리는 최대 분 (기본 10). 검사가 길거나 줄 서는 앱은 늘린다 */
  ciWaitMin?: number
  /** CI가 한 컴퓨터의 자체 러너에서 돈다 (오래 시작하지 않으면 러너가 꺼졌다고 알린다) */
  selfHosted?: boolean
  /** 동시에 여는 그 앱의 대화 수 (일하는 중 · PR이 합쳐지지 않은 것). 러너가 하나인 앱은 적게 */
  maxChats?: number
  /** 고친 PR을 사용자 승인 없이 합치지 않는 고위험 영역 (highRisk.ts). 없으면 그 앱에는 관문이 없다 */
  highRisk?: readonly RiskArea[]
}

/** 그 파일이 CI 경로 안인가 (ciPaths 규칙, 뒤 줄이 이김) */
export function ciCovers(file: string, rules: string[]): boolean {
  let hit = false
  for (const r of rules) {
    const neg = r.startsWith('!'), p = neg ? r.slice(1) : r
    const m = p === '**' || (p.startsWith('*.') ? file.endsWith(p.slice(1)) : p.endsWith('/') ? file.startsWith(p) : file === p)
    if (m) hit = !neg
  }
  return hit
}
// 소개 조각을 적는다: 12/9 고정을 12/12에 풀었다 (명세 26). 앱 안 지침 사본 app-guide/는 그대로 둔다
export const THIS_APP: AppProfile = { name: 'Emergence Workbench', checks: LOCAL_CHECKS, about: true, shotsWorkflow: 'ci.yml', highRisk: HIGH_RISK_AREAS, ciPaths: ['**', '!*.md', '!docs/', 'fixtures/', 'templates/', 'docs/about/', 'apps/web/src/about/', 'app-guide/'] }

/** 저장소 주소를 견줄 꼴로: https · ssh · scp 꼴의 같은 저장소가 같은 글이 된다 (host/owner/repo, 소문자, 끝의 .git · / 없음) */
export function originKey(url: string): string {
  let u = url.trim()
  const scp = u.match(/^(?:[^@/\s]+@)?([^:/\s]+):(?!\/)(.+)$/)
  if (scp && !/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u = `${scp[1]}/${scp[2]}`
  else u = u.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^[^@/]*@/, '').replace(/^([^/:]+):\d+\//, '$1/')
  return u.replace(/\/+$/, '').replace(/\.git$/i, '').replace(/\/+$/, '').toLowerCase()
}
/** 실제 경로: native는 대소문자를 디스크의 것으로 맞춘다 (대소문자를 가리지 않는 맥에서 /…/App과 /…/app이 같은 폴더) */
const real = (p: string) => { try { return fs.realpathSync.native(p) } catch { return path.resolve(p) } }
/** a와 b가 같은 폴더이거나 한쪽이 다른 쪽 안 */
const nested = (a: string, b: string) => [path.relative(a, b), path.relative(b, a)].some((r) => r === '' || (!r.startsWith('..') && !path.isAbsolute(r)))
/** 저장소의 정체: origin(견줄 꼴) · 공통 git 폴더(실제 경로, worktree도 본 저장소의 것) · 첫 커밋들(fork · 다른 주소의 clone도 같다). git으로 읽지 못하면 undefined */
export interface RepoIdentity { origin?: string; commonDir: string; rootCommits: string[] }
const gitOut = (dir: string, args: string[]): string | undefined => {
  try { return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return undefined }
}
export function repoIdentity(dir: string): RepoIdentity | undefined {
  const common = gitOut(dir, ['rev-parse', '--git-common-dir'])
  if (!common) return undefined
  const origin = gitOut(dir, ['remote', 'get-url', 'origin'])
  return { ...(origin && { origin: originKey(origin) }), commonDir: real(path.resolve(dir, common)), rootCommits: (gitOut(dir, ['rev-list', '--max-parents=0', 'HEAD']) ?? '').split('\n').filter(Boolean) }
}
/**
 * 다른 앱 (12/8 사용자 결정 「다른 앱 목록을 사용자 설정으로」): 설정(other-apps.yaml, otherAppsConfig.ts)이 검사한 줄 가운데 그 폴더가 git 저장소인 것만.
 * 공개 코드에는 특정 앱을 두지 않는다. 검사 명령 args의 "{appRoot}"는 도는 앱 저장소(appRoot)로 바꾼다 (args에서만).
 * 이 앱을 가리키는 줄은 버린다 (12/8 독립 검토 「높음」: 그 프로필에는 고위험 관문이 없어, 이 앱의 PR이 관문 · CI 없이 합쳐진다):
 * 실제 경로가 앱 저장소 · 작업 폴더와 같거나 그 안 · 위인 것, 같은 공통 git 폴더(worktree) · 같은 origin · 같은 첫 커밋(fork · 다른 주소의 clone), 이름이 이 앱 이름인 것, git으로 읽지 못한 것.
 * 이 앱의 origin · 첫 커밋을 읽지 못하면 모두 버린다 (모르면 막는 쪽).
 * 프로필은 칸을 골라 만든다: 설정으로 고위험 영역 · 소개 조각 · 그림 워크플로를 둘 수 없다
 */
export function otherApps(entries: readonly OtherAppEntry[], appRoot: string, opts: { workFolder?: string; warn?: Warn; identityOf?: (dir: string) => RepoIdentity | undefined } = {}): (AppProfile & { id: string; root: string })[] {
  const warn = opts.warn ?? ((m: string) => console.warn(m)), identityOf = opts.identityOf ?? repoIdentity
  if (!entries.length) return []
  const me = identityOf(appRoot)
  // 이 앱의 정체를 모르면 견줄 수 없다: 하나도 쓰지 않는다 (12/8 재검토: 모를 때 통과시키지 않음)
  if (!me?.origin || !me.rootCommits.length) { warn('[other-apps] all entries ignored: cannot read this app repository\'s origin and root commit'); return [] }
  const mine = [appRoot, ...(opts.workFolder ? [opts.workFolder] : [])].map(real)
  return entries.flatMap((a) => {
    if (!fs.existsSync(path.join(a.root, '.git'))) return []
    const it = identityOf(a.root)
    const why = a.name.trim().toLowerCase() === THIS_APP.name.toLowerCase() ? 'its name is this app\'s'
      : mine.some((m) => nested(m, real(a.root))) ? 'its root is this app\'s repository or work folder, or inside or above one'
      : !it ? 'cannot read its git repository'
      : it.commonDir === me.commonDir ? 'it is a worktree of this app\'s repository'
      : it.origin === me.origin ? 'its origin is this app\'s repository'
      : it.rootCommits.some((c) => me.rootCommits.includes(c)) ? 'it shares a root commit with this app (a fork or another clone)' : undefined
    if (why) { warn(`[other-apps] ${a.id} ignored: ${why}`); return [] }
    return [{
      id: a.id, name: a.name, root: a.root, about: false,
      checks: a.checks.map((c) => ({ name: c.name, needs: c.needs, cmd: c.cmd, args: c.args.map((x) => x.split('{appRoot}').join(appRoot)), ...(c.env && { env: c.env }) })),
      ...(a.brief && { brief: a.brief }), ...(a.ciPaths && { ciPaths: a.ciPaths }), ...(a.ciWaitMin && { ciWaitMin: a.ciWaitMin }),
      ...(a.selfHosted !== undefined && { selfHosted: a.selfHosted }), ...(a.maxChats && { maxChats: a.maxChats }),
    }]
  })
}

/**
 * 소개 이력의 PR 번호 조각 (11/20): 이 PR이 고친 소개 절 파일 docs/about/<쪽>/<절>.md(원칙 쪽은 apps/web/src/about/) → apps/web/src/about/prs/<번호>.json에 ["<쪽>/<절>", ...].
 * 절마다 prs 줄을 PR들이 같이 고쳐 부딪히던 것을 PR마다 다른 파일로. 고친 절이 없거나 "소개: 그대로"면 없음
 */
export function aboutFragment(files: string[], message: string, pr: number): { file: string; text: string } | undefined {
  if (/^(?:소개: 그대로|About: unchanged)/m.test(message)) return undefined
  const keys = [...new Set(files.flatMap((f) => {
    const m = f.match(/^(?:docs\/about|apps\/web\/src\/about)\/([^/]+)\/([^/]+)\.(?:tsx|md)$/)
    return m && m[1] !== 'prs' ? [`${m[1]}/${m[2]}`] : []
  }))].sort()
  return keys.length ? { file: `apps/web/src/about/prs/${pr}.json`, text: `${JSON.stringify(keys)}\n` } : undefined
}

const DONE = new Set(['SUCCESS', 'FAILURE', 'CANCELLED', 'SKIPPED', 'NEUTRAL', 'TIMED_OUT', 'ACTION_REQUIRED', 'STALE', 'ERROR'])
const OK = new Set(['SUCCESS', 'SKIPPED', 'NEUTRAL'])
type CheckRow = { name: string; state: string; link?: string }
/**
 * gh pr checks가 오류로 끝났을 때의 검사 목록.
 * - 실패한 검사가 있으면 1로 끝나지만 JSON은 낸다 → 그 JSON.
 * - PR을 막 열어 CI가 아직 없으면 "no checks reported"로 끝난다 → 빈 목록 (아직 안 끝남, wait 동안 더 기다린다).
 * - 그 밖은 그대로 던진다.
 */
export function checkRowsOfError(e: unknown): CheckRow[] {
  const { stdout, stderr, message } = e as { stdout?: string; stderr?: string; message?: string }
  if (stdout?.trim()) return JSON.parse(stdout) as CheckRow[]
  if (/no checks reported/i.test(`${stderr ?? ''}\n${message ?? ''}`)) return []
  throw e
}
/** gh pr list --state merged --json number,mergeCommit */
const MergedPrs = z.array(z.object({ number: z.number(), mergeCommit: z.object({ oid: z.string() }).nullish() }))

/**
 * 피드백 대화가 묻지 않고 읽는 개인 저장소 자리 (11/23: 안내가 개인 규칙을 읽으라 하는데 허락 카드에 막혀 멈췄다).
 * 그 폴더의 공개용 자리(README · rules/ · planning/ · feedback/ · ops/ …)만. 기계 설정(_settings)과 대화 기록(_chats)은 빼고, 읽기만이다.
 * 12/4 D3: 개인 규칙 파일이 없어져 폴더를 바로 받는다
 */
export function personalReadable(dir?: string): string[] {
  if (!dir) return []
  let names: string[] = []
  try { names = fs.readdirSync(dir) } catch { /* 폴더가 없으면 없음 */ }
  return names.filter((n) => !/^[._]/.test(n)).map((n) => path.join(dir, n))
}

/** 실제: 앱 저장소(root)에서 떼어 낸 clone을 base/<대화 id>에(appClone.ts), PR은 gh로. 12/22 전에 만든 worktree 대화는 끝날 때까지 그대로 쓴다 */
export function appWorktrees(root: string, base: string, personal?: string, profile: AppProfile = THIS_APP, ghRun: Gh = gh): AppWork {
  // 치운 작업 폴더의 대화도 PR을 물을 수 있게: 폴더가 없으면 앱 저장소에서 묻는다 (11/20 prMerged, 11/25 치우기)
  const at = (dir: string) => (fs.existsSync(dir) ? dir : root)
  const prOf = async (dir: string, branch: string): Promise<{ number: number; url: string } | undefined> => {
    const list = JSON.parse(await ghRun(at(dir), ['pr', 'list', '--state', 'open', '--head', branch, '--json', 'number,url'])) as { number: number; url: string }[]
    return list[0]
  }
  // 앱 저장소(root)를 바꾸는 git은 저장소 잠금 안에서: 앱 업데이트(appupdate.ts)와 겹치면 index.lock · 브랜치가 엉킨다 (안정성 검토 #1)
  const atRoot = <T>(f: () => Promise<T>): Promise<T> => withRepoLock(root, f)
  const remove = (dir: string) => atRoot(async () => {
    if (isClone(dir)) return dropClone(dir)
    await git(root, ['worktree', 'remove', '--force', dir]).catch(() => undefined)
    fs.rmSync(dir, { recursive: true, force: true })
    await git(root, ['worktree', 'prune']).catch(() => undefined)
  })
  const dropBranch = (branch: string) => atRoot(() => git(root, ['branch', '-D', branch]).catch(() => undefined))
  const headOf = async (dir: string, number: number): Promise<{ title: string; head: string; risk?: MergeRisk }> => {
    const v = JSON.parse(await ghRun(dir, ['pr', 'view', String(number), '--json', 'title,headRefOid'])) as { title: string; headRefOid: string }
    return { title: v.title, head: v.headRefOid }
  }
  /** 치우는 중인 작업 폴더: 그 대화가 다시 시작하면 다 치운 뒤에 새로 만든다 */
  const tidying = new Map<string, Promise<unknown>>()
  return {
    profile,
    personal: personal && fs.existsSync(personal) ? personal : undefined,
    async prepare(id) {
      const dir = path.join(base, id)
      const branch = appBranch(id)
      await tidying.get(dir)
      if (fs.existsSync(path.join(dir, '.git'))) return { dir, branch }
      fs.mkdirSync(base, { recursive: true })
      await atRoot(async () => {
        if (fs.existsSync(path.join(dir, '.git'))) return // 기다리는 사이 먼저 만들었다
        sweepHalves(base)
        await git(root, ['fetch', 'origin', 'main'])
        await makeClone(root, dir, branch)
      })
      // 치웠다가 다시 만든 작업 폴더: 남겨 둔 시안을 되돌려 놓는다
      restoreMockups(dir)
      // 에이전트가 바로 시험을 돌리게 의존성을 깐다 (받아 둔 저장소에서. 실패해도 에이전트가 다시 할 수 있다).
      // package.json이 없으면 깔지 않는다: pnpm 12는 없는 package.json · 잠금 파일을 새로 만든다
      if (fs.existsSync(path.join(dir, 'package.json'))) await exec('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], { cwd: dir, timeout: 5 * 60_000, maxBuffer: 16 * 1024 * 1024 }).catch(() => undefined)
      return { dir, branch }
    },
    diff: worktreeDiff,
    snapshot: worktreeSnapshot,
    restore: worktreeRestore,
    async dispose(dir, branch) {
      await tidying.get(dir)
      const safe = !!branch && fs.existsSync(path.join(dir, '.git')) && await pushed(root, dir, branch, ghRun).catch(() => false)
      // clone은 지우면 커밋도 사라진다: 다른 곳에 없는 것은 앱 저장소로 옮긴다. 옮기지 못하면 지우지 않는다
      const clone = isClone(dir)
      if (clone) await atRoot(() => handOver(root, dir, branch ?? `claude/app-${path.basename(dir)}`, safe ? ['HEAD'] : []))
      await remove(dir)
      fs.rmSync(keptMockups(dir), { recursive: true, force: true })
      if (safe && branch && !clone) await dropBranch(branch)
    },
    async tidy(dir, branch, still = () => true) {
      if (tidying.has(dir) || !fs.existsSync(path.join(dir, '.git')) || !(await clean(dir)) || !(await pushed(root, dir, branch, ghRun))) return false
      if (isClone(dir)) await atRoot(() => handOver(root, dir, branch, ['HEAD']))
      if (!still()) return false
      // 여기부터는 사이에 끼어들 수 없다: still을 물은 같은 차례에 시안을 옮기고 치우는 중으로 적는다 (prepare가 기다린다)
      const clone = isClone(dir)
      const work = (async () => {
        keepMockups(dir)
        await remove(dir)
        if (!clone) await dropBranch(branch)
      })()
      tidying.set(dir, work.catch(() => undefined))
      try { await work } finally { tidying.delete(dir) }
      return true
    },
    async submit(dir, branch, o) {
      await git(dir, ['add', '-A'])
      const staged = (await git(dir, ['diff', '--cached', '--name-only'])).trim()
      if (staged) await git(dir, ['commit', '-m', `${o.title}\n\n${o.body}`.trim()])
      const ahead = (await git(dir, ['rev-list', '--count', 'origin/main..HEAD'])).trim()
      if (ahead === '0') throw new WorkbenchError(400, t('바뀐 것이 없어 올리지 않았습니다', 'Nothing changed, so nothing was pushed'))
      // 형식 검사 · 이식 안내서 · 소개 · 구조 래칫 검사를 먼저: 떨어지면 방금 한 커밋을 풀고(고친 것은 그대로) 오류를 대화에 돌려준다
      const notes: string[] = []
      const failed = await localChecks(dir, undefined, profile.checks, notes)
      if (failed) {
        if (staged) await git(dir, ['reset', '--soft', 'HEAD~1'])
        throw new WorkbenchError(400, `${t('올리기 전 검사에서 떨어져 올리지 않았습니다. 고친 뒤 다시 app_submit 하세요', 'Local checks failed, so nothing was pushed. Fix and call app_submit again')}\n\n${failed}`)
      }
      await git(dir, ['push', '-u', ...await rewoundLease(dir, branch), 'origin', `HEAD:refs/heads/${branch}`])
      await markPushed(dir, branch)
      const had = await prOf(dir, branch)
      const pr = had ?? await (async () => {
        await ghRun(dir, ['pr', 'create', '--base', 'main', '--head', branch, '--title', o.title, '--body', o.body])
        const made = await prOf(dir, branch)
        if (!made) throw new WorkbenchError(500, t('PR을 열었는지 확인하지 못했습니다', 'Could not confirm the PR was opened'))
        return made
      })()
      // 번호를 안 뒤: 고친 소개 절을 그 번호의 조각 파일에 적어 한 번 더 올린다 (CI는 앞 실행을 멈추고 새로 돈다)
      const files = (await git(dir, ['diff', '--name-only', 'origin/main...HEAD'])).split('\n').filter(Boolean)
      const frag = profile.about && aboutFragment(files, await git(dir, ['log', '--format=%B', 'origin/main..HEAD']), pr.number)
      const at = frag && path.join(dir, frag.file)
      if (frag && at && (!fs.existsSync(at) || fs.readFileSync(at, 'utf8') !== frag.text)) {
        fs.mkdirSync(path.dirname(at), { recursive: true })
        fs.writeFileSync(at, frag.text)
        await git(dir, ['add', frag.file])
        await git(dir, ['commit', '-m', `소개 이력: #${pr.number}에서 고친 절`])
        await git(dir, ['push', '-u', 'origin', `HEAD:refs/heads/${branch}`])
        await markPushed(dir, branch)
      }
      return { ...pr, created: !had, ...(notes.length && { notes }) }
    },
    async checks(dir, branch) {
      const pr = await prOf(dir, branch)
      if (!pr) return { checks: [], done: false, ok: false }
      let rows: CheckRow[] = []
      try {
        rows = JSON.parse(await ghRun(dir, ['pr', 'checks', String(pr.number), '--json', 'name,state,link'])) as CheckRow[]
      } catch (e) {
        rows = checkRowsOfError(e)
      }
      // CI가 돌지 않는 PR (바뀐 파일이 모두 워크플로 경로 밖): 빠른 검사를 지났으니 건너뜀 한 줄로 끝난 것으로 본다
      if (!rows.length && profile.ciPaths) {
        const files = (await git(dir, ['diff', '--name-only', 'origin/main...HEAD'])).split('\n').filter(Boolean)
        if (files.length && !files.some((f) => ciCovers(f, profile.ciPaths!))) return { pr: pr.number, checks: [{ name: t('CI 없음: 바뀐 파일이 모두 CI 경로 밖', 'No CI: every changed file is outside the CI paths'), state: 'SKIPPED' }], done: true, ok: true }
      }
      const checks = rows.map((r) => ({ name: r.name, state: r.state.toUpperCase(), ...(r.link && { link: r.link }) }))
      const done = checks.length > 0 && checks.every((c) => DONE.has(c.state))
      const ok = done && checks.every((c) => OK.has(c.state))
      let log: string | undefined
      const failed = checks.find((c) => done && !OK.has(c.state) && c.link)
      const run = failed?.link?.match(/\/actions\/runs\/(\d+)/)?.[1]
      if (run) log = tail(await ghRun(dir, ['run', 'view', run, '--log-failed']).catch((e: Error) => e.message))
      return { pr: pr.number, checks, done, ok, ...(log && { log }) }
    },
    async merge(dir, branch, o) {
      const pr = await prOf(dir, branch)
      if (!pr) throw new WorkbenchError(409, t('합칠 PR이 없습니다', 'There is no PR to merge'))
      // 합치는 순간의 PR이 바꾼 파일을 읽는다: 고위험 영역이면 사용자가 허락한 그 커밋만 (highRisk.ts, 12/1). 관문이 없는 앱은 전처럼 제목과 끝 커밋만 읽는다
      const v = profile.highRisk ? await prRisk(ghRun, dir, pr.number, profile.highRisk) : await headOf(dir, pr.number)
      mergeGuard(v.risk, o?.riskOk)
      // 확인한 뒤 누가 더 올렸으면 합치지 않는다 (--match-head-commit). 업데이트 이력은 커밋 제목을 읽으므로 한국어 제목 그대로
      await ghRun(dir, ['pr', 'merge', String(pr.number), '--squash', '--subject', `${v.title} (#${pr.number})`, '--match-head-commit', v.head])
      await git(dir, ['push', 'origin', '--delete', branch]).catch(() => undefined)
      const m = JSON.parse(await ghRun(dir, ['pr', 'view', String(pr.number), '--json', 'mergeCommit'])) as { mergeCommit?: { oid?: string } | null }
      return { number: pr.number, sha: m.mergeCommit?.oid ?? '' }
    },
    async risk(dir, branch) {
      if (!profile.highRisk) return undefined
      const pr = await prOf(dir, branch)
      return pr && (await prRisk(ghRun, dir, pr.number, profile.highRisk)).risk
    },
    async conflicted(dir, branch) {
      const pr = await prOf(dir, branch)
      if (!pr) return false
      const v = JSON.parse(await ghRun(dir, ['pr', 'view', String(pr.number), '--json', 'mergeable'])) as { mergeable?: string }
      return v.mergeable === 'CONFLICTING'
    },
    async prMerged(dir, branch, number) {
      // 오래된 대화는 작업 폴더가 지워졌을 수 있다: 그때는 앱 저장소에서 묻는다 (11/20, 10/22 대화가 합쳐진 PR로 파일을 계속 잡음)
      const m = MergedPrs.parse(JSON.parse(await ghRun(at(dir), ['pr', 'list', '--state', 'merged', '--head', branch, '--json', 'number,mergeCommit']))).find((x) => number === undefined || x.number === number)
      return m && { number: m.number, sha: m.mergeCommit?.oid ?? '' }
    },
    async shot(dir, branch, name) {
      if (!/^[\w-]+$/.test(name) || !profile.shotsWorkflow) return null
      const runs = JSON.parse(await ghRun(at(dir), ['run', 'list', '--branch', branch, '--workflow', profile.shotsWorkflow, '--limit', '1', '--json', 'databaseId,status'])) as { databaseId: number; status: string }[]
      const run = runs[0]
      if (!run || run.status !== 'completed') return null
      fs.mkdirSync(base, { recursive: true })
      const tmp = fs.mkdtempSync(path.join(base, '.shots-'))
      try {
        await ghRun(at(dir), ['run', 'download', String(run.databaseId), '--name', 'shots', '--dir', tmp])
        const file = path.join(tmp, `${name}.png`)
        return fs.existsSync(file) ? fs.readFileSync(file) : null
      } catch { return null } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
    },
  }
}

const MAX_PATCH = 6000

/** 작업 폴더의 바뀐 파일: main과 갈라진 곳부터 지금 파일까지 (커밋 · 올리지 않은 것 · 새 파일) */
export async function worktreeDiff(dir: string): Promise<FileDiff[]> {
  const base = (await git(dir, ['merge-base', 'HEAD', 'origin/main']).catch(() => 'HEAD')).trim() || 'HEAD'
  const out: FileDiff[] = []
  for (const line of (await git(dir, ['diff', '--numstat', base])).split('\n')) {
    const m = line.match(/^(\S+)\t(\S+)\t(.+)$/)
    if (!m) continue
    const file = m[3]!
    const patch = (await git(dir, ['diff', base, '--', file]).catch(() => '')).slice(0, MAX_PATCH)
    out.push({ file, added: Number(m[1]) || 0, removed: Number(m[2]) || 0, patch })
  }
  for (const file of (await git(dir, ['ls-files', '--others', '--exclude-standard'])).split('\n').filter(Boolean)) {
    let text = ''
    try { text = fs.readFileSync(path.join(dir, file), 'utf8').slice(0, MAX_PATCH) } catch { continue }
    if (text.includes('\0')) continue
    const lines = text.split('\n')
    out.push({ file, added: lines.length, removed: 0, patch: `@@ -0,0 +1,${lines.length} @@\n${lines.map((l) => `+${l}`).join('\n')}` })
  }
  return out
}

/** 따로 둔 색인 파일로 git을 부른다 (작업 폴더의 색인은 건드리지 않는다) */
async function withIndex<T>(dir: string, f: (env: Record<string, string>) => Promise<T>): Promise<T> {
  const idx = path.join(os.tmpdir(), `rw-snap-${crypto.randomBytes(6).toString('hex')}`)
  try { return await f({ GIT_INDEX_FILE: idx }) } finally { fs.rmSync(idx, { force: true }) }
}

export async function worktreeSnapshot(dir: string): Promise<Snap> {
  const head = await git(dir, ['rev-parse', 'HEAD'], { timeout: GIT_TIMEOUT.read })
  const tree = await withIndex(dir, async (env) => {
    await git(dir, ['read-tree', 'HEAD'], { env })
    await git(dir, ['add', '-A'], { env })
    return git(dir, ['write-tree'], { env })
  })
  return { tree, head }
}

/**
 * 작업 폴더를 찍어 둔 모습으로. 그 뒤에 커밋했어도 브랜치째 그때로 옮긴다 (12/22 명세 58).
 * 되돌리기 전의 모습(커밋 + 커밋하지 않은 파일)은 먼저 refs/rewound/<때>에 커밋 하나로 남긴다: 잘못 되돌렸으면 거기서 찾는다.
 * 찍은 것이 이 저장소에 없거나(치웠다가 새로 만든 작업 폴더) 브랜치 밖이면(rebase 도중 등) 아무것도 바꾸지 않고 409
 */
export async function worktreeRestore(dir: string, snap: Snap): Promise<number> {
  const has = (rev: string) => git(dir, ['cat-file', '-e', rev], { timeout: GIT_TIMEOUT.read }).then(() => true, () => false)
  if (!(await has(`${snap.head}^{commit}`)) || !(await has(`${snap.tree}^{tree}`))) throw new WorkbenchError(409, t('작업 폴더를 새로 만들어 그때의 파일이 남아 있지 않습니다', 'The work folder was recreated, so the files from that point are gone'))
  if (!(await git(dir, ['symbolic-ref', '-q', 'HEAD'], { timeout: GIT_TIMEOUT.read }).catch(() => ''))) throw new WorkbenchError(409, t('작업 폴더가 브랜치 밖에 있어 파일을 되돌릴 수 없습니다', 'Files cannot be restored: the work folder is not on a branch'))
  const now = await worktreeSnapshot(dir)
  const names = async (...o: string[]) => (await git(dir, ['diff-tree', '-r', '-z', '--name-only', '--no-renames', ...o, snap.tree, now.tree])).split('\0').filter(Boolean)
  if (now.tree === snap.tree && now.head === snap.head) return 0
  const changed = await names(), added = await names('--diff-filter=A')
  // 폴더 속 git 저장소는 내용을 남겨 둘 수 없다: 반쯤 지우다 멈추지 않게 먼저 거절한다
  if (added.some((f) => fs.lstatSync(path.join(dir, f), { throwIfNoEntry: false })?.isDirectory())) throw new WorkbenchError(409, t('작업 폴더 안에 새로 생긴 다른 git 저장소가 있어 파일을 되돌릴 수 없습니다', 'Files cannot be restored: another git repository was created inside the work folder'))
  const who = { GIT_AUTHOR_NAME: 'Emergence Workbench', GIT_AUTHOR_EMAIL: 'workbench@localhost', GIT_COMMITTER_NAME: 'Emergence Workbench', GIT_COMMITTER_EMAIL: 'workbench@localhost' }
  const kept = await git(dir, ['commit-tree', now.tree, '-p', now.head, '-m', 'Before rewind'], { env: who })
  await git(dir, ['update-ref', `${REWOUND}/${new Date().toISOString().replace(/[:.]/g, '-')}-${kept.slice(0, 8)}`, kept])
  // 그 뒤에 생긴 파일은 지우고, 나머지는 그때 내용으로 쓴다
  for (const f of added) fs.rmSync(path.join(dir, f), { force: true })
  await withIndex(dir, async (env) => {
    await git(dir, ['read-tree', snap.tree], { env })
    await git(dir, ['checkout-index', '-a', '-f'], { env })
  })
  await git(dir, ['reset', '-q', snap.head])
  return changed.length
}

/**
 * 올린 커밋보다 앞으로 되돌린 브랜치의 다음 올리기: 보통 push는 거절되므로, 그 대화의 브랜치만 바꿔 올리는 인자를 돌려준다.
 * GitHub의 끝 커밋이 앱이 마지막으로 올린 것(refs/pushed)이고 refs/rewound에 남아 있을 때만이다. 그 밖(남이 더 올림)은 빈 배열이라 전처럼 거절된다
 */
/** 앱이 마지막으로 올린 커밋을 적어 두는 ref (작업 폴더 안에만) */
const PUSHED = 'refs/pushed'
const markPushed = (dir: string, branch: string) => git(dir, ['update-ref', `${PUSHED}/${branch}`, 'HEAD'])
async function rewoundLease(dir: string, branch: string): Promise<string[]> {
  const tip = await git(dir, ['rev-parse', '--verify', '-q', `refs/remotes/origin/${branch}`], { timeout: GIT_TIMEOUT.read }).catch(() => '')
  if (!tip || await git(dir, ['merge-base', '--is-ancestor', tip, 'HEAD']).then(() => true, () => false)) return []
  // 앱이 올린 뒤 남이 더 올린 것(GitHub의 Update branch 등)을 받아 왔으면, 되돌리며 그것까지 빼지 않게 아니다
  if (await git(dir, ['rev-parse', '--verify', '-q', `${PUSHED}/${branch}`], { timeout: GIT_TIMEOUT.read }).catch(() => '') !== tip) return []
  const kept = await git(dir, ['for-each-ref', '--contains', tip, '--format=%(refname)', REWOUND])
  return kept ? [`--force-with-lease=refs/heads/${branch}:${tip}`] : []
}

/** 예제 모드 · 테스트: git · gh 없이 빈 폴더와 정해 둔 PR */
export function sampleAppWork(base: string, sampleShots?: string): AppWork {
  return {
    async prepare(id) {
      const dir = path.join(base, id)
      fs.mkdirSync(dir, { recursive: true })
      return { dir, branch: appBranch(id) }
    },
    async dispose(dir) { for (const d of [dir, keptMockups(dir)]) fs.rmSync(d, { recursive: true, force: true }) },
    async submit() { return { number: 234, url: 'https://github.com/emergence-project/emergence-workbench/pull/234', created: true } },
    async checks() { return { pr: 234, checks: [{ name: 'check', state: 'SUCCESS' }], done: true, ok: true } },
    async merge() { return { number: 234, sha: '0000000000000000000000000000000000000234' } },
    // 예제의 "고친 뒤" 그림: 예제 피드백 폴더에 있는 그림을 그대로 쓴다 (없으면 없음)
    async shot(_dir, _branch, name) { const f = sampleShots && path.join(sampleShots, `${name}.png`); return f && fs.existsSync(f) ? fs.readFileSync(f) : null },
  }
}

/** 기다려도 검사가 시작하지 않음: 자체 러너면 꺼졌거나 줄 섰다고 알린다 */
export function notStarted(r: AppChecks, selfHosted?: boolean): AppChecks {
  if (!selfHosted || !r.checks.length || r.checks.some((x) => !/QUEUED|PENDING|WAITING|EXPECTED/.test(x.state))) return r
  return { ...r, log: 'No check has started yet: the self-hosted runner (Mac mini) is off or busy with other runs. Tell the user instead of waiting again.' }
}

/** 앱 고치기 대화의 환경: 대화마다 다른 화면 그림 포트, 맥의 Chrome (playwright 브라우저를 받지 않아도 되게),
 * 반 크기 그림(SHOTS_SCALE=1: 에이전트가 읽는 그림 한 장이 약 3천 → 1.2천 토큰, 11/23. 전후 그림은 CI 산출물이라 그대로 2배) */
export function appEnv(id: string): Record<string, string> {
  const n = parseInt(crypto.createHash('sha1').update(id).digest('hex').slice(0, 6), 16)
  const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  return { SHOTS_PORT: String(8200 + (n % 600)), SHOTS_SCALE: '1', ...(!process.env.CHROMIUM_PATH && fs.existsSync(chrome) && { CHROMIUM_PATH: chrome }) }
}
