import { z } from 'zod'
import { parseSubject } from './appupdate.js'
import { git, GIT_TIMEOUT } from './git.js'
import { withRepoLock } from './repoLock.js'
import type { RepoGh } from './repoStatus.js'

/** GitHub에서 읽은 PR 하나. none = 그 번호의 PR이 없다 */
export type PrOnGithub = { state: 'OPEN' | 'CLOSED' | 'MERGED'; base: string; sha?: string } | 'none'
const View = z.object({ state: z.enum(['OPEN', 'CLOSED', 'MERGED']), baseRefName: z.string(), mergeCommit: z.object({ oid: z.string() }).nullish() })

/** 앱 저장소의 PR 하나를 번호로 읽는다 (12/26). 읽지 못하면(연결 · 로그인) 던진다: 「없음」과 섞지 않는다 */
export const prReader = (gh: RepoGh, root: string) => async (pr: number): Promise<PrOnGithub> => {
  try {
    const v = View.parse(JSON.parse(await gh(root, ['pr', 'view', String(pr), '--json', 'state,baseRefName,mergeCommit'])))
    return { state: v.state, base: v.baseRefName, ...(v.mergeCommit && { sha: v.mergeCommit.oid }) }
  } catch (e) {
    const err: unknown = e && typeof e === 'object' ? Reflect.get(e, 'stderr') : undefined
    if (/Could not resolve to a PullRequest/i.test(`${typeof err === 'string' ? err : ''}\n${e instanceof Error ? e.message : ''}`)) return 'none'
    throw e
  }
}

/**
 * 도는 커밋에 딸린 목록을 잠깐 기억한다. 읽는 중에 또 물으면 그 읽기를 함께 기다린다 (명세 141):
 * 피드백 화면은 항목을 한꺼번에 물어, 목록이 식을 때마다 항목 수만큼 git을 띄우고 서버가 멈췄다.
 * ttlMs가 0이면 기억하지 않고 물을 때마다 새로 읽는다. 읽지 못하면 다음에 다시 읽는다.
 */
function sharedLists<T>(running: string | (() => string), ttlMs: number, read: (head: string) => Promise<T>): () => Promise<T> {
  let cached: { at: number; head: string; lists: Promise<T> } | null = null
  return () => {
    // 화면만 바꿔 끼우면(appupdate.ts swapNextBuild) 다시 시작하지 않고도 돌고 있는 커밋이 바뀐다
    const head = typeof running === 'function' ? running() : running
    if (cached && cached.head === head && Date.now() - cached.at < ttlMs) return cached.lists
    const mine = { at: Date.now(), head, lists: read(head) }
    cached = mine
    mine.lists.then(() => { mine.at = Date.now() }, () => { if (cached === mine) cached = null })
    return mine.lists
  }
}

/**
 * 피드백의 반영 커밋이 지금 돌고 있는 앱에 들어 있는가 (10/4 피드백 "반영했는지 안 했는지 어떻게 봐?").
 * 돌고 있는 커밋의 조상 목록과 이 저장소가 아는 모든 커밋 목록을 한 번씩 읽어 짧은 해시로 찾는다.
 * - true: 앱에 들어 있다 · false: 저장소에는 있지만 앱이 더 옛것이다 (업데이트 필요) · undefined: 이 저장소가 모르는 커밋
 * 목록은 잠깐(1분) 기억한다. 업데이트 확인(fetch)이 새 커밋을 들여오면 그다음에 반영된다.
 */
export function commitChecker(root: string, running: string | (() => string), ttlMs = 60_000) {
  const revs = async (...args: string[]) => (await git(root, ['rev-list', ...args])).split('\n').filter(Boolean)
  const load = sharedLists(running, ttlMs, async (head) => {
    const [inApp, known] = await Promise.all([revs(head), revs('--all')])
    return { inApp, known }
  })
  const has = (list: string[], short: string) => list.some((h) => h.startsWith(short))
  /** "6f45bc7, 3859d32"처럼 여럿이면 모두 들어 있어야 true */
  return async (commit: string): Promise<boolean | undefined> => {
    const shorts = commit.split(/[\s,]+/).filter((s) => /^[0-9a-f]{7,40}$/.test(s))
    if (!shorts.length) return undefined
    let c
    try { c = await load() } catch { return undefined }
    if (shorts.some((s) => !has(c.known, s))) return undefined
    return shorts.every((s) => has(c.inApp, s))
  }
}

/**
 * PR 번호의 합친 커밋이 지금 돌고 있는 앱에 들어 있는가 (12/2 사용자 결정 「바깥에서도 ✓」): 앱 밖 에이전트의 처리는 commit이 "#n"뿐이라
 * 도는 커밋의 조상 가운데 제목이 「(#n)」으로 끝나는 커밋(squash 합치기)과 「Merge pull request #n …」인 커밋(GitHub에서 손으로 합친 것, 12/29)을
 * 찾는다. 제목은 업데이트 이력과 같은 parseSubject로 읽는다. 네트워크를 쓰지 않는다.
 * - true: 들어 있다 · false: 없다 (아직 합치지 않았거나 앱이 더 옛것이거나 되돌림) · undefined: git을 읽지 못했다
 */
export function prChecker(root: string, running: string | (() => string), ttlMs = 60_000) {
  const load = sharedLists(running, ttlMs, async (head) => {
    const subjects = (await git(root, ['log', '--format=%s', head])).split('\n')
    const prs = new Set(subjects.flatMap((s) => parseSubject(s).pr ?? []))
    // 되돌린 PR(제목 「Revert "… (#n)"」 · 「Revert "Merge pull request #n …"」)은 들어 있지 않은 것으로 본다 (12/2 검토)
    for (const s of subjects) { const pr = parseSubject(/^Revert "(.*)"/.exec(s)?.[1] ?? '').pr; if (pr) prs.delete(pr) }
    return prs
  })
  return async (pr: number): Promise<boolean | undefined> => {
    try { return (await load()).has(pr) } catch { return undefined }
  }
}

/** PR 번호가 지금 main에 들어 있는가 (12/26): main을 새로 받아 prChecker로 본다. 도는 앱에 아직 없는 되돌림도 보인다. 받지 못하면 undefined */
export function mainPrChecker(root: string): (pr: number) => Promise<boolean | undefined> {
  const has = prChecker(root, 'refs/remotes/origin/main', 0)
  return async (pr) => {
    try { await withRepoLock(root, () => git(root, ['fetch', '--quiet', 'origin', '+refs/heads/main:refs/remotes/origin/main'], { timeout: GIT_TIMEOUT.remote })) } catch { return undefined }
    return has(pr)
  }
}
