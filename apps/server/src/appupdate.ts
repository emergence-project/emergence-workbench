import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import YAML from 'yaml'
import { git as gitAt } from './git.js'
import { withRepoLock } from './repoLock.js'
import { HERE, t } from './i18n.js'
import { fetchProblem, rebaseAside } from './gitsync.js'

const exec = promisify(execFile)

/**
 * 앱(research-workspace) 자신의 업데이트. 설정 화면에서 "GitHub에 새 버전이 있는지" 보고 바로 반영한다.
 * 맥에서 고치는 것은 피드백(feedback/)뿐이고 코드는 클라우드에서 고친다는 운영 방식에 맞춘다:
 * - feedback/ 밖의 추적 파일이 바뀌어 있거나, feedback/ 밖을 고친 로컬 커밋이 있으면 손대지 않고 멈춘다.
 * - feedback/의 새 코멘트는 먼저 커밋해 GitHub 쪽 새 커밋 위에 얹고(rebase) 함께 올린다.
 */
export interface AppStatus {
  /** 지금 돌고 있는 코드의 커밋 */
  running: string
  /** 저장소의 현재 커밋 (받았지만 아직 다시 시작하지 않았으면 running과 다르다) */
  head: string
  branch: string | null
  upstream: string | null
  /** GitHub에만 있는 커밋 수 */
  behind: number
  /** 업데이트를 막는 이유. 없으면 null */
  blocked: string | null
  /** 막는 것이 파일이면: 이 컴퓨터에서 고친 파일(edited) 또는 이 컴퓨터에만 있는 커밋이 바꾼 파일(commits). files는 처음 10개, total은 모두 */
  blockedBy?: { kind: 'edited' | 'commits'; files: string[]; total: number }
  /** 받을 것이 있는데 막힌 것을 자동 업데이트가 처음 본 때와, 알릴 만큼 지났는지 (routes/settings.ts가 채운다, appUpdateStuck.ts) */
  blockedSince?: string
  blockedLong?: boolean
  fetchError?: string
  /** 최근 GitHub 커밋 제목 (behind만큼, 최대 10개) */
  incoming: string[]
  /** 이번 업데이트로 처리 기록이 새로 생기거나 바뀐 피드백 (지금 도는 버전과 받을 버전의 feedback/status.yaml 비교) */
  resolved: ResolvedFeedback[]
  /** 받은 커밋(head)을 미리 빌드해 두어 다시 시작만 하면 되는지 */
  prepared: boolean
  /** 도는 커밋이 최신이지만 그 커밋의 설치나 빌드가 끝났다는 기록이 없다: 업데이트가 둘을 다시 한다 (readyOf) */
  unfinished?: boolean
  /** 이 서버 프로세스가 켜질 때의 커밋. 화면만 바꿔 끼우면 running만 바뀌고 이것은 그대로다 (routes/settings.ts가 채운다) */
  started?: string
  /** 다시 시작이 일하는 에이전트 대화를 기다리는 중이면 그 대화 수 (routes/settings.ts가 채운다) */
  waitingAgents?: number
  /** 그 기다림의 상한이 되는 때 (routes/settings.ts가 채운다) */
  waitingUntil?: string
}

export interface ResolvedFeedback {
  /** status.yaml의 키 (날짜 시각 부위) */
  key: string
  state: string
  /** 교정한 원문 (없으면 읽어 낸 요구) */
  text: string
  /** 무엇을 했는지 / 답 */
  note?: string
}

const FEEDBACK = 'feedback'
const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' }
const firstLine = (e: unknown) => String((e as { stderr?: string }).stderr || (e as Error).message || e).split('\n').find((l) => l.trim()) ?? t('알 수 없는 오류', 'Unknown error')

const git = (root: string, ...args: string[]) => gitAt(root, args)

type StatusMap = Record<string, { state?: unknown; clean?: unknown; understood?: unknown; note?: unknown }>
async function statusAt(root: string, rev: string): Promise<StatusMap> {
  try {
    const doc = YAML.parse(await git(root, 'show', `${rev}:${FEEDBACK}/status.yaml`))
    return doc && typeof doc === 'object' ? doc as StatusMap : {}
  } catch {
    return {}
  }
}

/** from에서 to 사이에 반영·답변·보류로 기록이 생기거나 state·note가 바뀐 피드백 */
async function resolvedBetween(root: string, from: string, to: string): Promise<ResolvedFeedback[]> {
  const [a, b] = await Promise.all([statusAt(root, from), statusAt(root, to)])
  const out: ResolvedFeedback[] = []
  for (const [key, v] of Object.entries(b)) {
    if (!v || typeof v.state !== 'string') continue
    const old = a[key]
    if (old && old.state === v.state && old.note === v.note) continue
    // 승인으로 옮긴 것은 분류만 바뀐 것이라 "업데이트로 바뀐 것"에 넣지 않는다
    if (old && v.state === '승인') continue
    const text = typeof v.clean === 'string' ? v.clean : typeof v.understood === 'string' ? v.understood : key
    out.push({ key, state: v.state, text, ...(typeof v.note === 'string' ? { note: v.note } : {}) })
  }
  return out
}

/** 빌드 오류에서 이유 한 줄: vite는 "error during build:" 다음 줄에 이유를 적는다 */
export function buildReason(e: unknown): string {
  const { stderr = '', stdout = '' } = e as { stderr?: string; stdout?: string }
  const lines = `${stderr}\n${stdout}`.split('\n').map((l) => l.trim()).filter(Boolean)
  const at = lines.findIndex((l) => /^error during build:?$/i.test(l))
  return at >= 0 && lines[at + 1] ? lines[at + 1]! : firstLine(e)
}

const outsideFeedback = (paths: string[]) => paths.filter((p) => p && !p.startsWith(`${FEEDBACK}/`))
/** 앱이 돌면서 읽지도 빌드하지도 않는 파일: 이 컴퓨터에서 고쳐 두어도 자동 업데이트를 막지 않는다 (12/8, 결정 기록 12/10). 지침(AGENTS.md · .agents/의 rules · skills)은 대화마다 읽으므로 넣지 않는다 */
const NOT_APP = [/^docs\//, /^\.agents\/(goals|specs)\//, /^\.agents\/decisions\.md$/, /^\.github\//, /^(?!AGENTS\.md$)[^/]+\.md$/]
export const notApp = (p: string): boolean => NOT_APP.some((r) => r.test(p))

/**
 * 화면은 몇 분마다, 그리고 설정 화면과 제목줄이 동시에 확인을 부른다. 같은 저장소의 fetch가 겹치면
 * git 잠금 오류가 나므로, 진행 중인 fetch는 함께 기다린다.
 */
const fetching = new Map<string, Promise<string | undefined>>()
/** 이름 풀기 · 연결 실패처럼 잠깐 끊긴 네트워크 (12/8 피드백: 앱과 상관없는 일로 업데이트가 막혀 보였다) */
export const isNetworkError = (raw: string) => /could not resolve host|network is unreachable|timed out|connection (refused|reset)|failed to connect/i.test(raw)
/** 네트워크가 잠깐 끊겼으면 이만큼 기다렸다가 한 번 더 받아 본다 */
export const NET_RETRY_MS = { value: 5_000 }
function fetchOnce(root: string, remote: string): Promise<string | undefined> {
  const key = `${root}\0${remote}`
  let run = fetching.get(key)
  if (!run) {
    const once = () => git(root, 'fetch', '--quiet', remote).then(() => undefined, (e) => firstLine(e))
    // 한 번 더 해도 안 되면 쉬운 말로 알린다: 다음 확인(몇 분 뒤)에 저절로 다시 받는다
    run = once().then(async (err) => err && isNetworkError(err) ? new Promise<string | undefined>((r) => setTimeout(() => r(once()), NET_RETRY_MS.value)) : err)
      .then((err) => err && isNetworkError(err) ? t(`${fetchProblem(err)}. 다음 확인 때 저절로 다시 받습니다`, `${fetchProblem(err)}. It tries again at the next check`) : err)
      .finally(() => fetching.delete(key))
    fetching.set(key, run)
  }
  return run
}

async function inspect(root: string, running: string, fetch: boolean): Promise<AppStatus> {
  const head = await git(root, 'rev-parse', 'HEAD')
  let branch: string | null = null
  let upstream: string | null = null
  try {
    branch = await git(root, 'rev-parse', '--abbrev-ref', 'HEAD')
    upstream = await git(root, 'rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}')
  } catch {
    return { running, head, branch, upstream: null, behind: 0, blocked: t('이 브랜치가 GitHub 브랜치를 추적하지 않습니다', 'This branch does not track a GitHub branch'), incoming: [], resolved: [], prepared: false }
  }
  let fetchError: string | undefined
  if (fetch) fetchError = await fetchOnce(root, upstream.split('/')[0]!)
  const behind = Number(await git(root, 'rev-list', '--count', 'HEAD..@{upstream}'))
  // 합치기 커밋(Merge pull request …)은 내용이 없어 뺀다
  // 받기 전이면 GitHub에만 있는 것, 받아 두었으면(다시 시작 전) 지금 도는 버전 뒤의 것
  const range = behind ? 'HEAD..@{upstream}' : head !== running ? `${running}..${head}` : null
  const incoming = range ? (await git(root, 'log', '--no-merges', '--format=%s', '-n', '10', range).catch(() => '')).split('\n').filter(Boolean) : []
  // 지금 도는 버전에서 받을(또는 받아 두고 아직 다시 시작하지 않은) 버전까지 처리된 피드백
  const target = behind ? '@{upstream}' : head
  const resolved = target === running ? [] : await resolvedBetween(root, running, target)

  // 앱이 읽지 않는 파일(문서 · 목표 문서 · 맨 위의 .md · CI 설정)을 이 컴퓨터에서 고친 것은 막지 않는다 (12/8 사용자 결정: README.md 하나로 업데이트가 멈췄다).
  // 받을 새 버전이 같은 파일을 고치면 git이 덮어쓰지 않으려고 멈추므로 그때만 막는다
  const upstreamFiles = behind ? new Set((await git(root, 'diff', '--name-only', 'HEAD', '@{upstream}')).split('\n')) : new Set<string>()
  const changed = outsideFeedback((await git(root, 'diff', '--name-only', 'HEAD')).split('\n')).filter((p) => !notApp(p) || upstreamFiles.has(p))
  const localCommits = outsideFeedback((await git(root, 'diff', '--name-only', '@{upstream}...HEAD')).split('\n'))
  const blocked = changed.length
    ? t(`${HERE.ko}에서 고친 파일이 있어 자동으로 받지 않습니다: ${changed.slice(0, 3).join(', ')}${changed.length > 3 ? ` 외 ${changed.length - 3}개` : ''}`, `Not pulling automatically because files were edited on ${HERE.en}: ${changed.slice(0, 3).join(', ')}${changed.length > 3 ? ` and ${changed.length - 3} more` : ''}`)
    : localCommits.length
      ? t(`${HERE.ko}에만 있는 커밋이 코드를 바꿔 자동으로 받지 않습니다 (${localCommits.slice(0, 3).join(', ')}). 터미널에서 git pull로 합쳐 주세요`, `Not pulling automatically because commits only on ${HERE.en} change the code (${localCommits.slice(0, 3).join(', ')}). Merge them with git pull in a terminal`)
      : null
  const files = changed.length ? changed : localCommits
  const blockedBy: AppStatus['blockedBy'] = files.length ? { kind: changed.length ? 'edited' : 'commits', files: files.slice(0, 10), total: files.length } : undefined
  const unfinished = head === running && await readyOf(root) !== head
  const prepared = (head !== running || unfinished) && behind === 0 && nextBuildOf(root) === head
  return { running, head, branch, upstream, behind, blocked, ...(blockedBy && { blockedBy }), fetchError, incoming, resolved, prepared, ...(unfinished && { unfinished }) }
}

export function appStatus(root: string, running: string, opts: { fetch?: boolean } = {}): Promise<AppStatus> {
  return inspect(root, running, !!opts.fetch)
}

export interface UpdateSteps {
  /** 의존성 설치 (package.json·잠금 파일이 바뀌었을 때만) */
  install(root: string): Promise<void>
  /** 화면 빌드: 지금 내보내는 apps/web/dist는 그대로 두고 apps/web/dist-next에 만든다 (다시 시작할 때 바꿔 단다) */
  build(root: string): Promise<void>
  /** 서비스 다시 시작. 서비스로 돌고 있지 않으면 false */
  restart(): boolean
  /** 스스로 다시 시작할 수 있는지 (launchd 서비스로 돌 때만). 자동 업데이트는 이때만 돈다 */
  canRestart(): boolean
}

/**
 * 미리 빌드한 화면 (10/9 자동 업데이트): 받은 새 커밋의 화면을 dist-next에 빌드하고 그 커밋을 .commit에 적는다.
 * 지금 도는 서버는 계속 dist를 내보내므로, 창을 새로 읽어도 옛 서버와 새 화면이 섞이지 않는다.
 * 서버가 그 커밋으로 다시 켜질 때 promoteNextBuild가 dist-next를 dist로 바꿔 단다.
 */
const NEXT_DIR = 'apps/web/dist-next'
const nextMarker = (root: string) => path.join(root, NEXT_DIR, '.commit')
export function nextBuildOf(root: string): string | null {
  try { return fs.readFileSync(nextMarker(root), 'utf8').trim() || null } catch { return null }
}

/**
 * 설치와 빌드가 모두 끝나 화면까지 바꿔 단 마지막 커밋 (12/26 피드백). 받기는 코드를 먼저 옮기므로, 설치나 빌드가 실패한 뒤 앱이 다시 켜지면
 * 도는 커밋만으로는 끝난 업데이트와 구별할 수 없다. git 폴더 안에 두어 앱 폴더의 고친 파일로 보이지 않고, 손으로 다시 빌드해도(dist를 비움) 남는다.
 * 기록이 없거나 읽지 못하면 null: 끝났다고 보지 않고 설치와 빌드를 다시 한다
 */
const readyFile = async (root: string) => path.join(await git(root, 'rev-parse', '--absolute-git-dir'), 'rw-update-ready')
export async function readyOf(root: string): Promise<string | null> {
  try { return fs.readFileSync(await readyFile(root), 'utf8').trim() || null } catch { return null }
}
export async function recordReady(root: string, commit: string): Promise<void> {
  fs.writeFileSync(await readyFile(root), `${commit}\n`)
}

/** from 뒤로 의존성(package.json · 잠금 파일)이 바뀌었는지. 어디까지 설치했는지 모르면(null, 없어진 커밋) 바뀐 것으로 본다 */
async function depsChanged(root: string, from: string | null, to: string): Promise<boolean> {
  if (!from) return true
  try {
    return !!(await git(root, 'diff', '--name-only', from, to, '--', 'package.json', 'pnpm-lock.yaml', '*/package.json', '*/*/package.json')).trim()
  } catch { return true }
}

/** 서버가 켜질 때: 지금 커밋으로 미리 빌드해 둔 화면이 있으면 dist로 바꿔 달고, 설치와 빌드가 끝났다고 적는다. 바꿔 달았으면 true */
export async function promoteNextBuild(root: string, running: string): Promise<boolean> {
  if (nextBuildOf(root) !== running) return false
  swapNextBuild(root, false)
  await recordReady(root, running)
  return true
}

/**
 * dist-next를 dist로 바꿔 단다. keepAssets면 옛 dist의 assets/ 조각(이름에 해시가 붙어 겹치지 않는다)을 새 dist에 남겨,
 * 아직 옛 화면을 연 창이 나중에 읽는 조각도 찾게 한다 (서버를 다시 켜지 않고 바꿔 끼울 때)
 */
export function swapNextBuild(root: string, keepAssets: boolean): void {
  const next = path.join(root, NEXT_DIR)
  const dist = path.join(root, 'apps/web/dist')
  const old = path.join(root, 'apps/web/dist-old')
  fs.rmSync(nextMarker(root), { force: true })
  fs.rmSync(old, { recursive: true, force: true })
  if (fs.existsSync(dist)) fs.renameSync(dist, old)
  fs.renameSync(next, dist)
  const oldAssets = path.join(old, 'assets')
  if (keepAssets && fs.existsSync(oldAssets)) {
    fs.mkdirSync(path.join(dist, 'assets'), { recursive: true })
    for (const f of fs.readdirSync(oldAssets)) {
      const to = path.join(dist, 'assets', f)
      if (!fs.existsSync(to)) fs.renameSync(path.join(oldAssets, f), to)
    }
  }
  fs.rmSync(old, { recursive: true, force: true })
}

/**
 * 서버를 다시 켜지 않고 화면만 바꿔 끼워도 되는 파일 (11/19 사용자 결정 "앱에서 에이전트가 동작하면서 앱이 업데이트"):
 * 화면 코드(apps/web, package.json은 빼고), 문서, 목표 문서(.agents/goals/, 12/5 사용자 결정) · 작업 명세(.agents/specs/, 12/9) · 결정 기록(.agents/decisions.md, 12/10),
 * 지침(AGENTS.md · .agents/의 rules · skills: 서버는 대화마다 새로 읽고 화면은 빌드할 때 묶는다), 피드백, CI 설정, 맨 위의 .md. 서버가 돌면서 읽는 코드(apps/server · packages · scripts)와
 * 의존성(package.json · 잠금 파일)이 하나라도 바뀌면 다시 시작한다.
 */
const WEB_ONLY = [/^apps\/web\/(?!package\.json$)/, /^\.agents\/(rules|skills)\//, /^docs\//, /^\.agents\/(goals|specs)\//, /^\.agents\/decisions\.md$/, /^feedback\//, /^\.github\//, /^[^/]+\.md$/]
export const webOnlyPaths = (paths: string[]): boolean => paths.filter(Boolean).every((p) => WEB_ONLY.some((r) => r.test(p)))

export class UpdateError extends Error {}

/** swapped: 화면만 바뀐 새 버전이라 다시 시작하지 않고 화면을 바꿔 끼웠다 (status.running이 새 커밋) */
export interface UpdateResult { status: AppStatus; restarting: boolean; message: string; swapped?: boolean }

/**
 * GitHub의 새 커밋을 받아 의존성·화면을 갖추고 다시 시작한다. 받을 것이 없어도 아직 반영 안 된 커밋이 있으면 다시 시작한다.
 * restart: false면 받고 빌드까지만 한다 (자동 업데이트: 다시 시작은 쉴 때나 레일 아래 받기 버튼으로, AppUpdate.tsx AppUpdateRail)
 */
export function updateApp(root: string, running: string, steps: UpdateSteps, opts: { restart?: boolean } = {}): Promise<UpdateResult> {
  return withRepoLock(root, () => updateAppNow(root, running, steps, opts.restart ?? true))
}

async function updateAppNow(root: string, running: string, steps: UpdateSteps, restart: boolean): Promise<UpdateResult> {
  const before = await inspect(root, running, true)
  if (before.fetchError) throw new UpdateError(t(`GitHub를 확인하지 못했습니다: ${before.fetchError}`, `Could not check GitHub: ${before.fetchError}`))
  if (before.blocked) throw new UpdateError(before.blocked)

  if (before.behind > 0) {
    // 새 피드백은 먼저 커밋해 두어야 한다 (feedback/ 밖은 inspect가 이미 확인했다: 앱과 상관없는 파일만 남을 수 있다)
    if (await git(root, 'status', '--porcelain', '--', FEEDBACK)) {
      await git(root, 'add', '--', FEEDBACK)
      await git(root, 'commit', '--only', '-m', 'Add app feedback', '--', FEEDBACK)
    }
    const ahead = Number(await git(root, 'rev-list', '--count', '@{upstream}..HEAD'))
    try {
      // 앱과 상관없는 고친 파일이 남아 있을 수 있다. 치우지 않고 그 자리에 둔 채 옮긴다 (gitsync.ts rebaseAside. 받을 버전이 같은 파일을 고치면 inspect가 이미 막았다)
      if (ahead > 0) await rebaseAside(root, '@{upstream}')
      else await git(root, 'merge', '--ff-only', '--quiet', '@{upstream}')
    } catch (e) {
      throw new UpdateError(t(`받아오지 못했습니다. 아무것도 바꾸지 않았습니다: ${firstLine(e)}`, `Could not pull. Nothing was changed: ${firstLine(e)}`))
    }
    if (ahead > 0) await git(root, 'push', '--quiet').catch(() => undefined) // 피드백은 다음에 다시 올려도 된다
  }

  const head = await git(root, 'rev-parse', 'HEAD')
  const ready = await readyOf(root)
  if (head === running && ready === head) return { status: await inspect(root, running, false), restarting: false, message: t('이미 최신입니다', 'Already up to date') }
  // 도는 커밋이 아니라 설치가 끝난 커밋과 비교한다: 설치가 실패한 채 다시 켜졌으면 도는 커밋에는 그 의존성이 이미 들어 있다
  const deps = await depsChanged(root, ready, head)
  if (nextBuildOf(root) !== head) {
    try {
      if (deps) await steps.install(root)
      fs.rmSync(nextMarker(root), { force: true })
      await steps.build(root)
      fs.mkdirSync(path.dirname(nextMarker(root)), { recursive: true })
      fs.writeFileSync(nextMarker(root), `${head}\n`)
    } catch (e) {
      throw new UpdateError(t(`코드는 받았지만 ${deps ? '설치·' : ''}빌드에 실패했습니다. 지금 앱은 이전 버전으로 계속 돕니다: ${buildReason(e)}`, `The code was pulled, but the ${deps ? 'install or ' : ''}build failed. The app keeps running the previous version: ${buildReason(e)}`))
    }
  }
  // 화면만 바뀌었으면 서버를 다시 켜지 않는다: 에이전트 대화와 처리 중인 일이 그대로 이어진다. 의존성을 새로 깔았으면 도는 서버가 옛것을 쥐고 있어 다시 켠다
  if (!deps && webOnlyPaths((await git(root, 'diff', '--name-only', running, head)).split('\n'))) {
    swapNextBuild(root, true)
    await recordReady(root, head)
    return { status: await inspect(root, head, false), restarting: false, swapped: true, message: t('화면만 바뀐 새 버전이라 다시 시작하지 않고 바꿨습니다', 'Only the screens changed, so they were swapped in without a restart') }
  }
  if (!restart) return { status: await inspect(root, running, false), restarting: false, message: t('새 버전을 받아 두었습니다. 다시 시작하면 반영됩니다', 'The new version is ready. Restart to apply it') }
  const restarting = steps.restart()
  return {
    status: await inspect(root, running, false), restarting,
    message: restarting ? t('업데이트했습니다. 앱이 다시 시작됩니다', 'Updated. The app is restarting') : t('업데이트했습니다. 터미널에서 앱(pnpm start)을 다시 시작하면 반영됩니다', 'Updated. Restart the app (pnpm start) in a terminal to apply it'),
  }
}

/** 실제 맥에서 쓰는 단계: pnpm으로 설치·빌드하고, 백그라운드 서비스면 launchd에 다시 시작을 맡긴다 */
export const macSteps = (serviceLabel = 'com.research-workspace.app'): UpdateSteps => ({
  async install(root) { await exec('pnpm', ['install', '--frozen-lockfile'], { cwd: root, timeout: 600_000, env }) },
  async build(root) { await exec('pnpm', ['--filter', '@rw/web', 'exec', 'vite', 'build', '--outDir', 'dist-next', '--emptyOutDir'], { cwd: root, timeout: 600_000, env }) },
  // launchd가 띄운 서비스일 때만 (터미널의 pnpm start는 사용자가 다시 켠다)
  canRestart: () => process.env.XPC_SERVICE_NAME === serviceLabel && typeof process.getuid === 'function',
  restart() {
    if (!this.canRestart()) return false
    // 응답을 보낸 뒤에 스스로를 다시 시작한다. 서비스는 KeepAlive라 꺼져도 다시 켜진다
    spawn('/bin/zsh', ['-c', `sleep 1; launchctl kickstart -k gui/${process.getuid!()}/${serviceLabel}`], { detached: true, stdio: 'ignore' }).unref()
    return true
  },
})

export interface AppInfo {
  /** 지금 도는 버전: 번호(1.11 꼴), 커밋과 그 날짜 */
  version: { pr?: number; commit: string; date: string }
  /** 앱 코드가 있는 폴더 */
  root: string
  branch: string | null
  /** 받는 곳 (GitHub 주소) */
  remote: string | null
  /** 업데이트 이력: 지금 버전까지 합쳐진 최근 변경, 최근 것부터 (피드백 올리기 커밋은 뺀다) */
  history: { commit: string; time: string; title: string; pr?: number; aboutSame?: string }[]
}

const isFeedbackUpload = (subject: string) => /^Add app feedback\b/.test(subject)

/** 커밋 제목에서 PR 번호와 내용: 합치기(squash)는 "제목 (#n)", 합치기 커밋은 "Merge pull request #n …" 다음 줄이 제목 */
export function parseSubject(subject: string, body = ''): { title: string; pr?: number } {
  const squash = /^(.*?)\s*\(#(\d+)\)\s*$/.exec(subject)
  if (squash) return { title: squash[1]!, pr: Number(squash[2]) }
  const merge = /^Merge pull request #(\d+)\b/.exec(subject)
  if (merge) return { title: body.split('\n').find((l) => l.trim())?.trim() || subject, pr: Number(merge[1]) }
  return { title: subject }
}

/** git 원격 주소 → 웹 주소 (git@github.com:a/b.git → https://github.com/a/b) */
export function webRemote(url: string): string {
  return url.trim().replace(/^git@github\.com:/, 'https://github.com/').replace(/\.git$/, '')
}

/**
 * 앱 저장소의 새 이슈 주소 (피드백 모드 "GitHub에 보내기", 2026-10-08 결정 .agents/reference/maintaining.md).
 * github.com 저장소일 때만. 다른 곳이면 null
 */
export async function appIssuesUrl(root: string): Promise<string | null> {
  const url = await git(root, 'remote', 'get-url', 'origin').catch(() => '')
  const web = url ? webRemote(url) : ''
  return /^https:\/\/github\.com\/[^/]+\/[^/]+$/.test(web) ? `${web}/issues/new` : null
}

/**
 * 화면을 바꾸고도 소개를 고치지 않은 PR이 커밋 메시지에 적는 줄 (10/15 "소개와 업데이트 1대1", scripts/ci/check-about.mjs).
 * "소개: 그대로 — 이유" 꼴이고 이유를 돌려준다(없으면 빈 글). 없으면 null
 */
export function aboutSameNote(messages: string): string | null {
  const m = /^(?:소개: 그대로|About: unchanged)\s*(?:[—–:-]\s*)?(.*)$/m.exec(messages)
  return m ? m[1]!.trim() : null
}

/**
 * 설정 › 앱 기본정보 (10/4 18:17 "앱 기본정보로 바꾸고, 앱에 대한 버젼관리와 함께 기본정보를 기술해줘").
 * pr를 주면 그 PR이 든 줄까지 읽는다(소개 절의 "업데이트 #n"에서 온 경우, 400줄까지)
 */
export async function appInfo(root: string, running: string, limit = 20, pr?: number): Promise<AppInfo> {
  const date = await git(root, 'show', '-s', '--format=%cs', running).catch(() => '')
  const branch = await git(root, 'rev-parse', '--abbrev-ref', 'HEAD').catch(() => null)
  const url = await git(root, 'remote', 'get-url', 'origin').catch(() => '')
  const remote = url ? webRemote(url) : null
  // 최근 400개의 제목만 읽는다 (몸말은 합치기 커밋의 PR 제목이 필요할 때만 따로 읽는다)
  const log = await git(root, 'log', '--first-parent', '-n', '400', '--date=format-local:%Y-%m-%d %H:%M', '--format=%H%x09%cd%x09%s', running).catch(() => '')
  const commits = log.split('\n').filter(Boolean)
    .map((l) => { const [commit, time, ...rest] = l.split('\t'); return { commit: commit!, time: time!, subject: rest.join('\t') } })
    .filter((c) => !isFeedbackUpload(c.subject))
  const recent = commits // 최근 것부터 (git log 차례)
  // 버전 = 지금 도는 커밋의 업데이트 번호(PR). 세는 번호(1.580 꼴)는 12/1에 없앴다 (사용자 결정 「버전은 낱개 업데이트로」)
  // 피드백 올리기 커밋은 이력에서 빠지므로, 지금 커밋이 그것이면 그 앞의 마지막 업데이트를 쓴다
  const head = recent.find((c) => c.commit.startsWith(running) || running.startsWith(c.commit)) ?? recent[0]
  const nowPr = head ? parseSubject(head.subject).pr : undefined
  if (pr) {
    const at = recent.findIndex((c) => parseSubject(c.subject).pr === pr || c.subject.startsWith(`Merge pull request #${pr} `))
    if (at >= limit) limit = Math.min(at + 1, 400)
  }
  const history = await Promise.all(recent.slice(0, limit).map(async (c) => {
    const merge = /^Merge pull request #/.test(c.subject)
    const body = merge ? await git(root, 'show', '-s', '--format=%b', c.commit).catch(() => '') : ''
    const subject = parseSubject(c.subject, body)
    // 그 PR의 커밋 메시지들 (합치기 커밋은 둘째 부모 쪽, squash는 그 커밋 하나)
    const messages = !subject.pr ? '' : merge
      ? await git(root, 'log', '--format=%B', `${c.commit}^1..${c.commit}^2`).catch(() => '')
      : await git(root, 'show', '-s', '--format=%B', c.commit).catch(() => '')
    const same = aboutSameNote(messages)
    return { commit: c.commit.slice(0, 7), time: c.time, ...subject, ...(same !== null && { aboutSame: same }) }
  }))
  return { version: { ...(nowPr !== undefined && { pr: nowPr }), commit: running.slice(0, 7), date }, root, branch, remote, history }
}
