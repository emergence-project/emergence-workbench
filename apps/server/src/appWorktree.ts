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
import path from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { keptWords, type Keep } from './appDocsJob.js'
import { boxedClone } from './appBox.js'
import { writeIn } from './gitBox.js'
import { worktreeDiff } from './worktreeDiff.js'
import { writePlace } from './agentPlaces.js'
import { describePr, dropTaken, holdDraft, openPrs, openTaken, readyToMerge, takenRecord, writeTaken, type OpenAsk, type Opened, type OpenPr } from './appTake.js'
import { liftWork, takeBack, type LiftAsk, type Lifted } from './appLift.js'
import { dropClone, handOver, isClone, makeClone, sweepHalves } from './appClone.js'
import { syncClone, type Synced } from './appInstall.js'
import { draftOf, type DraftState } from './appSubmitDraft.js'
import { missingText } from './appSubmitText.js'
import { missingGuarded } from './appSyncMerge.js'
import { markPushed, markTheirs, pushWork, worktreeRestore, worktreeSnapshot } from './appWorktreeRewind.js'
import { clean, keepMockups, keptMockups, landedHead, pushed, REMADE_HERE, restoreMockups } from './appWorktreeTidy.js'
import { localChecks, LOCAL_CHECKS, type LocalCheck } from './appLocalChecks.js'
import { failedRun } from './ciLog.js'
import { ciShot, type Gh } from './ciShot.js'
import { mergeSteady, orRest, prView, restChecks, restMergeable, restPrs } from './ghRest.js'
import { git, GIT_TIMEOUT } from './git.js'
import { HIGH_RISK_AREAS, mergeGuard, prRisk, type MergeRisk, type RiskArea } from './highRisk.js'
import { t } from './i18n.js'
import { withRepoLock } from './repoLock.js'
import { parseLog, type Commit } from './ruleRegistry.js'
import { squashText } from './squashText.js'
import type { OtherAppEntry, Warn } from './otherAppsConfig.js'
import { WorkbenchError } from './workbench.js'

const exec = promisify(execFile)
// 올리기 전 빠른 검사는 appLocalChecks.ts로 나눴다 (12/25, 파일 줄 한도): 부르던 곳을 위해 다시 내보낸다
export { checkNotes, localChecks, LOCAL_CHECKS, type CheckRun, type LocalCheck } from './appLocalChecks.js'

/** notes = 올리기 전 검사가 막지 않고 알린 것 (예: 살펴볼 소개 절) */
/** kept = 이미 있던 PR에 올렸지만 제목과 설명은 그대로 둔 까닭 (바꾸지 못함 · 다른 이가 연 PR) */
export interface AppPr extends DraftState { number: number; url: string; created: boolean; notes?: string[]; kept?: string }
export interface AppCheck { name: string; state: string; link?: string }
/** conflict = PR이 main과 부딪혀 시험 CI(pull_request)가 시작하지 않았다 (12/25) */
export interface AppChecks { pr?: number; checks: AppCheck[]; done: boolean; ok: boolean; log?: string; conflict?: true }
/** 작업 폴더에서 main 갈래 이후 바뀐 파일 하나 (올린 것 · 올리지 않은 것 · 새 파일 모두). patch = 그 파일의 git diff (줄임) */
/** cut = patch에 바뀐 코드가 전부 있지 않다 (한도에서 자름 · 글이 아님 · 읽지 못함) */
export interface FileDiff { file: string; added: number; removed: number; patch: string; cut?: true }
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
  /**
   * 명세를 맡거나 이미 있는 브랜치를 이어받아 작업 폴더를 연다 (명세 133 PR 4, appTake.ts). 그 뒤의 prepare는 같은 폴더와 브랜치를 준다.
   * use = 다 열린 뒤 대화를 만드는 일. 어디서 실패하든 만든 폴더 · 브랜치 · 초안 PR을 되돌리고 던진다
   */
  open?<T>(id: string, o: OpenAsk, use: (at: Opened) => Promise<T>): Promise<T>
  /** 이 저장소의 열린 PR과 그 명세 줄 (누가 어느 명세를 맡았는지) */
  openPrs?(): Promise<OpenPr[]>
  /** 대화를 지울 때: 작업 폴더를 고치던 것이 있어도 치우고 남겨 둔 시안도 지운다. 브랜치는 커밋이 모두 main이나 끝난 PR에 있을 때만 지운다 */
  dispose(dir: string, branch?: string): Promise<void>
  /**
   * 끝난 대화의 작업 폴더 치우기 (11/25): 올리지 않은 고침이 없고 커밋이 모두 main이나 끝난 PR에 있을 때만, 시안을 남기고 폴더와 브랜치를 지운다.
   * still = 지우기 바로 앞에 한 번 더 묻는다 (확인하는 사이 대화가 다시 시작했으면 두려고). 치웠으면 true
   */
  tidy?(dir: string, branch: string, still?: () => boolean): Promise<boolean>
  /** 바뀐 것을 모두 커밋해 브랜치를 올리고, PR이 없으면 연다 */
  submit(dir: string, branch: string, o: { title: string; body: string; /** 초안으로 열거나 바꾼다 (appSubmitDraft.ts) */ draft?: boolean; /** 격리 밖에서 도는 대화(Codex · Gemini): 올리기 전 검사를 앱이 돌린다 */ unboxed?: boolean }): Promise<AppPr>
  /** 하던 것을 모두 올려 초안 PR에 정리한 글을 적는다 · 클라우드가 더한 커밋을 받는다 (명세 167, appLift.ts) */
  lift?(dir: string, branch: string, o: LiftAsk): Promise<Lifted>
  takeBack?(dir: string, branch: string): Promise<void>
  /** 최신 main을 브랜치에 병합하고(appSyncMerge.ts), 그 main의 꾸러미를 작업 폴더에 넣는다 (appInstall.ts). 격리 안의 대화가 스스로 받지 못하는 것 */
  sync?(dir: string, branch: string): Promise<Synced>
  /** 그 브랜치 PR의 CI. 실패한 것이 있으면 실패 기록 끝부분 */
  checks(dir: string, branch: string): Promise<AppChecks>
  /** 떨어진 검사만 GitHub에서 다시 돌린다 (checks가 준 줄). 다시 돌릴 실행이 없으면 던진다 */
  rerun?(dir: string, checks: readonly AppCheck[]): Promise<void>
  /**
   * 그 브랜치의 PR을 합친다 (squash, 제목 "<PR 제목> (#n)"). 합친 커밋을 돌려준다.
   * 앱이 연 초안은 풀고 합친다. 바뀐 파일이 없는 PR은 합치지 않는다 (명세 133 PR 4).
   * 고위험 영역을 고친 PR은 riskOk(사용자가 허락 카드에서 허락한 끝 커밋)가 지금 끝 커밋일 때만 합친다 (12/1, highRisk.ts mergeGuard): 합치는 모든 길이 여기를 지난다
   */
  merge(dir: string, branch: string, o?: { riskOk?: string; keep?: Keep; /** main이 바뀌어 다시 합치기 바로 앞마다 부른다. 그 사이 보류 · 승인 취소가 있으면 던진다 */ still?: () => void | Promise<void> }): Promise<{ number: number; sha: string }>
  /** 그 브랜치의 열린 PR이 사용자 승인이 있어야 합쳐지는 고위험 PR이면 그 까닭 (PR이 없거나 고위험이 아니면 없음). 묻는 카드와 알림이 쓴다 */
  risk?(dir: string, branch: string): Promise<MergeRisk | undefined>
  /** 그 브랜치의 PR이 main과 부딪혀 합칠 수 없는지 (모르면 false) */
  conflicted?(dir: string, branch: string): Promise<boolean>
  /** 그 브랜치의 PR을 누가(사용자 · 다른 대화) 이미 합쳤으면 그 번호와 합친 커밋 (중앙이 하위 대화를 닫으려고). 아니면 없음 */
  /** number: 그 대화가 지금 연 PR. 같은 브랜치로 PR을 다시 열면(합친 뒤 다시 맡긴 대화) 옛 합쳐진 PR이 먼저 나오므로 번호로 가린다 */
  prMerged?(dir: string, branch: string, number?: number): Promise<{ number: number; sha: string } | undefined>
  /** 그 브랜치의 마지막 CI가 찍은 화면 그림 하나 (산출물 shots의 <name>.png, ciShot.ts). 받지 못하면 까닭을 던진다. null은 예제에 그 그림이 없을 때 */
  shot(dir: string, branch: string, name: string): Promise<Buffer | null>
  /** 개인 저장소 사본의 폴더 (피드백 대화가 공개용 자리를 묻지 않고 읽는다, personalReadable). 12/4 D3 전에는 그 안의 개인 규칙 파일이었다 */
  personal?: string
  /** 작업 폴더에서 바뀐 파일 (명령으로 고친 것도 대화에 보이려고). max = 파일마다 읽을 글자 수 (깊은 검토는 크게 준다) */
  diff?(dir: string, max?: number): Promise<FileDiff[]>
  /** 작업 폴더의 지금 모습을 찍어 둔다 (무시하는 파일은 빼고 새 파일은 넣는다) */
  snapshot?(dir: string): Promise<Snap>
  /** 찍어 둔 모습으로 파일과 브랜치를 되돌린다 (되돌리기 전의 모습은 refs/rewound에 남긴다). 바뀐 파일 수를 돌려준다 */
  restore?(dir: string, snap: Snap): Promise<number>
}

/** 대화 id에서 브랜치 이름 (claude/app-<뒤 8자>) */
export const appBranch = (id: string) => `claude/app-${id.replace(/[^\w-]/g, '').slice(-8)}`

/** gh를 정해 둔 인자로만 부른다 (셸 없이) */
async function gh(dir: string, args: string[], timeout: number = GIT_TIMEOUT.remote): Promise<string> {
  const r = await exec('gh', args, { cwd: dir, timeout, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' } })
  return r.stdout
}

/** gh 오류의 첫 줄 (답에 싣는다) */
const errLine = (e: unknown): string => {
  const err: unknown = e && typeof e === 'object' ? Reflect.get(e, 'stderr') : undefined
  return (typeof err === 'string' && err.trim() ? err : e instanceof Error ? e.message : String(e)).trim().split('\n')[0]!.slice(0, 200)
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
  /**
   * 통과로 보려면 꼭 있어야 하는 시험 검사의 이름 (12/25 피드백 「app_checks」): main과 부딪힌 PR에는 pull_request CI가 시작하지 않아
   * pull_request_target 검사(protected)만 통과로 남고, app_checks가 done · ok로 답했다. 없으면 보지 않는다
   */
  testCheck?: string
  remade?: readonly string[] // 무시된 것 가운데 그 앱의 스크립트가 다시 만드는 자리 (appWorktreeTidy.ts clean)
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
// 소개 조각을 적는다: 12/9 고정을 12/12에 풀었다 (명세 26)
export const THIS_APP: AppProfile = { name: 'Emergence Workbench', checks: LOCAL_CHECKS, about: true, shotsWorkflow: 'ci.yml', testCheck: 'check', highRisk: HIGH_RISK_AREAS, remade: REMADE_HERE, ciPaths: ['**', '!*.md', '!docs/', 'fixtures/', 'templates/', 'docs/about/', 'docs/rules/', 'docs/ports/', 'docs/names.yaml', 'docs/guides/', ...['agent-mcp', 'install-mac', 'install-windows', 'mac-setup'].flatMap((n) => [`docs/${n}.md`, `docs/${n}.ko.md`]), 'docs/repo-format.md', 'apps/web/src/about/', 'AGENTS.md', 'CLAUDE.md', '.claude/skills/', '.agents/skills/', '.agents/rules/', '.agents/decisions.md', '.agents/README.md', '.agents/specs/', '.agents/goals/', '.agents/todo.md', '.agents/forms/'] }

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
 * 절마다 prs 줄을 PR들이 같이 고쳐 부딪히던 것을 PR마다 다른 파일로. 고친 절이 없으면 text가 없다.
 * "소개: 그대로" 줄(글을 옮기기만 한 정리 등)은 그 커밋이 고친 절에만 통한다: 이어받은 옛 커밋의 줄 하나가 PR의 모든 절을 빼던 것 (2027-01-02 피드백).
 * 그 줄이 있는 커밋만 고친 절은 left로 알리고, 손으로 조각에 적어 둔 것(had)이면 남긴다
 */
export function aboutFragment(files: string[], commits: Commit[], pr: number, had: string[] = []): { file: string; text?: string; left: string[] } {
  const same = commits.filter((c) => /^(?:소개: 그대로|About: unchanged)/m.test(c.body))
  const noted = new Set(same.flatMap((c) => c.files))
  const edited = new Set(commits.filter((c) => !same.includes(c)).flatMap((c) => c.files))
  const all = aboutKeys(files)
  // 어느 커밋에도 없는 파일(병합하며 고친 것)은 적는다
  const own = new Set([...aboutKeys(files.filter((f) => edited.has(f) || !noted.has(f))), ...had])
  const keys = all.filter((k) => own.has(k))
  return { file: fragmentFile(pr), ...(keys.length && { text: `${JSON.stringify(keys)}\n` }), left: all.filter((k) => !own.has(k)) }
}
const fragmentFile = (pr: number): string => `apps/web/src/about/prs/${pr}.json`
const aboutKeys = (files: string[]): string[] => [...new Set(files.flatMap((f) => {
  const m = f.match(/^(?:docs\/about|apps\/web\/src\/about)\/([^/]+)\/([^/]+)\.(?:tsx|md)$/)
  return m && m[1] !== 'prs' ? [`${m[1]}/${m[2]}`] : []
}))].sort()
/** 이미 있는 조각 파일의 절들 (없거나 깨졌으면 빈 목록) */
const fragmentKeys = (file: string): string[] => {
  try { return z.array(z.string()).parse(JSON.parse(fs.readFileSync(file, 'utf8'))) } catch { return [] }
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
/** gh pr view --json mergeable (CONFLICTING · MERGEABLE · UNKNOWN) */
const Mergeable = z.object({ mergeable: z.string().optional() })
const TitleHead = z.object({ title: z.string(), headRefOid: z.string().min(1) })
const MergeCommit = z.object({ mergeCommit: z.object({ oid: z.string().optional() }).nullish() })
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

const HeadPrs = z.array(z.object({ number: z.number().int(), url: z.string(), isCrossRepository: z.boolean() }))

/** 실제: 앱 저장소(root)에서 떼어 낸 clone을 base/<대화 id>에(appClone.ts), PR은 gh로. 12/22 전에 만든 worktree 대화는 끝날 때까지 그대로 쓴다 */
export function appWorktrees(root: string, base: string, personal?: string, profile: AppProfile = THIS_APP, ghRun: Gh = gh): AppWork {
  // 치운 작업 폴더의 대화도 PR을 물을 수 있게: 폴더가 없으면 앱 저장소에서 묻는다 (11/20 prMerged, 11/25 치우기)
  // 격리에 든 대화의 폴더에서도 부르지 않는다: gh는 그 폴더에서 git을 격리 밖에서 부른다 (명세 58). 번호 · 브랜치를 늘 적으므로 답은 같다
  const at = (dir: string) => (fs.existsSync(dir) && !boxedClone(dir) ? dir : root)
  const prOf = async (dir: string, branch: string): Promise<{ number: number; url: string } | undefined> => {
    // gh의 --head는 이름만 본다: fork의 같은 이름 브랜치에서 연 PR은 이 대화의 것이 아니다
    const d = at(dir), prs = await orRest(ghRun, d, async () => HeadPrs.parse(JSON.parse(await ghRun(d, ['pr', 'list', '--state', 'open', '--head', branch, '--json', 'number,url,isCrossRepository']))), () => restPrs(ghRun, d, branch))
    const one = prs.find((p) => !p.isCrossRepository)
    return one && { number: one.number, url: one.url }
  }
  // 앱 저장소(root)를 바꾸는 git은 저장소 잠금 안에서: 앱 업데이트와 겹치면 엉킨다 (안정성 검토 #1). remove · dropBranch도 이 안에서 부른다
  const atRoot = <T>(f: () => Promise<T>): Promise<T> => withRepoLock(root, f)
  const remove = async (dir: string) => {
    if (isClone(dir)) return dropClone(dir)
    await git(root, ['worktree', 'remove', '--force', dir]).catch(() => undefined)
    fs.rmSync(dir, { recursive: true, force: true })
    await git(root, ['worktree', 'prune']).catch(() => undefined)
  }
  const headIn = (dir: string) => (fs.existsSync(path.join(dir, '.git')) ? git(dir, ['rev-parse', 'HEAD'], { timeout: GIT_TIMEOUT.read }).catch(() => '') : Promise.resolve(''))
  const dropBranch = (branch: string) => git(root, ['branch', '-D', branch]).catch(() => undefined)
  const headOf = async (dir: string, number: number): Promise<{ title: string; head: string; risk?: MergeRisk }> => {
    const v = TitleHead.parse(await prView(ghRun, at(dir), number, 'title,headRefOid'))
    return { title: v.title, head: v.headRefOid }
  }
  /** 이어받은 브랜치의 커밋도 앱 저장소에는 이 대화의 이름으로 남긴다: 사용자가 가진 같은 이름의 브랜치를 옮기지 않게 */
  const nameLeft = (dir: string, branch?: string) => (takenRecord(dir)?.taken || !branch ? appBranch(path.basename(dir)) : branch)
  const install = async (dir: string) => { if (fs.existsSync(path.join(dir, 'package.json'))) await exec('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], { cwd: dir, timeout: 5 * 60_000, maxBuffer: 16 * 1024 * 1024 }).catch(() => undefined) }
  /** 치우는 중인 작업 폴더: 그 대화가 다시 시작하면 다 치운 뒤에 새로 만든다 */
  const tidying = new Map<string, Promise<unknown>>()
  return {
    profile,
    personal: personal && fs.existsSync(personal) ? personal : undefined,
    async prepare(id) {
      const dir = path.join(base, id)
      await tidying.get(dir)
      const had = takenRecord(dir), branch = had?.branch ?? appBranch(id)
      if (fs.existsSync(path.join(dir, '.git'))) {
        // 맡으며 연 폴더는 꾸러미를 아직 깔지 않았다 (누른 사용자를 기다리게 하지 않으려고)
        if (had?.install) { const { install: _i, ...rest } = had; await install(dir); writeTaken(dir, rest) }
        return { dir, branch }
      }
      fs.mkdirSync(base, { recursive: true })
      await atRoot(async () => {
        if (fs.existsSync(path.join(dir, '.git'))) return // 기다리는 사이 먼저 만들었다
        sweepHalves(base)
        await git(root, ['fetch', 'origin', 'main'])
        // 맡은 대화의 폴더가 없어졌으면 그 브랜치에서 다시 만든다. 새로 시작하면 올린 것을 잃고 다음 올리기가 거절된다
        await makeClone(root, dir, branch, had && await git(root, ['ls-remote', '--heads', 'origin', `refs/heads/${branch}`]) ? branch : undefined)
      })
      // 치웠다가 다시 만든 작업 폴더: 남겨 둔 시안을 되돌려 놓는다
      restoreMockups(dir)
      // 에이전트가 바로 시험을 돌리게 의존성을 깐다 (받아 둔 저장소에서. 실패해도 에이전트가 다시 할 수 있다).
      // package.json이 없으면 깔지 않는다: pnpm 12는 없는 package.json · 잠금 파일을 새로 만든다
      await install(dir)
      return { dir, branch }
    },
    open: (id, o, use) => openTaken({ root, base, gh: ghRun, own: (dir) => appBranch(path.basename(dir)) }, id, o, use),
    openPrs: () => openPrs(ghRun, root),
    diff: worktreeDiff,
    snapshot: worktreeSnapshot,
    restore: worktreeRestore,
    async dispose(dir, branch) {
      await tidying.get(dir)
      const head = await headIn(dir)
      const safe = !!branch && fs.existsSync(path.join(dir, '.git')) && await pushed(root, dir, branch, ghRun).catch(() => false)
      // clone은 지우면 커밋도 사라진다: 다른 곳에 없는 것은 앱 저장소로 옮긴다. 옮기지 못하면 지우지 않는다
      const clone = isClone(dir)
      if (clone) await atRoot(() => handOver(root, dir, nameLeft(dir, branch), safe && head ? [head] : []))
      await atRoot(async () => { await remove(dir); if (safe && branch && !clone) await dropBranch(branch) })
      dropTaken(dir)
      fs.rmSync(keptMockups(dir), { recursive: true, force: true })
    },
    async tidy(dir, branch, still = () => true) {
      const head = await headIn(dir)
      if (tidying.has(dir) || !head || !(await clean(dir, profile.remade)) || !(await pushed(root, dir, branch, ghRun))) return false
      // 마지막 확인과 지우기를 한 잠금 안에서: 확인한 뒤에 잠금을 기다리면 그 사이 쓴 글까지 지운다 (안정성 검토 #11)
      return atRoot(async () => {
        const clone = isClone(dir)
        if (clone) await handOver(root, dir, nameLeft(dir, branch), [head])
        // 잠금을 기다리는 사이 한 차례가 돌았으면 둔다 (12/22 독립 검토). 파일을 보는 사이 한 커밋도 걸리게 커밋은 뒤에 본다
        if (!(await clean(dir, profile.remade)) || await headIn(dir) !== head || !still()) return false
        // 여기부터는 사이에 끼어들 수 없다: still을 물은 같은 차례에 시안을 옮기고 치우는 중으로 적는다 (prepare가 기다린다)
        keepMockups(dir)
        const work = remove(dir).then(() => dropTaken(dir))
        tidying.set(dir, work.catch(() => undefined))
        try { await work } finally { tidying.delete(dir) }
        if (!clone) await dropBranch(branch)
        return true
      })
    },
    async submit(dir, branch, o) {
      // 모두 담기 전에: 격리 안의 checkout이 만들지 못한 보호 파일을 지운 것으로 커밋하지 않게 (12/29)
      const missing = await missingGuarded(dir)
      if (missing.length) throw new WorkbenchError(409, `${t('보호하는 파일이 작업 폴더에 없어 올리지 않았습니다', 'Nothing was pushed, because protected files are missing from the work folder')}. ${missingText(missing)}`)
      await git(dir, ['add', '-A'])
      const staged = (await git(dir, ['diff', '--cached', '--name-only'])).trim()
      if (staged) await git(dir, ['commit', '-m', `${o.title}\n\n${o.body}`.trim()])
      const ahead = (await git(dir, ['rev-list', '--count', 'origin/main..HEAD'])).trim()
      // 맡으며 만든 빈 커밋 하나는 올릴 것이 아니다: 바뀐 파일이 있어야 한다
      const empty = takenRecord(dir)?.claim && !(await git(dir, ['diff', '--name-only', 'origin/main...HEAD']))
      if (ahead === '0' || empty) throw new WorkbenchError(400, t('바뀐 것이 없어 올리지 않았습니다', 'Nothing changed, so nothing was pushed'))
      // 격리 안에서 도는 대화의 것은 돌리지 않는다 (명세 58): 검사는 에이전트가 고친 스크립트라 격리 밖에서 도는 셈이 된다. 에이전트가 올리기 전에 돌리고 CI가 다시 본다
      // 형식 검사 · 이식 안내서 · 소개 · 구조 래칫 검사를 먼저: 떨어지면 방금 한 커밋을 풀고(고친 것은 그대로) 오류를 대화에 돌려준다
      const notes: string[] = []
      const failed = boxedClone(dir) && !o.unboxed ? undefined : await localChecks(dir, undefined, profile.checks, notes)
      if (failed) {
        if (staged) await git(dir, ['reset', '--soft', 'HEAD~1'])
        throw new WorkbenchError(400, `${t('올리기 전 검사에서 떨어져 올리지 않았습니다. 고친 뒤 다시 app_submit 하세요', 'Local checks failed, so nothing was pushed. Fix and call app_submit again')}\n\n${failed}`)
      }
      await markTheirs(dir, branch)
      await pushWork(dir, branch)
      await markPushed(dir, branch)
      const had = await prOf(dir, branch)
      const pr = had ?? await (async () => {
        await ghRun(at(dir), ['pr', 'create', ...(o.draft ? ['--draft'] : []), '--base', 'main', '--head', branch, '--title', o.title, '--body', o.body])
        const made = await prOf(dir, branch)
        if (!made) throw new WorkbenchError(500, t('PR을 열었는지 확인하지 못했습니다', 'Could not confirm the PR was opened'))
        return made
      })()
      // 제목과 설명보다 먼저: 그것을 바꾸다 실패해도 초안으로는 두게
      const draft: DraftState = had ? await draftOf(ghRun, at(dir), dir, branch, pr.number, !!o.draft) : o.draft ? { draft: 'hold' } : {}
      if (!had && o.draft) holdDraft(dir, branch, pr.number)
      // 이미 있는 PR에 다시 올리면 제목과 설명도 새 글로 바꾼다 (12/25 피드백 「app_submit」: 전에는 pr create에만 넘겨, 다시 불러도 처음 글이 남았는데 답은 「Updated PR」이었다).
      // 앱이 열었거나 이어받은 PR(명세)은 describePr가 명세 줄을 붙여 바꾸고, 초안을 여는 사이 다른 이가 연 PR(theirs)은 바꾸지 않는다. 바꾸지 못하면 답에 그렇다고 적는다
      let kept: string | undefined
      if (had) {
        const r = takenRecord(dir)
        if (r?.pr === had.number) {
          if (r.theirs) kept = t('다른 이가 연 PR이라 제목과 설명은 바꾸지 않았습니다', 'Another author opened this pull request, so its title and body were not changed')
          else await describePr(ghRun, at(dir), dir, had.number, o)
        } else {
          kept = await ghRun(at(dir), ['api', '-X', 'PATCH', `repos/{owner}/{repo}/pulls/${had.number}`, '-f', `title=${o.title}`, '-f', `body=${o.body}`])
            .then(() => undefined, (e: unknown) => t(`제목과 설명을 바꾸지 못했습니다: ${errLine(e)}`, `The title and body could not be updated: ${errLine(e)}`))
        }
      }
      // 번호를 안 뒤: 고친 소개 절을 그 번호의 조각 파일에 적어 한 번 더 올린다 (CI는 앞 실행을 멈추고 새로 돈다)
      const files = (await git(dir, ['diff', '--name-only', 'origin/main...HEAD'])).split('\n').filter(Boolean)
      const place = path.join(dir, fragmentFile(pr.number))
      // 링크를 따라 작업 폴더 밖을 읽거나 쓰지 않게
      const inside = !!writePlace(dir, [place])
      const frag = profile.about ? aboutFragment(files, parseLog(await git(dir, ['log', '--format=%x01%B%x01', '--name-only', 'origin/main..HEAD'])), pr.number, inside ? fragmentKeys(place) : []) : undefined
      if (frag?.text && !inside) throw new WorkbenchError(400, t(`소개 이력을 적을 자리가 작업 폴더 밖을 가리킵니다: ${frag.file}`, `The place for the About history points outside the work folder: ${frag.file}`))
      if (frag?.left.length) notes.push(t(`소개 이력에 적지 않은 절: ${frag.left.join(', ')}. 「소개: 그대로」 줄이 있는 커밋이 고친 절이라 뺐습니다. 이 PR이 글을 옮기기만 한 것이 아니면(이름을 바꾸기 전이나 병합하며 고친 것도) ${frag.file}에 이 절을 더하세요`, `About sections left out of the history: ${frag.left.join(', ')}. A commit with a "소개: 그대로" (About: unchanged) line changed them. If this pull request did more than move their text (also before a rename, or while resolving a merge), add them to ${frag.file}`))
      if (frag?.text && (!fs.existsSync(place) || fs.readFileSync(place, 'utf8') !== frag.text)) {
        await writeIn(dir, frag.file, frag.text)
        await git(dir, ['add', frag.file])
        await git(dir, ['commit', '-m', `소개 이력: #${pr.number}에서 고친 절`])
        await git(dir, ['push', 'origin', `HEAD:refs/heads/${branch}`])
        await markPushed(dir, branch)
      }
      return { ...pr, created: !had, ...draft, ...(notes.length && { notes }), ...(kept && { kept }) }
    },
    lift: (dir, branch, o) => liftWork({ gh: ghRun, at: at(dir), prOf: () => prOf(dir, branch) }, dir, branch, o),
    takeBack,
    async sync(dir, branch) {
      const landed = await landedHead(root, dir, branch, ghRun)
      return atRoot(async () => { await git(root, ['fetch', 'origin', 'main']); return syncClone(root, dir, undefined, landed) })
    },
    async checks(dir, branch) {
      const pr = await prOf(dir, branch)
      if (!pr) return { checks: [], done: false, ok: false }
      // GraphQL 호출 한도가 찼으면 REST로 읽는다 (12/27 피드백, ghRest.ts): 전에는 한도가 풀릴 때까지 모든 대화의 app_checks가 500이었다
      const d = at(dir)
      const rows = await orRest(ghRun, d, () => ghRun(d, ['pr', 'checks', String(pr.number), '--json', 'name,state,link']).then((o) => JSON.parse(o) as CheckRow[], checkRowsOfError), () => restChecks(ghRun, d, pr.number))
      // CI가 돌지 않는 PR (바뀐 파일이 모두 워크플로 경로 밖): 빠른 검사를 지났으니 건너뜀 한 줄로 끝난 것으로 본다
      const outside = async () => {
        if (!profile.ciPaths) return false
        const files = (await git(dir, ['diff', '--name-only', 'origin/main...HEAD'])).split('\n').filter(Boolean)
        return files.length > 0 && !files.some((f) => ciCovers(f, profile.ciPaths!))
      }
      if (!rows.length && await outside()) return { pr: pr.number, checks: [{ name: t('CI 없음: 바뀐 파일이 모두 CI 경로 밖', 'No CI: every changed file is outside the CI paths'), state: 'SKIPPED' }], done: true, ok: true }
      const checks = rows.map((r) => ({ name: r.name, state: r.state.toUpperCase(), ...(r.link && { link: r.link }) }))
      let done = checks.length > 0 && checks.every((c) => DONE.has(c.state))
      let ok = done && checks.every((c) => OK.has(c.state))
      // 나온 검사가 모두 통과했어도(또는 아직 없어도) 시험 검사가 없으면 통과가 아니다 (12/25): main과 부딪혔으면 그렇다고 알리고(풀어야 CI가 시작한다), 아니면 CI가 아직 시작하지 않은 것으로 본다
      if (profile.testCheck && (ok || !checks.length) && !checks.some((c) => c.name === profile.testCheck) && !(ok && await outside())) {
        const v = await orRest(ghRun, d, async () => Mergeable.parse(JSON.parse(await ghRun(d, ['pr', 'view', String(pr.number), '--json', 'mergeable']))).mergeable, () => restMergeable(ghRun, d, pr.number)).catch(() => undefined)
        if (v === 'CONFLICTING') {
          return { pr: pr.number, checks, done: true, ok: false, conflict: true,
            log: `This pull request conflicts with main, so the test CI (${profile.testCheck}) did not start. Call app_sync to merge main, resolve and commit the conflicts, check, and call app_submit again.` }
        }
        done = false
        ok = false
      }
      let log: string | undefined
      const failed = checks.find((c) => done && !OK.has(c.state) && c.link)
      const run = failed?.link?.match(/\/actions\/runs\/(\d+)/)?.[1]
      if (run) log = await failedRun((args) => ghRun(at(dir), args), run)
      return { pr: pr.number, checks, done, ok, ...(log && { log }) }
    },
    async rerun(dir, checks) {
      const runs = [...new Set(checks.filter((c) => !OK.has(c.state)).flatMap((c) => c.link?.match(/\/actions\/runs\/(\d+)/)?.[1] ?? []))]
      if (!runs.length) throw new WorkbenchError(409, t('다시 돌릴 검사를 찾지 못했습니다', 'No check to run again was found'))
      for (const run of runs) await ghRun(at(dir), ['run', 'rerun', run, '--failed'])
    },
    async merge(dir, branch, o) {
      const pr = await prOf(dir, branch)
      if (!pr) throw new WorkbenchError(409, t('합칠 PR이 없습니다', 'There is no PR to merge'))
      // 합치는 순간의 PR이 바꾼 파일을 읽는다: 고위험 영역이면 사용자가 허락한 그 커밋만 (highRisk.ts, 12/1). 관문이 없는 앱은 전처럼 제목과 끝 커밋만 읽는다
      const v = profile.highRisk ? await prRisk(ghRun, at(dir), pr.number, profile.highRisk) : await headOf(dir, pr.number)
      mergeGuard(v.risk, o?.riskOk)
      const words = await keptWords(ghRun, at(dir), pr.number, v.title, o?.keep)
      // 글은 늘 앱이 넘긴다: GitHub이 지으면 브랜치 커밋의 이메일이 공개 글에 남는다 (squashText.ts, 12/29)
      const body = words.body[1] ?? await squashText(ghRun, at(dir), pr.number)
      const lifted = (profile.highRisk || takenRecord(dir)) && await readyToMerge(ghRun, at(dir), dir, pr.number, v.head)
      // 확인한 뒤 누가 더 올렸으면 합치지 않는다 (--match-head-commit). 업데이트 이력은 커밋 제목을 읽으므로 한국어 제목 그대로
      let sha: string | undefined
      try { sha = await mergeSteady(ghRun, at(dir), pr.number, { subject: `${words.title} (#${pr.number})`, body, head: v.head }, { ciOk: async () => (await this.checks(dir, branch)).ok, still: o?.still }) } catch (e) {
        // 합치지 못했으면 푼 초안을 되돌린다: 다른 이가 다 된 것으로 보지 않게
        if (lifted) await ghRun(at(dir), ['pr', 'ready', String(pr.number), '--undo']).catch(() => undefined)
        throw e
      }
      // 합친 커밋에 그대로 있을 때만 지운다: 그 뒤에 누가 더 올린 커밋을 잃지 않게
      await git(dir, ['push', `--force-with-lease=refs/heads/${branch}:${v.head}`, 'origin', `:refs/heads/${branch}`]).catch(() => undefined)
      // 같은 브랜치에서 다음 PR을 열 수 있다: 합친 PR의 표시만 지운다
      const kept = takenRecord(dir)
      if (kept) writeTaken(dir, { branch: kept.branch, taken: kept.taken })
      sha ??= MergeCommit.parse(await prView(ghRun, at(dir), pr.number, 'mergeCommit')).mergeCommit?.oid
      return { number: pr.number, sha: sha ?? '' }
    },
    async risk(dir, branch) {
      if (!profile.highRisk) return undefined
      const pr = await prOf(dir, branch)
      return pr && (await prRisk(ghRun, at(dir), pr.number, profile.highRisk)).risk
    },
    async conflicted(dir, branch) {
      const pr = await prOf(dir, branch)
      if (!pr) return false
      return Mergeable.parse(await prView(ghRun, at(dir), pr.number, 'mergeable')).mergeable === 'CONFLICTING'
    },
    async prMerged(dir, branch, number) {
      // 오래된 대화는 작업 폴더가 지워졌을 수 있다: 그때는 앱 저장소에서 묻는다 (11/20, 10/22 대화가 합쳐진 PR로 파일을 계속 잡음)
      const m = MergedPrs.parse(JSON.parse(await ghRun(at(dir), ['pr', 'list', '--state', 'merged', '--head', branch, '--json', 'number,mergeCommit']))).find((x) => number === undefined || x.number === number)
      return m && { number: m.number, sha: m.mergeCommit?.oid ?? '' }
    },
    async shot(dir, branch, name) {
      if (!profile.shotsWorkflow) throw new WorkbenchError(409, t('이 앱의 CI는 화면 그림을 찍지 않습니다. after 없이 보내세요', 'The CI of this app takes no screen pictures. Send without after'))
      return ciShot(ghRun, at(dir), base, { branch, workflow: profile.shotsWorkflow, name })
    },
  }
}

/** 예제 모드 · 테스트: git · gh 없이 빈 폴더와 정해 둔 PR */
export function sampleAppWork(base: string, sampleShots?: string): AppWork {
  return {
    async prepare(id) {
      const dir = path.join(base, id)
      fs.mkdirSync(dir, { recursive: true })
      return { dir, branch: appBranch(id) }
    },
    async open(id, o, use) {
      const at = await this.prepare(id)
      return use({ ...at, branch: o.branch ?? at.branch, ...(o.claim && { pr: { number: 234, url: 'https://github.com/emergence-project/emergence-workbench/pull/234' } }) })
    },
    async openPrs() { return [] },
    async dispose(dir) { for (const d of [dir, keptMockups(dir)]) fs.rmSync(d, { recursive: true, force: true }) },
    async submit() { return { number: 234, url: 'https://github.com/emergence-project/emergence-workbench/pull/234', created: true } },
    async lift() { return { number: 234, url: 'https://github.com/emergence-project/emergence-workbench/pull/234', head: '0'.repeat(40) } },
    async takeBack() { /* 예제에는 git이 없다 */ },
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

/**
 * 격리 안에서 다르게 돌아야 하는 것: 파일 감시는 폴링으로, pnpm은 명령 앞의 꾸러미 확인을 건너뛴다 (격리 안에서는 깔지 못한다).
 * 12/25 시험용 앱에서 막힌 둘 (명세 134):
 * - 깔린 pnpm과 package.json의 packageManager가 다르면 pnpm이 그 버전을 받으려고 저장소를 열다가 모든 명령이 실패한다: 깔린 pnpm으로 돌린다. 꾸러미는 앱이 깐다 (appInstall.ts)
 * - 저장소의 스크립트(와 그 시험)는 앱 설정 폴더를 읽는데 격리가 막는다: 작업 폴더 안의 빈 설정 폴더를 보게 한다 (.sandbox/는 git이 무시한다)
 */
const BOXED_ENV = { CHOKIDAR_USEPOLLING: '1', pnpm_config_verify_deps_before_run: 'false', npm_config_verify_deps_before_run: 'false', pnpm_config_pm_on_fail: 'ignore' }

/** 앱 고치기 대화의 환경: 대화마다 다른 화면 그림 포트, 맥의 Chrome (playwright 브라우저를 받지 않아도 되게),
 * 반 크기 그림(SHOTS_SCALE=1: 에이전트가 읽는 그림 한 장이 약 3천 → 1.2천 토큰, 11/23. 전후 그림은 CI 산출물이라 그대로 2배) */
export function appEnv(id: string, dir?: string): Record<string, string> {
  const n = parseInt(crypto.createHash('sha1').update(id).digest('hex').slice(0, 6), 16)
  const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  return { SHOTS_PORT: String(8200 + (n % 600)), SHOTS_SCALE: '1', ...(!process.env.CHROMIUM_PATH && fs.existsSync(chrome) && { CHROMIUM_PATH: chrome }), ...(dir && boxedClone(dir) && { ...BOXED_ENV, RW_CONFIG_DIR: path.join(dir, '.sandbox', 'agent-config') }) }
}
