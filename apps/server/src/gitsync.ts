import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { git as gitAt, gitIdentityEnv, GIT_TIMEOUT } from './git.js'
import { t } from './i18n.js'
import { occupant } from './pathOccupant.js'
import { lostMerge, onlyOwnPushes, PathSyncError, publishHeadLocked } from './pathsync.js'
import { withRepoLock } from './repoLock.js'
import { syncCommands, syncChanges, workingChanges, type ReceivedFile } from './gitSyncState.js'
import type { RepoSync, RepoInfo } from '@rw/core/contract/research'
export type { RepoSync, RepoInfo }

/** 같은 저장소에 원격 확인을 자주 하지 않는다 */
const FETCH_EVERY_MS = 60_000
const lastFetch = new Map<string, { at: number; error?: string }>()

const git = (root: string, ...args: string[]) => gitAt(root, args)

const firstLine = (e: unknown) => String((e as { stderr?: string }).stderr || (e instanceof Error ? e.message : e)).split('\n').find((l) => l.trim())?.trim() ?? t('알 수 없는 오류', 'Unknown error')

/**
 * 원격을 확인한다 (git fetch, 1분에 한 번까지. force면 바로). 작업 트리는 바꾸지 않는다.
 * 같은 저장소의 fetch가 겹치면 git 잠금 오류가 나므로 진행 중인 것을 함께 기다린다.
 */
const fetching = new Map<string, Promise<void>>()
async function fetchRemote(root: string, remote: string, force = false): Promise<void> {
  const prev = lastFetch.get(root)
  if (!force && prev && Date.now() - prev.at <= FETCH_EVERY_MS) return
  let run = fetching.get(root)
  if (!run) {
    run = git(root, 'fetch', '--quiet', remote)
      .then(() => { lastFetch.set(root, { at: Date.now() }) }, (e) => { lastFetch.set(root, { at: Date.now(), error: firstLine(e) }) })
      .finally(() => fetching.delete(root))
    fetching.set(root, run)
  }
  await run
}

/** git 오류 한 줄을 쉬운 말로 (원문은 따로 보여 준다) */
export function fetchProblem(raw: string): string {
  if (/could not resolve host|unable to access|network is unreachable|timed out|connection (refused|reset)|failed to connect/i.test(raw)) return t('인터넷에 연결되지 않았거나 GitHub에 닿지 않습니다', 'No internet connection, or GitHub cannot be reached')
  if (/authentication|permission denied|could not read username|access denied|\b40[13]\b/i.test(raw)) return t('GitHub 로그인이 필요하거나 이 저장소에 들어갈 수 없습니다', 'GitHub sign-in is needed, or this repository cannot be accessed')
  if (/not found|does not appear to be a git repository/i.test(raw)) return t('원격 저장소를 찾지 못했습니다', 'Could not find the remote repository')
  return t('GitHub를 확인하지 못했습니다', 'Could not check GitHub')
}

/** 원격 주소를 보여 줄 글과 브라우저로 열 주소로. 주소에 든 로그인 정보(토큰)는 지운다. 웹 주소로 바꿀 수 없으면 web은 null */
export function remoteWeb(url: string): { shown: string; web: string | null } {
  const u = url.trim()
  let m = /^(https?):\/\/(?:[^@/]*@)?([^/]+)\/(.+?)(?:\.git)?\/?$/.exec(u)
  if (m) return { shown: `${m[2]}/${m[3]}`, web: `${m[1]}://${m[2]}/${m[3]}` }
  m = /^(?:ssh:\/\/)?[^@/\s]+@([^:/\s]+)(?::\d+)?[:/](.+?)(?:\.git)?\/?$/.exec(u)
  if (m) return { shown: `${m[1]}/${m[2]}`, web: `https://${m[1]}/${m[2]}` }
  return { shown: u.replace(/\/\/[^@/]*@/, '//'), web: null }
}

/** 저장소 정보. fetch=true이면 원격을 바로 확인한다(사용자가 "확인"을 눌렀을 때). 받아오기·올리기는 하지 않는다 */
export async function repoInfo(root: string, opts: { fetch?: boolean } = {}): Promise<RepoInfo> {
  let top: string
  try { top = await git(root, 'rev-parse', '--show-toplevel') } catch { return { state: 'none' } }
  if (fs.realpathSync.native(top) !== fs.realpathSync.native(root)) return { state: 'inside', top }
  const opt = (p: Promise<string>) => p.catch(() => null)
  const [head, upstream, remoteList, status] = await Promise.all([
    opt(git(root, 'symbolic-ref', '--quiet', '--short', 'HEAD')),
    opt(git(root, 'rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}')),
    opt(git(root, 'remote')),
    git(root, 'status', '--porcelain'),
  ])
  const remotes = remoteList?.split('\n').filter(Boolean) ?? []
  const upRemote = upstream?.split('/')[0]
  const remoteName = upRemote && remotes.includes(upRemote) ? upRemote : remotes.includes('origin') ? 'origin' : remotes[0]
  const url = remoteName ? await opt(git(root, 'remote', 'get-url', remoteName)) : null
  const remote = remoteName && url ? { name: remoteName, ...remoteWeb(url) } : null
  if (opts.fetch && remoteName) await fetchRemote(root, remoteName, true)
  const log = await opt(git(root, 'log', '-1', '--format=%h%x09%cI%x09%s'))
  let ahead: number | null = null
  let behind: number | null = null
  if (upstream && log) {
    const ab = await opt(git(root, 'rev-list', '--left-right', '--count', 'HEAD...@{upstream}'))
    if (ab) [ahead, behind] = ab.split(/\s+/).map(Number) as [number, number]
  }
  const lines = status ? status.split('\n') : []
  const [sha = '', date = '', ...subject] = log ? log.split('\t') : []
  const f = lastFetch.get(root)
  // 기본 브랜치가 아닌 브랜치를 따라가면 그 이름 (「main으로 돌리기」, 10/28)
  const main = upstream && upRemote ? await defaultBranchOf(root, upRemote) : null
  // workbench/가 이 폴더에만 있고 git에 한 번도 들어가지 않았는지 (10/30 "워크벤치 폴더를 만들자": 한 연구 프로젝트가 맥북에만 있어 다른 컴퓨터에서 안 보였다)
  const workbenchUnpublished = fs.existsSync(path.join(root, 'workbench', 'research.yaml')) && !(await opt(git(root, 'ls-files', '--', 'workbench/research.yaml')))
  return {
    state: 'ok', branch: head, remote, upstream,
    ...(main && upstream !== `${upRemote}/${main}` && { defaultBranch: main }),
    last: log ? { sha, date, subject: subject.join('\t') } : null,
    dirty: lines.filter((l) => !l.startsWith('??')).length,
    untracked: lines.filter((l) => l.startsWith('??')).length,
    ahead, behind,
    fetchedAt: f && !f.error ? f.at : null,
    ...(f?.error && { fetchError: fetchProblem(f.error), fetchDetail: f.error }),
    ...(workbenchUnpublished && { workbenchUnpublished: true }),
  }
}

/**
 * 저장소 상태. fetch=true이면 원격을 확인한다(1분에 한 번까지). 저장소 맨 위 폴더가 아니거나 추적 브랜치가 없으면 null.
 * 작업 트리는 바꾸지 않는다.
 */
export async function repoSync(root: string, opts: { fetch?: boolean; force?: boolean } = {}): Promise<RepoSync | null> {
  let branch: string
  let upstream: string
  try {
    // 저장소 안의 하위 폴더면(예: 다른 저장소 안의 예제 연구) 바깥 저장소 상태를 보여 주지 않는다
    if (fs.realpathSync.native(await git(root, ...syncCommands.top)) !== fs.realpathSync.native(root)) return null
    if (await unborn(root)) return await emptyCloneSync(root, opts)
    branch = await git(root, ...syncCommands.branch)
    upstream = await git(root, ...syncCommands.upstream)
  } catch { return null }

  if (opts.fetch) await fetchRemote(root, upstream.split('/')[0]!, opts.force)
  const [ahead, behind] = (await git(root, ...syncCommands.counts)).split(/\s+/).map(Number) as [number, number]
  const { dirty, conflicts, conflictCount } = await syncChanges(root, (args) => git(root, ...args), { ahead, behind })
  const f = lastFetch.get(root)
  const remote = upstream.split('/')[0]!
  const main = await defaultBranchOf(root, remote)
  const off = main !== null && upstream !== `${remote}/${main}`
  return {
    branch, upstream, ahead, behind, dirty, conflicts, conflictCount,
    fetchedAt: f && !f.error ? f.at : null, fetchError: f?.error,
    ...(off && { defaultBranch: main }),
    canUpdate: behind > 0 && ahead === 0 && conflictCount === 0,
  }
}

/**
 * 원격의 기본 브랜치 이름 (origin/HEAD, 없으면 main · master 중 원격에 있는 것). 모르면 null.
 * 연구 폴더가 다른 브랜치(에이전트의 claude/… 등)에 있으면 저절로 받기 · 기록 올리기가 그 브랜치로 가서
 * 다른 컴퓨터에서 보이지 않는다 (10/22 맥미니의 실제 저장소). 그때는 저절로 하지 않고 홈 카드에 알린다
 */
export async function defaultBranchOf(root: string, remote: string): Promise<string | null> {
  const head = await git(root, 'symbolic-ref', '--quiet', '--short', `refs/remotes/${remote}/HEAD`).catch(() => '')
  if (head.startsWith(`${remote}/`)) return head.slice(remote.length + 1)
  for (const b of ['main', 'master']) {
    if (await git(root, 'rev-parse', '--verify', '--quiet', `refs/remotes/${remote}/${b}`).then(() => true, () => false)) return b
  }
  return null
}

/** 그 폴더가 원격의 기본 브랜치를 추적하지 않으면 그 이유 문장 (기록 올리기가 먼저 본다). 추적하거나 알 수 없으면 null */
export async function offDefaultBranch(root: string): Promise<string | null> {
  try {
    const branch = await git(root, ...syncCommands.branch)
    const upstream = await git(root, ...syncCommands.upstream)
    const remote = upstream.split('/')[0]!
    const main = await defaultBranchOf(root, remote)
    return main !== null && upstream !== `${remote}/${main}` ? offDefaultProblem({ branch, defaultBranch: main }) : null
  } catch { return null }
}

/** 연구 폴더가 원격의 기본 브랜치를 추적하지 않으면 그 사실을 알리는 문장 (저절로 받기 · 기록 올리기가 멈춘 이유). 추적하면 null */
export function offDefaultProblem(s: Pick<RepoSync, 'branch' | 'defaultBranch'>): string | null {
  return s.defaultBranch ? t(`이 폴더가 ${s.defaultBranch}가 아닌 ${s.branch} 브랜치에 있어 저절로 받기와 기록 올리기를 멈췄습니다. 터미널에서 git switch ${s.defaultBranch} 뒤 다시 해 주세요`, `This folder is on the ${s.branch} branch, not ${s.defaultBranch}, so automatic pulls and record pushes are paused. Run git switch ${s.defaultBranch} in a terminal, then try again`) : null
}

/** 커밋이 하나도 없는 사본인지 (빈 GitHub 저장소를 받아 둔 직후) */
async function unborn(root: string): Promise<boolean> {
  try { await git(root, 'rev-parse', '--verify', '--quiet', 'HEAD'); return false } catch { return true }
}

/**
 * 빈 저장소를 받아 둔 사본: GitHub에 첫 커밋이 올라오면 받을 수 있다.
 * 사본에 올려 둔(add) 파일이 있으면 받지 않고, 새 커밋에 든 파일과 이름이 같은 파일이 있으면 겹침으로 알린다.
 */
async function emptyCloneSync(root: string, opts: { fetch?: boolean; force?: boolean }): Promise<RepoSync | null> {
  const branch = await git(root, 'symbolic-ref', '--short', 'HEAD')
  // GitHub 쪽도 비어 있으면 @{upstream}이 풀리지 않으니 설정에서 읽는다
  const remote = await git(root, 'config', `branch.${branch}.remote`)
  const upstream = `${remote}/${(await git(root, 'config', `branch.${branch}.merge`)).replace(/^refs\/heads\//, '')}`
  if (opts.fetch) await fetchRemote(root, remote, opts.force)
  const f = lastFetch.get(root)
  const fetched = { fetchedAt: f && !f.error ? f.at : null, fetchError: f?.error }
  const staged = (await git(root, 'ls-files', '-z')).split('\0').filter(Boolean)
  let behind = 0
  try { behind = Number(await git(root, 'rev-list', '--count', `refs/remotes/${upstream}`)) } catch { /* GitHub도 아직 비어 있음 */ }
  const incoming = behind ? new Set((await git(root, 'ls-tree', '-r', '--name-only', '-z', `refs/remotes/${upstream}`)).split('\0').filter(Boolean)) : new Set<string>()
  const untracked = (await git(root, ...syncCommands.untracked)).split('\0').filter(Boolean)
  const conflicts = [...new Set([...staged, ...untracked].filter((p) => incoming.has(p)))].sort()
  return {
    branch, upstream, ahead: 0, behind, dirty: staged.length, conflicts: conflicts.slice(0, 20), conflictCount: conflicts.length,
    ...fetched, canUpdate: behind > 0 && staged.length === 0 && conflicts.length === 0,
  }
}

export class SyncError extends Error {}
/** 합치기 전에 GitHub를 확인하지 못함 (인터넷 · 로그인): 이력이 꼬인 것이 아니라 에이전트에게 맡길 일이 아니다 (12/28) */
export class GitHubUnreachable extends SyncError {}

/**
 * 원격의 새 커밋을 받아온다. 빨리 감기(fast-forward)만 한다:
 * 이 컴퓨터에만 있는 커밋이나 겹치는 파일이 있으면 멈춘다. 병합·리베이스는 하지 않는다.
 * 겹쳐도 지금 글이 받을 커밋에 이미 있으면 그 파일을 최신 글로 받는다 (1/2 사용자 결정, gitSyncState.ts syncChanges).
 */
async function fastForwardUnlocked(root: string): Promise<RepoSync> {
  const s = await repoSync(root, { fetch: true, force: true })
  if (!s) throw new SyncError(t('GitHub 브랜치를 추적하는 git 저장소가 아닙니다', 'Not a git repository that tracks a GitHub branch'))
  if (s.fetchError) throw new SyncError(t(`GitHub를 확인하지 못했습니다: ${s.fetchError}`, `Could not check GitHub: ${s.fetchError}`))
  if (s.ahead > 0) throw new SyncError(t(`이 컴퓨터에만 있는 커밋 ${s.ahead}개가 있어 자동으로 받지 않습니다. 터미널에서 git pull로 합쳐 주세요`, `Not pulled automatically: ${s.ahead} commit${s.ahead === 1 ? ' is' : 's are'} only on this computer. Merge with git pull in a terminal`))
  if (s.behind === 0) return s
  if (s.dirty > 0 && await unborn(root)) throw new SyncError(t('첫 커밋 전에 올려 둔(add) 파일이 있어 받지 않습니다. 터미널에서 git pull로 합쳐 주세요', 'Not pulled: files were added before the first commit. Merge with git pull in a terminal'))
  if (s.conflictCount > 0) {
    const files = s.conflicts.slice(0, 5).join(', ')
    const more = s.conflictCount - Math.min(5, s.conflicts.length)
    throw new SyncError(t(`커밋하지 않은 변경과 GitHub의 새 커밋이 같은 파일을 고쳐 받지 않습니다: ${files}${more ? ` 외 ${more}개` : ''}. 먼저 커밋하거나 합쳐 주세요`, `Not pulled because uncommitted changes and new GitHub commits change the same files: ${files}${more ? ` and ${more} more` : ''}. Commit or merge first`))
  }
  try {
    const now = await unborn(root) ? null : await syncChanges(root, (args) => git(root, ...args), s)
    if (now?.received.length) await pullOver(root, now.received, now.up)
    else await git(root, 'merge', '--ff-only', '--no-autostash', '--no-overwrite-ignore', '--quiet', '@{upstream}')
  } catch (e) {
    throw new SyncError(t(`받아오지 못했습니다: ${firstLine(e)}`, `Could not pull: ${firstLine(e)}`))
  }
  return (await repoSync(root))!
}

/**
 * 저절로 받기 (10/14 사용자 결정): 원격을 확인하고, 앱의 받기 버튼과 같은 조건(맥에만 있는 커밋 없음 · 겹치는 파일 없음)일 때만 빨리 감기로 받는다.
 * 받았으면 true. 받을 수 없거나 받을 것이 없으면 false (오류는 홈 카드가 그대로 보여 준다)
 */
async function autoPullUnlocked(root: string): Promise<boolean> {
  const s = await repoSync(root, { fetch: true })
  if (!s?.canUpdate || s.fetchError || s.defaultBranch) return false
  try { await fastForwardUnlocked(root); return true } catch { return false }
}

/**
 * 프로젝트 정보 › 저장소의 「동기화」 (10/28 07:37 "버튼만 누르면 동기화"): 원격을 바로 확인하고,
 * GitHub에만 새 커밋이 있으면 받기(fastForward와 같은 조건), 이 컴퓨터에만 커밋이 있으면 그 브랜치로 올린다.
 * 양쪽에 다 새 커밋이 있으면 합치지 않고 멈춘다. 커밋 안 한 변경은 커밋하지 않고 그대로 둔다
 */
async function syncNowUnlocked(root: string): Promise<RepoSync> {
  const s = await repoSync(root, { fetch: true, force: true })
  if (!s) throw new SyncError(t('GitHub 브랜치를 추적하는 git 저장소가 아닙니다', 'Not a git repository that tracks a GitHub branch'))
  if (s.fetchError) throw new GitHubUnreachable(t(`GitHub를 확인하지 못했습니다: ${fetchProblem(s.fetchError)}`, `Could not check GitHub: ${fetchProblem(s.fetchError)}`))
  if (s.ahead > 0 && s.behind > 0) throw new SyncError(t(`이 컴퓨터에 커밋 ${s.ahead}개, GitHub에 새 커밋 ${s.behind}개가 따로 있어 합쳐야 합니다. 「합치기」를 눌러 주세요`, `This computer has ${s.ahead} commit(s) and GitHub has ${s.behind} new commit(s); they need merging. Press "Merge"`))
  if (s.behind > 0) return fastForwardUnlocked(root)
  if (s.ahead > 0) {
    const [remote, ...rest] = s.upstream.split('/')
    try { await git(root, 'push', '--quiet', remote!, `HEAD:refs/heads/${rest.join('/')}`) } catch (e) {
      throw new SyncError(t(`GitHub에 올리지 못했습니다: ${firstLine(e)}`, `Could not push to GitHub: ${firstLine(e)}`))
    }
    await fetchRemote(root, remote!, true)
    return (await repoSync(root))!
  }
  return s
}

/** 합치기 전 HEAD를 남겨 두는 곳. 잘못 합쳤으면 터미널에서 git reset --keep refs/workbench/before-merge로 되돌린다 (--hard는 커밋 안 한 글을 지운다) */
export const BEFORE_MERGE_REF = 'refs/workbench/before-merge'
/** 「합치기」가 만든 커밋. 브랜치와 함께 바뀐다. 이 커밋이 GitHub에 없으면 합친 뒤 올리지 못한 것이다 */
const MERGED_REF = 'refs/workbench/merged'

/** 이보다 오래 올라가지 않은 커밋이 있으면 알린다: 앱의 커밋은 만든 뒤 곧 올라가므로 그동안은 알리지 않는다 */
const UNPUSHED_AFTER_S = 2 * 60

/** 받을 것은 없고 이 컴퓨터에만 있는 커밋이 남아 있는지 (12/28 사용자 결정: 셸로 만든 커밋은 앱이 올리지 않는다) */
export async function leftUnpushed(root: string): Promise<boolean> {
  const times = (await git(root, 'log', '--format=%ct', '@{upstream}..HEAD').catch(() => '')).split('\n').filter(Boolean).map(Number)
  return times.some((s) => Date.now() / 1000 - s > UNPUSHED_AFTER_S)
}

/** 합친 것을 GitHub에 올리지 못한 채 남아 있는지 (12/26). 합치기와 상관없이 올리지 않은 커밋은 leftUnpushed가 본다 */
export async function mergeNotPushed(root: string): Promise<boolean> {
  const inside = (ref: string) => git(root, 'merge-base', '--is-ancestor', MERGED_REF, ref).then(() => true, () => false)
  return await inside('HEAD') && !await inside('@{upstream}')
}

const listFiles = (raw: string) => raw.split('\0').filter(Boolean)
const fileList = (files: string[]) => {
  const shown = files.slice(0, 5).join(', ')
  const more = files.length - Math.min(5, files.length)
  return { ko: `${shown}${more ? ` 외 ${more}개` : ''}`, en: `${shown}${more ? ` and ${more} more` : ''}` }
}

/**
 * 저장소 줄의 「합치기」 (11/5 00:25 질문 · 진행): 이 컴퓨터와 GitHub 양쪽에 새 커밋이 있을 때.
 * 두 쪽이 서로 다른 파일만 고쳤으면 이 컴퓨터의 커밋을 GitHub 커밋 뒤로 옮기고(rebase) 올린다.
 * 같은 파일을 다르게 고쳤거나, 커밋 안 한 변경이 GitHub에서 받아 바뀔 파일에 있으면 아무것도 바꾸지 않고 그 파일을 알린다.
 * 같은 파일을 고쳤어도 지금 내용이 같으면 겹침이 아니다 (12/26: 앱이 기록을 GitHub 위에 따로 얹어 올리면(pathsync.ts 2-b) 같은 내용의 커밋이 양쪽에 생긴다).
 * 그때는 커밋을 하나씩 옮기면 도중의 판끼리 부딪힐 수 있어, 옮기지 않고 합치기 커밋으로 잇는다.
 * 올리지 않은 합치기 커밋이 이미 있을 때도 합치기 커밋으로 잇는다.
 * 커밋 안 한 다른 변경은 치우지 않고 그 자리에 둔다(rebaseAside). 합치기 전 HEAD는 BEFORE_MERGE_REF에 남긴다
 * settled: 이 컴퓨터의 나중 판을 이미 올리고 다시 부른 것 (한 번만 한다)
 */
async function mergeDivergedUnlocked(root: string, settled = false): Promise<RepoSync> {
  const s = await repoSync(root, { fetch: true, force: true })
  if (!s) throw new SyncError(t('GitHub 브랜치를 추적하는 git 저장소가 아닙니다', 'Not a git repository that tracks a GitHub branch'))
  if (s.fetchError) throw new GitHubUnreachable(t(`GitHub를 확인하지 못했습니다: ${fetchProblem(s.fetchError)}`, `Could not check GitHub: ${fetchProblem(s.fetchError)}`))
  if (!(s.ahead > 0 && s.behind > 0)) return syncNowUnlocked(root)
  const base = (await git(root, 'merge-base', 'HEAD', '@{upstream}')).trim()
  const changed = async (from: string, to: string) => new Set(listFiles(await git(root, 'diff', '--name-only', '--no-renames', '-z', from, to)))
  // 그쪽 커밋이 한 번이라도 건드린 파일. 처음과 끝만 견주면, 같은 내용의 커밋이 양쪽에 생긴 뒤 한쪽이 지우거나 되돌린 것이 「안 바꿈」으로 보여 합치기가 되살린다 (12/26 독립 검토)
  const touchedIn = async (...commits: string[]) => listFiles(await git(root, 'log', '-c', '--format=', '--name-only', '--no-renames', '-z', ...commits))
  const touchedBy = async (to: string) => new Set([...await changed(base, to), ...await touchedIn(`${base}..${to}`)])
  const [mine, theirs, differ] = await Promise.all([touchedBy('HEAD'), touchedBy('@{upstream}'), changed('HEAD', '@{upstream}')])
  // 합친 뒤 올리지 못했으면 이 컴퓨터에는 base와 합치기 전의 커밋(before)도 남아 있다. 그때 GitHub도 건드렸고 지금 base와 같은 파일은
  // 두 쪽이 이미 같다고 본 것이라 이 컴퓨터가 고친 것으로 세지 않는다. 합친 뒤에 건드린 파일과 이 컴퓨터만 건드린 파일은 그대로 센다.
  // 올리지 못한 합치기가 둘 이상 이어지면 마지막 합치기에서 새로 받은 커밋의 파일만 빼고, 그 앞의 합치기에서 같다고 본 파일은 이 컴퓨터가 고친 것으로 센다:
  // GitHub가 그 파일을 또 고치면 겹침이 아니어도 거절한다 (아무것도 바꾸지 않는다. 터미널의 git pull --no-rebase와 git push로 푼다)
  const commits = async (...range: string[]) => (await git(root, 'rev-list', ...range)).split('\n').filter(Boolean)
  const after = await commits('--ancestry-path', `${base}..HEAD`)
  const before = (await commits(`${base}..HEAD`)).filter((c) => !after.includes(c))
  if (before.length) {
    const still = new Set([...await changed(base, 'HEAD'), ...(after.length ? await touchedIn('--no-walk', ...after) : [])])
    for (const p of await touchedIn(base, '--not', ...before)) if (!still.has(p)) mine.delete(p)
  }
  const shared = [...mine].filter((p) => theirs.has(p))
  const both = shared.filter((p) => differ.has(p)).sort()
  // 올리지 않은 합치기 커밋이 있으면(합친 뒤 올리지 못했을 때) rebase는 그것을 풀어 옛 커밋을 다시 얹으므로, 이미 푼 겹침에 또 부딪힌다
  const joined = Number(await git(root, 'rev-list', '--merges', '--count', '@{upstream}..HEAD')) > 0
  // GitHub에는 이 컴퓨터가 올린 앞의 판만 있고 이 컴퓨터가 그 뒤에 고치거나 뺀 파일은 겹침이 아니다 (12/28 사용자 결정: 넣어 올린 글을 뺀 커밋이 올라가지 못해 합치기가 막혔다).
  // 그대로 합치면 뺀 글이 되살아나므로 이 컴퓨터의 글을 먼저 올리고 다시 본다. 올린 것은 앱이 적어 둔 커밋으로만 안다(pathsync.ts PUSHED_LOG).
  // 기록이 없거나 올리지 않은 합치기 커밋이 있으면 가릴 수 없어 전처럼 거절한다
  const ahead: string[] = []
  if (!joined && !settled) for (const p of both) if (await onlyOwnPushes(root, base, '@{upstream}', p)) ahead.push(p)
  const clash = both.filter((p) => !ahead.includes(p))
  if (clash.length) {
    const f = fileList(clash)
    // 합치기 전 글이 다시 저장된 파일이 있으면 rebase는 그 저장을 다시 얹어 다른 곳의 고침을 지운다 (12/29 독립 검토)
    let stale = false
    for (const p of clash) stale ||= await lostMerge(root, base, '@{upstream}', p)
    const pull = `git pull ${joined || stale ? '--no-rebase' : '--rebase'}`
    throw new SyncError(t(`이 컴퓨터와 GitHub가 같은 파일을 고쳐 합치지 않았습니다: ${f.ko}. 어느 쪽을 남길지 정해야 하니 터미널에서 ${pull}로 합쳐 주세요`, `Not merged because this computer and GitHub changed the same files: ${f.en}. Choosing which version to keep needs ${pull} in a terminal`))
  }
  const [status, untracked] = await Promise.all([git(root, ...syncCommands.status), git(root, ...syncCommands.untracked)])
  const local = new Set([...workingChanges(status).paths, ...listFiles(untracked)])
  const touched = [...theirs].filter((p) => differ.has(p) && local.has(p)).sort()
  if (touched.length) {
    const f = fileList(touched)
    throw new SyncError(t(`커밋 안 한 변경이 GitHub가 고친 파일에 있어 합치지 않았습니다: ${f.ko}. 먼저 커밋해 주세요`, `Not merged because uncommitted changes touch files GitHub changed: ${f.en}. Commit them first`))
  }
  if (ahead.length) {
    try { await publishHeadLocked(root, ahead, 'Push later edits of files already on GitHub') } catch (e) {
      throw e instanceof PathSyncError ? new SyncError(e.message) : e
    }
    return mergeDivergedUnlocked(root, true)
  }
  try { await rebaseAside(root, '@{upstream}', BEFORE_MERGE_REF, joined || shared.length > 0) } catch (e) {
    if (settled) throw new SyncError(t(`이 컴퓨터에서 나중에 고친 파일은 GitHub에 올렸지만, 합치지 못해 이 컴퓨터는 그대로 두었습니다: ${firstLine(e)}`, `This computer's later edits were pushed to GitHub, but the merge failed and this computer was left unchanged: ${firstLine(e)}`))
    throw new SyncError(t(`합치지 못해 그대로 두었습니다: ${firstLine(e)}`, `Could not merge, so nothing was changed: ${firstLine(e)}`))
  }
  return syncNowUnlocked(root)
}

/**
 * 「main으로 돌리기」: 연구 폴더가 기본 브랜치가 아닌 브랜치(에이전트의 claude/… 등)에 있으면 기본 브랜치로 돌린다.
 * 아무것도 잃지 않을 때만: 커밋 안 한 변경이 없고, 그 브랜치의 커밋이 모두 GitHub에 올라가 있을 때. 돌린 뒤 받을 것이 있으면 받는다
 */
async function switchToDefaultUnlocked(root: string): Promise<RepoSync> {
  const s = await repoSync(root, { fetch: true, force: true })
  if (!s?.defaultBranch) throw new SyncError(t('이미 기본 브랜치에 있습니다', 'Already on the default branch'))
  const main = s.defaultBranch
  if (s.dirty > 0) throw new SyncError(t(`커밋 안 한 변경 ${s.dirty}개가 있어 돌리지 않습니다. 먼저 커밋하거나 정리해 주세요`, `Not switched: ${s.dirty} uncommitted change(s). Commit or clean them up first`))
  if (s.ahead > 0) throw new SyncError(t(`${s.branch} 브랜치에 GitHub에 올리지 않은 커밋 ${s.ahead}개가 있어 돌리지 않습니다`, `Not switched: ${s.branch} has ${s.ahead} commit(s) not on GitHub`))
  const remote = s.upstream.split('/')[0]!
  const local = await git(root, 'rev-parse', '--verify', '--quiet', `refs/heads/${main}`).then(() => true, () => false)
  // git switch는 .gitignore로 무시하는 파일을 말없이 덮는 것이 기본이다. 그런 파일은 dirty에도 세지 않으므로 git이 멈추게 한다
  try { await git(root, 'switch', '--quiet', '--no-overwrite-ignore', ...(local ? [main] : ['-c', main, '--track', `${remote}/${main}`])) } catch (e) {
    const kept = (e instanceof Error && 'stderr' in e ? String(e.stderr) : '').split('\n').filter((l) => l.startsWith('\t')).map((l) => l.trim())
    if (kept.length) {
      const f = fileList(kept)
      throw new SyncError(t(`이 컴퓨터에만 있는 내용을 ${main}의 파일로 덮지 않으려고 돌리지 않았습니다: ${f.ko}. 다른 곳으로 옮긴 뒤 다시 눌러 주세요`, `Not switched, because files from ${main} would overwrite content that is only on this computer: ${f.en}. Move them elsewhere, then try again`))
    }
    throw new SyncError(t(`${main} 브랜치로 돌리지 못했습니다: ${firstLine(e)}`, `Could not switch to ${main}: ${firstLine(e)}`))
  }
  const after = await repoSync(root)
  if (after?.canUpdate) { try { return await fastForwardUnlocked(root) } catch { /* 받기는 다음 동기화에서 */ } }
  return after ?? s
}

// 저장소를 바꾸는 동기화는 저장소 잠금 안에서 한다 (안정성 검토 #1): 기록 올리기(pathsync) · 앱 업데이트와 겹치면
// index.lock에 부딪히거나 rebase 도중에 커밋이 끼어든다. 안쪽 함수끼리는 잠금 없는 판을 불러 스스로를 기다리지 않는다
export const fastForward = (root: string): Promise<RepoSync> => withRepoLock(root, () => fastForwardUnlocked(root))
export const autoPull = (root: string): Promise<boolean> => withRepoLock(root, () => autoPullUnlocked(root))
export const syncNow = (root: string): Promise<RepoSync> => withRepoLock(root, () => syncNowUnlocked(root))
export const mergeDiverged = (root: string): Promise<RepoSync> => withRepoLock(root, () => mergeDivergedUnlocked(root))
export const switchToDefault = (root: string): Promise<RepoSync> => withRepoLock(root, () => switchToDefaultUnlocked(root))

/** 작업 폴더를 통째로 꺼내거나 큰 파일을 쓸 수 있어 넉넉히 */
const FAR = GIT_TIMEOUT.clone
const list = (raw: string) => raw.split('\0').filter(Boolean)

/**
 * 이 컴퓨터의 커밋을 upstream 뒤로 옮긴다(rebase). 사용자의 작업 폴더에서는 rebase하지 않는다:
 * --autostash는 커밋 안 한 글을 잠시 치우므로, 그 사이에 앱이 쓴 기록이 사라지거나 앞선 기록이 stash에만 남았다.
 *
 * 1. 임시 작업 폴더에서 rebase한다. 실패해도 사용자의 폴더 · 브랜치는 그대로다.
 * 2. 브랜치를 잠근 채(그 사이 다른 커밋이 끼지 못하게) upstream이 바꾼 파일만 사용자의 폴더에 쓴다.
 *    git이 그 파일마다 고친 것이 없는지 다시 보고, 하나라도 있으면 아무것도 쓰지 않고 거절한다.
 *
 * 멈추면 던지고, 그때는 아무것도 바뀌지 않았다. keepOld를 주면 옮기기 전 커밋을 그 ref에, 만든 커밋을 MERGED_REF에 남긴다.
 * join이면 1에서 rebase 대신 두 쪽을 잇는 합치기 커밋을 만든다 (양쪽에 같은 내용의 커밋이 있거나, old에 올리지 않은 합치기 커밋이 있을 때). 나머지는 같다.
 */
export async function rebaseAside(root: string, upstream: string, keepOld?: string, join = false): Promise<void> {
  const git = (...args: string[]) => gitAt(root, args, { timeout: FAR })
  const branch = await git('symbolic-ref', '--quiet', 'HEAD')
  const old = await git('rev-parse', 'HEAD')
  const up = await git('rev-parse', `${upstream}^{commit}`)
  const next = await rebaseInTemp(root, old, up, join)

  // 옮긴 결과는 파일마다 이 컴퓨터나 upstream 한쪽이 바꾼 것만 담아야 한다 (rebase는 합치기 커밋에서만 고친 내용을 버린다)
  const base = await git('merge-base', old, up)
  const changed = async (a: string, b: string, ...o: string[]) => list(await git('diff', '--name-only', '--no-renames', '-z', ...o, a, b))
  const [mine, theirs] = await Promise.all([changed(base, old), changed(base, up)])
  const stray = [...(await changed(old, next)).filter((f) => !theirs.includes(f)), ...(await changed(up, next)).filter((f) => !mine.includes(f))]
  if (stray.length) throw new Error(t(`옮긴 커밋이 이 파일의 내용을 담지 못합니다: ${stray.slice(0, 5).join(', ')}`, `The moved commits would lose content in: ${stray.slice(0, 5).join(', ')}`))

  await moveTree(root, branch, old, next, [`update ${branch} ${next} ${old}`, ...(keepOld ? [`update ${keepOld} ${old}`, `update ${MERGED_REF} ${next}`] : [])])
}

/**
 * 커밋 안 한 글이 받을 커밋에 이미 있는 파일(received)을 그 자리에 둔 채 빨리 감기로 받는다. 그 파일은 GitHub의 최신 글이 된다.
 * up = received를 견준 커밋. 그 글을 커밋해 둔 것처럼 보이는 tree에서 up으로 옮긴다: 확인한 뒤에 파일이 다시 저장됐으면 git이 거절하고 아무것도 쓰지 않는다.
 * 멈추면 던지고, 파일 · 브랜치 · 인덱스는 전과 같다
 */
export async function pullOver(root: string, received: ReceivedFile[], up: string): Promise<void> {
  const git = (...args: string[]) => gitAt(root, args, { timeout: FAR })
  const branch = await git('symbolic-ref', '--quiet', 'HEAD')
  const old = await git('rev-parse', 'HEAD')
  await git('merge-base', '--is-ancestor', old, up)
  const entries = received.map((f) => `${f.mode} ${f.blob}\t${f.path}\0`).join('')
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-pull-'))
  let from: string
  try {
    const env = { GIT_INDEX_FILE: path.join(tmp, 'index') }
    await gitAt(root, ['read-tree', old], { env })
    await gitAt(root, ['update-index', '-z', '--add', '--index-info'], { env, input: entries })
    from = await gitAt(root, ['write-tree'], { env })
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }

  const listed = await git('ls-files', '-s', '-z', '--', ...received.map((f) => `:(top,literal)${f.path}`))
  const before = received.map((f) => `0 ${'0'.repeat(f.blob.length)}\t${f.path}\0`).join('') + listed
  const index = (input: string) => gitAt(root, ['update-index', '-z', '--add', '--index-info'], { input })
  try {
    await index(entries)
    await moveTree(root, branch, from, up, [`update ${branch} ${up} ${old}`])
  } catch (e) {
    await index(before)
    await git('update-index', '-q', '--refresh').catch(() => '')
    throw e
  }
}

/** 브랜치를 잠근 채 작업 폴더와 인덱스를 old에서 next로 옮기고 refs를 바꾼다. 바뀔 파일에 커밋 안 한 글이 있으면 아무것도 쓰지 않고 던진다 */
async function moveTree(root: string, branch: string, old: string, next: string, refs: string[]): Promise<void> {
  const git = (...args: string[]) => gitAt(root, args, { timeout: FAR })
  const changed = async (a: string, b: string, ...o: string[]) => list(await git('diff', '--name-only', '--no-renames', '-z', ...o, a, b))
  await git('update-index', '-q', '--refresh').catch(() => '') // 고친 파일이 있으면 1로 끝난다. 시각만 바뀐 파일을 고친 것으로 보지 않게
  await withRefs(root, refs, async () => {
    if (await git('symbolic-ref', '--quiet', 'HEAD') !== branch) throw new Error(t('그 사이 다른 브랜치로 바뀌었습니다', 'The branch changed in the meantime'))
    // read-tree는 고친 파일 · 새 파일은 덮지 않지만 무시하는(.gitignore) 파일은 덮는다: 그것만 여기서 본다
    const inWay = [...new Set((await changed(old, next, '--diff-filter=A')).flatMap((f) => occupant(root, f) ?? []))]
    const ignored = inWay.length ? list(await gitAt(root, ['check-ignore', '-z', '--stdin'], { input: inWay.join('\0') + '\0' }).catch(() => '')) : []
    // 폴더가 파일로 바뀌면 그 안의 무시하는 파일까지 지운다: 폴더는 안을 본다
    const dirs = inWay.filter((p) => fs.lstatSync(path.join(root, p), { throwIfNoEntry: false })?.isDirectory())
    if (dirs.length) ignored.push(...list(await git('ls-files', '--others', '--ignored', '--exclude-standard', '-z', '--', ...dirs.map((p) => `:(top,literal,icase)${p}`))))
    if (ignored.length) throw new Error(t(`받을 파일의 자리에 git이 무시하는 파일이 있습니다: ${ignored.slice(0, 5).join(', ')}`, `Files that git ignores are in the way: ${ignored.slice(0, 5).join(', ')}`))
    await git('read-tree', '-m', '-u', old, next)
  })
}

/** 임시 작업 폴더에서 old를 up 뒤로 옮긴 커밋 (join이면 둘을 잇는 합치기 커밋). 임시 폴더는 늘 치운다 */
async function rebaseInTemp(root: string, old: string, up: string, join: boolean): Promise<string> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-rebase-'))
  const dir = path.join(tmp, 'tree')
  // 큰 파일(LFS)은 내려받지 않고 가리키는 글만 꺼낸다: 커밋을 옮기는 데는 그것이면 된다
  const o = { timeout: FAR, env: { GIT_EDITOR: 'true', GIT_LFS_SKIP_SMUDGE: '1' } }
  try {
    // 새 작업 폴더를 꺼낼 때 도는 훅(post-checkout의 설치 등)은 부르지 않는다. rebase의 훅은 전처럼 돈다
    await gitAt(root, ['-c', `core.hooksPath=${path.join(tmp, 'no-hooks')}`, 'worktree', 'add', '--quiet', '--detach', dir, old], o)
    // 이름 바꾸기를 짐작하지 않는다: 겹침은 경로마다 보았으니 합치기도 경로마다 한다
    if (join) await gitAt(dir, ['-c', 'merge.renames=false', '-c', 'merge.directoryRenames=false', 'merge', '--quiet', '--no-ff', '--no-edit', '--no-autostash', '-m', 'Merge GitHub changes from the research workspace app', up], o)
    else await gitAt(dir, ['-c', 'rebase.updateRefs=false', 'rebase', '--quiet', '--no-autostash', up], o)
    return await gitAt(dir, ['rev-parse', 'HEAD'])
  } finally {
    await gitAt(root, ['worktree', 'remove', '--force', dir]).catch(() => undefined)
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

/** ref들을 잠그고(지금 값이 적은 것과 다르면 실패) move를 한 뒤 함께 바꾼다. move가 실패하면 ref는 그대로다 */
async function withRefs(root: string, updates: string[], move: () => Promise<void>): Promise<void> {
  const p = spawn('git', ['-C', root, 'update-ref', '-m', 'workbench: merge', '--stdin'], { env: { ...process.env, ...gitIdentityEnv() } })
  let out = ''
  let err = ''
  p.stdin.on('error', () => undefined) // 먼저 끝난 git에 쓰면 난다. 까닭은 stderr에 있다
  p.stderr.on('data', (d) => { err += String(d) })
  const closed = new Promise<boolean>((resolve) => {
    p.on('error', (e) => { err += e.message; resolve(false) })
    p.on('close', (code) => resolve(code === 0))
  })
  const locked = new Promise<boolean>((resolve) => {
    p.stdout.on('data', (d) => { out += String(d); if (out.includes('prepare: ok')) resolve(true) })
    void closed.then(() => resolve(false))
  })
  p.stdin.write(`start\n${updates.join('\n')}\nprepare\n`)
  if (!await locked) throw new Error(err.trim() || 'git update-ref')
  try { await move() } catch (e) {
    p.stdin.end('abort\n')
    await closed
    throw e
  }
  p.stdin.end('commit\n')
  if (!await closed) throw new Error(err.trim() || 'git update-ref')
}
