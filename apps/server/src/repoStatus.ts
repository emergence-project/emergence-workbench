/**
 * 저장소 상태 한 번에 읽기 (12/1 「중앙이 읽기 명령에 허락을 묻는 문제」 1단계, MCP repos_status · GET /api/agent-central/repos).
 * 중앙이 `for w in $(git worktree list …); do git -C "$w" status …; done` 같은 셸 반복문으로 훑던 것을 서버가 대신 읽는다.
 * - 읽기만 한다: 받기(fetch) · 지우기 · 고치기를 하지 않는다. 앞섬 · 뒤처짐은 마지막으로 받아 둔 ref 기준이다(fetched가 그때).
 * - git은 git.ts로만 부른다(시간 한도 표). gh는 GitHub 저장소에서만, 정해 둔 인자로 셸 없이 부르고, 실패하면 그 칸만 비운다.
 * - 경로는 싣지 않는다: 폴더는 마지막 이름만.
 */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import type { CentralRepos, RepoPr, RepoState, RepoWorktree } from '@rw/core/contract/centralRepos'
import { isClone } from './appClone.js'
import { git, GIT_TIMEOUT } from './git.js'

const exec = promisify(execFile)

/** gh를 정해 둔 인자로 부른다 (시험은 정해 둔 답). 실패하면 던진다 */
export type RepoGh = (dir: string, args: string[]) => Promise<string>
/** 상태를 읽을 저장소 하나 (dir은 서버 안에서만 쓰고 답에는 이름만 싣는다) */
export interface RepoTarget {
  kind: RepoState['kind']; dir: string; id?: string
  /** 앱 고치기 대화의 작업 폴더들이 있는 곳: 떼어 낸 clone은 git worktree list에 없어 여기서 찾아 함께 적는다 (appClone.ts, 12/22) */
  clones?: string
}

/** gh 한 번의 시간 한도: 상태 보기라 길게 기다리지 않는다 */
const GH_TIMEOUT = 15_000
/** 저장소 하나에 적는 작업 사본 수 · 열린 PR 수 */
const MAX_WORKTREES = 30
const MAX_PRS = 20
/** 동시에 도는 git 수 */
const PARALLEL = 8

export const realGh: RepoGh = async (dir, args) =>
  (await exec('gh', args, { cwd: dir, timeout: GH_TIMEOUT, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' } })).stdout

/** 잠금 파일을 만들지 않는 읽기 (돌고 있는 다른 git과 부딪히지 않게) */
const read = (dir: string, args: string[]) => git(dir, args, { timeout: GIT_TIMEOUT.read, env: { GIT_OPTIONAL_LOCKS: '0' } })
const quiet = (dir: string, args: string[]) => read(dir, args).catch(() => undefined)

/** 한 번에 n개씩 */
async function limited<T, R>(items: readonly T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await f(items[i]!) }
  }))
  return out
}

const count = (s: string | undefined) => (s === undefined ? undefined : s ? s.split('\n').length : 0)

/** 남은 고침 수 (고친 파일 · 새 파일) */
const dirtyOf = async (dir: string) => count(await quiet(dir, ['status', '--porcelain']))

/** git worktree list --porcelain → 작업 사본들 (첫째 = 저장소 자신은 뺀다) */
export function parseWorktrees(out: string): { dir: string; branch: string; missing: boolean }[] {
  return out.split('\n\n').map((block) => block.split('\n')).filter((l) => l[0]?.startsWith('worktree ')).slice(1).map((l) => {
    const head = l.find((x) => x.startsWith('HEAD '))?.slice(5, 12) ?? ''
    const branch = l.find((x) => x.startsWith('branch '))?.slice('branch refs/heads/'.length)
    return { dir: l[0]!.slice('worktree '.length), branch: branch ?? `(detached ${head})`, missing: l.some((x) => x.startsWith('prunable')) }
  })
}

/** 앱 고치기 대화의 clone들 (만드는 중인 .clone-…과, 같은 곳에 둔 다른 앱의 clone은 뺀다) */
async function clonesIn(root: string, base: string | undefined): Promise<{ dir: string; branch: string; missing: boolean }[]> {
  let names: string[] = []
  try { names = base ? fs.readdirSync(base).filter((n) => !n.startsWith('.')) : [] } catch { /* 아직 없음 */ }
  const origin = await quiet(root, ['remote', 'get-url', 'origin'])
  const rows = await limited(names.map((n) => path.join(base!, n)).filter(isClone), PARALLEL, async (dir) =>
    (await quiet(dir, ['remote', 'get-url', 'origin'])) === origin ? [{ dir, branch: (await quiet(dir, ['symbolic-ref', '--short', '-q', 'HEAD'])) || '(detached)', missing: false }] : [])
  return rows.flat()
}

/** gh pr list --json의 검사 묶음을 하나로 */
const Check = z.object({ status: z.string().optional(), conclusion: z.string().nullable().optional(), state: z.string().optional() }).passthrough()
export function ciOf(checks: z.infer<typeof Check>[]): RepoPr['ci'] {
  if (!checks.length) return 'none'
  const bad = ['FAILURE', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'ERROR']
  if (checks.some((c) => bad.includes(c.conclusion ?? '') || bad.includes(c.state ?? ''))) return 'failed'
  if (checks.some((c) => (c.status && c.status !== 'COMPLETED') || c.state === 'PENDING' || c.state === 'EXPECTED')) return 'pending'
  return 'passed'
}
const OpenPrs = z.array(z.object({ number: z.number(), headRefName: z.string(), title: z.string(), isDraft: z.boolean().optional(), statusCheckRollup: z.array(Check).nullable().optional() }).passthrough())
const MergedPrs = z.array(z.object({ headRefName: z.string() }).passthrough())

/** origin이 GitHub인가 (gh를 부를 저장소만) */
export const onGithub = async (dir: string) => /github\.com[:/]/.test((await quiet(dir, ['remote', 'get-url', 'origin'])) ?? '')

/** 열린 PR과 합쳐진 PR의 브랜치 (gh를 못 쓰면 noPrs) */
async function prsOf(dir: string, gh: RepoGh): Promise<{ prs?: RepoPr[]; merged: Set<string>; noPrs?: RepoState['noPrs'] }> {
  if (!(await onGithub(dir))) return { merged: new Set(), noPrs: 'not-github' }
  try {
    const [open, merged] = await Promise.all([
      gh(dir, ['pr', 'list', '--state', 'open', '--limit', String(MAX_PRS), '--json', 'number,headRefName,title,isDraft,statusCheckRollup']),
      gh(dir, ['pr', 'list', '--state', 'merged', '--limit', '50', '--json', 'headRefName']),
    ])
    const prs = OpenPrs.parse(JSON.parse(open)).map((p): RepoPr => ({ number: p.number, branch: p.headRefName, title: p.title.slice(0, 80), ...(p.isDraft && { draft: true }), ci: ciOf(p.statusCheckRollup ?? []) }))
    return { prs, merged: new Set(MergedPrs.parse(JSON.parse(merged)).map((p) => p.headRefName)) }
  } catch {
    return { merged: new Set(), noPrs: 'gh-failed' }
  }
}

/** 저장소 하나의 상태 */
export async function repoState(t: RepoTarget, gh: RepoGh = realGh): Promise<RepoState> {
  const base: RepoState = { kind: t.kind, name: path.basename(t.dir), ...(t.id && { id: t.id }), worktrees: [] }
  if (!fs.existsSync(t.dir)) return { ...base, error: 'folder missing' }
  const top = await quiet(t.dir, ['rev-parse', '--show-toplevel'])
  if (top === undefined) return { ...base, error: 'not a git repository' }
  const [branch, dirty, upstream, fetchHead, list, hasMain, pr] = await Promise.all([
    quiet(t.dir, ['rev-parse', '--abbrev-ref', 'HEAD']),
    dirtyOf(t.dir),
    quiet(t.dir, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']),
    quiet(t.dir, ['rev-parse', '--path-format=absolute', '--git-path', 'FETCH_HEAD']),
    quiet(t.dir, ['worktree', 'list', '--porcelain']),
    quiet(t.dir, ['rev-parse', '--verify', '--quiet', 'origin/main']),
    prsOf(t.dir, gh),
  ])
  const lr = upstream ? (await quiet(t.dir, ['rev-list', '--left-right', '--count', `HEAD...${upstream}`]))?.split(/\s+/).map(Number) : undefined
  let fetched: string | undefined
  try { if (fetchHead) fetched = fs.statSync(fetchHead).mtime.toISOString() } catch { /* 받은 적 없음 */ }
  const all = [...parseWorktrees(list ?? ''), ...await clonesIn(t.dir, t.clones)]
  const worktrees = await limited(all.slice(0, MAX_WORKTREES), PARALLEL, async (w): Promise<RepoWorktree> => {
    const row: RepoWorktree = { name: path.basename(w.dir), branch: w.branch }
    if (w.missing || !fs.existsSync(w.dir)) return { ...row, missing: true, ...(pr.merged.has(w.branch) && { merged: true }) }
    const [d, ahead] = await Promise.all([dirtyOf(w.dir), hasMain ? quiet(w.dir, ['rev-list', '--count', 'origin/main..HEAD']).then((s) => (s === undefined ? undefined : Number(s))) : undefined])
    const merged = ahead === 0 || pr.merged.has(w.branch)
    return { ...row, ...(d !== undefined && { dirty: d }), ...(ahead !== undefined && { ahead }), ...(merged && { merged: true }) }
  })
  return {
    ...base,
    ...(branch && { branch }), ...(dirty !== undefined && { dirty }),
    ...(upstream && { upstream }), ...(lr && lr.length === 2 && { ahead: lr[0], behind: lr[1] }),
    ...(fetched && { fetched }),
    worktrees, ...(all.length > MAX_WORKTREES && { more: all.length - MAX_WORKTREES }),
    ...(pr.prs && { prs: pr.prs }), ...(pr.noPrs && { noPrs: pr.noPrs }),
  }
}

/** 여러 저장소 (같은 폴더는 한 번만) */
export async function reposState(targets: readonly RepoTarget[], gh: RepoGh = realGh, now = new Date()): Promise<CentralRepos> {
  const seen = new Set<string>()
  const uniq = targets.filter((t) => { const k = path.resolve(t.dir); if (seen.has(k)) return false; seen.add(k); return true })
  return { repos: await limited(uniq, 4, (t) => repoState(t, gh)), at: now.toISOString() }
}
