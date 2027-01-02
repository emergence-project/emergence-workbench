import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import { execFile } from 'node:child_process'
import { appGithubToken, git as gitAt, gitRun, GIT_TIMEOUT } from './git.js'
import { withRepoLock } from './repoLock.js'
import { feedbackMergeFor } from './feedbackMerge.js'
import { t } from './i18n.js'
import { publishPaths } from './pathsync.js'

/**
 * 사용자 개인 저장소 (2026-10-08 결정): 앱 저장소는 공개하고, 사용자마다 비공개 개인 저장소에
 * 앱 설정 · 맥에만 있는 workbench/ (backup.ts) · 앱 피드백(feedback/)을 둔다.
 * 피드백은 설정 폴더의 `personal/` 사본에 쌓고, 그 사본에서 feedback/만 올린다(pathsync.ts).
 */

/** GitHub가 받는 파일 한도(100MB)보다 조금 작게. 넘는 파일은 올리지 않고 알린다 */
export const BIG_FILE = 95 * 1024 * 1024

const git = (cwd: string, args: string[]) => gitAt(cwd, args, { timeout: GIT_TIMEOUT.backup })
async function originOf(dir: string): Promise<string | null> {
  try { return (await git(dir, ['remote', 'get-url', 'origin'])) || null } catch { return null }
}

/**
 * 개인 저장소 주소. 차례대로: RW_PERSONAL_REMOTE · RW_BACKUP_REMOTE, 설정(config.yaml)의 personalRepo,
 * 이미 받아 둔 개인 저장소 사본(설정 폴더 personal/)이나 백업 사본(backup/)의 origin.
 * 앱 저장소 주소에서 짐작하지 않는다: 설정하지 않으면 null(꺼짐).
 * (10/21 맥미니: personal/ 사본은 있는데 config.yaml이 없어 꺼진 것으로 보고 받지도 올리지도 않았다)
 */
export async function personalRemote(configDir: string): Promise<string | null> {
  const fromEnv = process.env.RW_PERSONAL_REMOTE || process.env.RW_BACKUP_REMOTE
  if (fromEnv) return fromEnv
  try {
    const doc = YAML.parse(fs.readFileSync(path.join(configDir, 'config.yaml'), 'utf8')) as { personalRepo?: unknown } | null
    if (typeof doc?.personalRepo === 'string' && doc.personalRepo.trim()) return doc.personalRepo.trim()
  } catch { /* 설정 파일이 없거나 읽지 못하면 다음 차례 */ }
  for (const copy of ['personal', 'backup']) {
    if (!fs.existsSync(path.join(configDir, copy, '.git'))) continue
    const o = await originOf(path.join(configDir, copy))
    if (o) return o
  }
  return null
}

/**
 * 개인 저장소 사본을 준비한다. 이미 있으면 그대로 둔다.
 * 폴더에 파일이 있는데 git이 아니면(받지 못한 사이에 피드백을 남긴 경우) 그 파일을 잃지 않게
 * .git만 받아 붙이고, 이 폴더에 없는 GitHub 파일만 꺼낸다. 남긴 파일은 바뀐 것으로 남아 다음 올리기 때 올라간다.
 */
export async function ensurePersonalClone(dir: string, remote: string): Promise<void> {
  if (fs.existsSync(path.join(dir, '.git'))) return
  const hasFiles = fs.existsSync(dir) && fs.readdirSync(dir).length > 0
  fs.mkdirSync(path.dirname(dir), { recursive: true })
  if (!hasFiles) {
    fs.rmSync(dir, { recursive: true, force: true })
    await gitRun(['clone', '--quiet', remote, dir], { timeout: GIT_TIMEOUT.clone })
    return
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-personal-'))
  try {
    await gitRun(['clone', '--quiet', '--no-checkout', remote, tmp], { timeout: GIT_TIMEOUT.clone })
    fs.renameSync(path.join(tmp, '.git'), path.join(dir, '.git'))
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
  await git(dir, ['reset', '--quiet'])
  const missing = (await git(dir, ['ls-files', '--deleted'])).split('\n').filter(Boolean)
  if (missing.length) await git(dir, ['checkout', '--', ...missing])
}

/**
 * 앱을 열기 전에 받아야 하나 (명세 141). 사본이 없거나(첫 실행), 옛 피드백을 옮길 것이 있거나(받은 것과 겹치는지 견준다),
 * 피드백을 다른 폴더에 두어 연 뒤에 받을 길이 없을 때만 기다린다. 그 밖에는 있는 사본으로 앱을 먼저 연다
 */
export const pullsBeforeOpening = (dir: string, o: { waiting: readonly string[]; elsewhere: boolean }): boolean =>
  o.elsewhere || !fs.existsSync(path.join(dir, '.git')) || o.waiting.some((f) => fs.existsSync(f))

/**
 * GitHub의 새 내용(에이전트가 적은 처리 기록 feedback/status.yaml 등)을 사본에 받는다.
 * 앞으로 감기만 되면 감고, 아니면 합친다. 합치다 부딪히면 그만두고(사본은 그대로) 오류를 돌려준다.
 */
export function pullPersonal(dir: string): Promise<{ ok: boolean; error?: string }> {
  return withRepoLock(dir, () => pullNow(dir))
}

async function pullNow(dir: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await git(dir, ['fetch', '--quiet', 'origin'])
    const upstream = await git(dir, ['rev-parse', '--verify', '--quiet', '@{upstream}']).catch(() => '')
    if (!upstream) return { ok: true }
    try {
      await git(dir, ['merge', '--ff-only', '--quiet', '@{upstream}'])
    } catch {
      const as = ['-c', 'user.name=research-workspace', '-c', 'user.email=research-workspace@localhost']
      try {
        await git(dir, [...as, 'merge', '--no-edit', '--quiet', '@{upstream}'])
      } catch (e) {
        // 줄 단위로 부딪힌 피드백 파일은 항목 단위로 합쳐 본다 (10/22: 두 맥이 같은 날짜 파일 끝에 덧붙이면 멈췄다)
        if (!await resolveFeedbackConflicts(dir)) {
          await git(dir, ['merge', '--abort']).catch(() => undefined)
          throw e
        }
        await git(dir, [...as, 'commit', '--no-edit', '--quiet'])
      }
    }
    return { ok: true }
  } catch (e) {
    return { ok: false, error: String((e as { stderr?: string }).stderr || (e as Error).message).split('\n')[0] }
  }
}

/**
 * 합치다 멈춘 사본에서 부딪힌 파일을 feedbackMerge.ts로 합쳐 올려 둔다(git add). 모두 합쳤으면 true.
 * 피드백 파일이 아니거나, 한쪽이 지웠거나, 같은 항목의 같은 칸을 서로 다르게 고쳤으면 false (아무것도 쓰지 않는다)
 */
async function resolveFeedbackConflicts(dir: string): Promise<boolean> {
  const files = (await git(dir, ['diff', '--name-only', '--diff-filter=U', '-z']).catch(() => '')).split('\0').filter(Boolean)
  if (!files.length) return false
  const stage = (n: number, f: string) => gitRun(['-C', dir, 'show', `:${n}:${f}`], { timeout: GIT_TIMEOUT.backup }).catch(() => null)
  const out = new Map<string, string>()
  for (const f of files) {
    const merge = feedbackMergeFor(f)
    const [b, o, th] = [await stage(1, f), await stage(2, f), await stage(3, f)]
    const text = merge && o !== null && th !== null ? merge(b ?? '', o, th) : null
    if (text === null) return false
    out.set(f, text)
  }
  for (const [f, text] of out) fs.writeFileSync(path.join(dir, f), text)
  await git(dir, ['add', '--', ...out.keys()])
  return true
}

/** github.com 주소에서 owner/name (https · ssh 둘 다). GitHub가 아니면 null */
export function githubRepoOf(url: string): string | null {
  const m = /github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(url.trim())
  return m ? `${m[1]}/${m[2]}` : null
}

/** GitHub API를 부른다. token이 있으면 그 사용자로 (비공개 저장소도 읽힌다) */
type GithubFetch = (url: string, token?: string | null) => Promise<Response>
let githubFetch: GithubFetch = (url, token) => fetch(url, {
  headers: { 'user-agent': 'Emergence Workbench', accept: 'application/vnd.github+json', ...(token && { authorization: `Bearer ${token}` }) },
  signal: AbortSignal.timeout(10_000),
})
/** 테스트가 바깥 연결 대신 쓴다 */
export function useGithubFetch(f: GithubFetch): void { githubFetch = f; publicCache.clear() }

/**
 * 공개 여부를 물을 때 쓰는 이 사용자의 GitHub 열쇠: 앱 안 GitHub 로그인(git.ts), 없으면 `gh auth token`. 없으면 null(로그인 없이 묻는다).
 * 열쇠는 api.github.com에만 보내고 기억하지 않는다(gh 것은 10분)
 */
type TokenSource = () => Promise<string | null>
let ghToken: { at: number; value: string | null } | null = null
const defaultToken: TokenSource = async () => {
  const app = appGithubToken()
  if (app) return app
  if (ghToken && Date.now() - ghToken.at < 10 * 60_000) return ghToken.value
  const value = await new Promise<string | null>((resolve) => {
    execFile('gh', ['auth', 'token', '--hostname', 'github.com'], { timeout: 5_000, env: { ...process.env, GH_PROMPT_DISABLED: '1' }, windowsHide: true },
      (e, out) => resolve(e ? null : (String(out).trim() || null)))
  })
  ghToken = { at: Date.now(), value }
  return value
}
let githubToken: TokenSource = defaultToken
/** 테스트가 이 컴퓨터의 gh 로그인 대신 쓴다 */
export function useGithubToken(f: TokenSource | null): void { githubToken = f ?? defaultToken; ghToken = null; publicCache.clear() }

/** 공개 여부: hidden = 로그인 없이는 읽히지 않음(비공개), open = 공개, unknown = 확인하지 못함(까닭) */
export type Visibility = { kind: 'hidden' } | { kind: 'open' } | { kind: 'unknown'; why: string }
const publicCache = new Map<string, { until: number; v: Visibility }>()

/**
 * owner/name이 GitHub에서 공개인지 (보안 검토 L4 10/19, 12/2 닫힌 쪽으로).
 * 1) 이 사용자의 열쇠가 있으면 그것으로 읽어 private 칸을 본다(비공개 저장소가 비공개로 읽힌다).
 * 2) 열쇠가 없거나 그 열쇠로 읽지 못하면 로그인 없이 읽는다: 읽히면 공개, 404면 로그인 없이는 보이지 않으니 공개가 아니다.
 * 3) 그 밖(네트워크 실패 · 횟수 제한 403/429 · 5xx · 모르는 답)은 확인하지 못한 것(unknown)이고, 올리는 쪽은 올리지 않는다.
 * 확인한 답은 기억한다(열쇠로 본 비공개 · 공개 한 시간, 로그인 없이 본 404는 10분). 확인하지 못한 것은 기억하지 않는다.
 */
export async function githubVisibility(repo: string): Promise<Visibility> {
  const cached = publicCache.get(repo)
  if (cached && Date.now() < cached.until) return cached.v
  const keep = (v: Visibility, ms: number): Visibility => { publicCache.set(repo, { until: Date.now() + ms, v }); return v }
  const url = `https://api.github.com/repos/${repo}`
  const privateOf = async (res: Response) => { try { const b: unknown = await res.json(); return b && typeof b === 'object' && 'private' in b && typeof b.private === 'boolean' ? b.private : null } catch { return null } }
  const token = await githubToken().catch(() => null)
  if (token) {
    try {
      const res = await githubFetch(url, token)
      if (res.ok) {
        const p = await privateOf(res)
        if (p !== null) return keep(p ? { kind: 'hidden' } : { kind: 'open' }, 60 * 60_000)
      }
    } catch { /* 로그인 없이 다시 본다 */ }
  }
  let res: Response
  try { res = await githubFetch(url, null) } catch (e) {
    return { kind: 'unknown', why: t(`GitHub에 닿지 못했습니다 (${e instanceof Error ? e.message : String(e)})`, `could not reach GitHub (${e instanceof Error ? e.message : String(e)})`) }
  }
  if (res.ok) {
    const p = await privateOf(res)
    if (p === false) return keep({ kind: 'open' }, 60 * 60_000)
    if (p === true) return keep({ kind: 'hidden' }, 60 * 60_000)
    return { kind: 'unknown', why: t('GitHub의 답을 읽지 못했습니다', 'could not read the answer from GitHub') }
  }
  if (res.status === 404) return keep({ kind: 'hidden' }, 10 * 60_000)
  if (res.status === 403 || res.status === 429) return { kind: 'unknown', why: t(`GitHub가 묻는 횟수를 막았습니다 (${res.status}). GitHub에 로그인하면(계정 › GitHub로 로그인, 또는 gh auth login) 막히지 않습니다`, `GitHub limited the requests (${res.status}). Signing in to GitHub (Account › Sign in with GitHub, or gh auth login) avoids the limit`) }
  return { kind: 'unknown', why: t(`GitHub가 ${res.status}로 답했습니다`, `GitHub answered ${res.status}`) }
}

const otherHostWarned = new Set<string>()
/**
 * 개인 저장소 · 계정 저장소에 올리기 전에 그 저장소가 공개가 아닌지 본다 (보안 검토 L4, 12/2 닫힌 쪽으로).
 * GitHub 주소는 공개가 아님을 확인해야 올린다: 공개면 PersonalRepoPublicError, 확인하지 못하면 PersonalRepoUncheckedError.
 * GitHub가 아닌 주소(다른 git 서버 · 이 컴퓨터의 폴더)는 공개 여부를 알 수 없어 그대로 올리고, 그렇다고 한 번 알린다(돌려주는 글).
 * 원격이 없으면 null (올리기 자체가 실패한다)
 */
export async function assertPrivateUrl(url: string): Promise<string | null> {
  const repo = githubRepoOf(url)
  if (!repo) {
    const note = t(`${hostOf(url)}는 GitHub가 아니라 공개 여부를 확인하지 않고 올립니다`, `${hostOf(url)} is not GitHub, so it is pushed without checking whether it is public`)
    if (!otherHostWarned.has(url)) { otherHostWarned.add(url); console.warn(note) }
    return note
  }
  const v = await githubVisibility(repo)
  if (v.kind === 'open') throw new PersonalRepoPublicError(repo)
  if (v.kind === 'unknown') throw new PersonalRepoUncheckedError(repo, v.why)
  return null
}

export async function assertPrivateRemote(dir: string): Promise<string | null> {
  const origin = await originOf(dir)
  return origin ? assertPrivateUrl(origin) : null
}

/** 개인 저장소의 폴더 하나를 올린다. 비공개인지 먼저 보고, GitHub에서도 바뀐 파일은 받을 때(pullPersonal)와 같은 규칙으로 합친다 */
export async function publishPersonal(dir: string, folder: string, message: string): Promise<void> {
  await assertPrivateRemote(dir)
  await publishPaths(dir, [folder], { message, merge: true, mergeText: feedbackMergeFor })
}

/**
 * 이 컴퓨터의 글이 GitHub(마지막으로 받은 상태)와 다른 파일의 수. 커밋하지 않은 것과 새 파일도 센다.
 * 앞선 커밋 수로는 알 수 없다: 올릴 때 GitHub 위에 커밋을 따로 만들어(pathsync.ts) 이 컴퓨터의 커밋은 글이 다 올라간 뒤에도 남는다 (2027-01-02: 「↑3367」).
 * 따라가는 브랜치가 없거나 git을 읽지 못하면 null
 */
export async function differingFiles(dir: string): Promise<number | null> {
  const read = (args: string[]) => gitAt(dir, args, { timeout: GIT_TIMEOUT.backup, env: { GIT_OPTIONAL_LOCKS: '0' } })
  try {
    const [changed, added] = await Promise.all([
      read(['diff', '--name-only', '--no-renames', '-z', '@{upstream}', '--']),
      read(['ls-files', '-z', '--others', '--exclude-standard']),
    ])
    return new Set([...changed.split('\0'), ...added.split('\0')].filter(Boolean)).size
  } catch { return null }
}

/** 알릴 때 쓰는 원격의 자리(주소면 호스트, 아니면 그대로. 주소의 로그인 정보는 빼고) */
function hostOf(url: string): string {
  const scp = /^[\w.-]+@([\w.-]+):/.exec(url)
  if (scp) return scp[1]!
  try { return new URL(url).host || url } catch { return url }
}

export class PersonalRepoUncheckedError extends Error {
  constructor(readonly repo: string, why: string) {
    super(t(`개인 저장소(${repo})가 GitHub에서 비공개인지 확인하지 못해 올리지 않았습니다: ${why}. 다음 맞추기에서 다시 확인합니다.`,
      `The personal repository (${repo}) was not pushed because it could not be confirmed private on GitHub: ${why}. It is checked again at the next sync.`))
  }
}

export class PersonalRepoPublicError extends Error {
  constructor(readonly repo: string) {
    super(t(`개인 저장소(${repo})가 GitHub에서 공개로 되어 있어 올리지 않았습니다. GitHub 설정에서 비공개로 바꾼 뒤 다시 올려 주세요.`,
      `The personal repository (${repo}) is public on GitHub, so nothing was pushed. Make it private in GitHub settings, then push again.`))
  }
}
