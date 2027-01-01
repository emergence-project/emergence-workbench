/** 앱 고치기 작업 폴더를 찍어 두고 그때로 되돌리기, 되돌린 뒤 다시 올리기 (12/22 명세 58 PR 3, appWorktree.ts에서 나눔) */
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isClone, REWOUND, START } from './appClone.js'
import { appGithubToken, git, GIT_TIMEOUT } from './git.js'
import { removeIn } from './gitBox.js'
import { t } from './i18n.js'
import type { Snap } from './appWorktree.js'
import { WorkbenchError } from './workbench.js'

/**
 * GitHub가 CI 파일이 든 올리기를 workflow 권한이 없다고 거절했으면 사용자가 할 일을 적은 오류, 다른 까닭이면 null (12/26 피드백).
 * appLogin = 앱 안에서 GitHub로 로그인했나 (githubAccount.ts. 아니면 이 컴퓨터의 gh 로그인으로 올린다)
 */
export function workflowRefused(e: unknown, appLogin: boolean): WorkbenchError | null {
  const text = e instanceof Error ? e.message : String(e)
  if (!/refusing to allow .{1,80} to create or update workflow .{1,300} without .?workflow.? scope/.test(text)) return null
  const todo = appLogin
    ? t('사용자가 할 일: 계정 › GitHub에서 로그아웃한 뒤 다시 로그인합니다. 그래도 거절되면 앱을 다시 시작한 뒤 한 번 더 로그인합니다(앱은 켤 때 관리자 앱인지 확인합니다).', 'The user does this: in Account › GitHub, sign out and sign in again. If it is still refused, restart the app and sign in once more (the app checks at start whether it is an admin app).')
    : t('사용자가 할 일: 터미널에서 gh auth refresh -h github.com -s workflow를 실행합니다.', 'The user does this: run gh auth refresh -h github.com -s workflow in a terminal.')
  return new WorkbenchError(403, `${t('GitHub가 올리기를 거절했습니다: 이 컴퓨터의 GitHub 로그인에 CI 파일(.github/workflows/)을 고치는 workflow 권한이 없습니다.', 'GitHub refused the push: the GitHub sign-in on this computer lacks the workflow permission, which changing CI files (.github/workflows/) needs.')} ${todo} ${t('커밋은 작업 폴더에 남아 있습니다. 그 뒤 app_submit을 다시 부르세요.', 'The commit is kept in the work folder. Call app_submit again after that.')}`)
}

/** 작업 폴더의 커밋을 그 대화의 브랜치로 올린다 */
export const pushWork = async (dir: string, branch: string): Promise<string> =>
  git(dir, ['push', ...await rewoundLease(dir, branch), 'origin', `HEAD:refs/heads/${branch}`], { env: { LC_ALL: 'C' } }) // 거절의 까닭을 영어로 받아 가린다 (diverged)
    .catch(async (e: unknown) => { throw workflowRefused(e, !!appGithubToken()) ?? (diverged(e) ? await movedOn(dir, branch) : null) ?? e })

/** GitHub의 브랜치가 갈라져 git이 거절했나. 권한 · 보호 규칙([remote rejected]) · 네트워크의 실패는 아니다: 그때는 원래 오류를 그대로 보인다 */
const diverged = (e: unknown): boolean => /! \[rejected\].*\((?:fetch first|non-fast-forward|stale info)\)/.test(e instanceof Error ? e.message : String(e))

/**
 * GitHub에 있는 이 브랜치의 끝 커밋(tip)과 작업 폴더의 사이 (1/2 피드백 「app_submit」):
 * - none: 작업 폴더가 이미 품고 있다 · theirs: 다른 곳에서 더 올렸다 (app_sync가 병합한다)
 * - own: 이 폴더가 마지막으로 올렸거나 폴더를 만들 때 이미 있던 그대로인데 지금 브랜치에는 없다 (되돌리기 · amend · 다시 만든 폴더)
 * - undone: 지금 브랜치에서 없앤 커밋이 거기에 들어 있다 (그 위에 더 올렸거나, 받은 것을 사용자가 되돌렸다). 병합하면 되살아나므로 저절로 하지 않는다
 */
export async function remoteSide(dir: string, branch: string, tip: string): Promise<'none' | 'theirs' | 'own' | 'undone'> {
  const read = { timeout: GIT_TIMEOUT.read }
  if (await git(dir, ['merge-base', '--is-ancestor', tip, 'HEAD'], read).then(() => true, () => false)) return 'none'
  const known: string[] = []
  for (const ref of [PUSHED, START]) known.push(await git(dir, ['rev-parse', '--verify', '-q', `${ref}/${branch}`], read).catch(() => ''))
  if (known.includes(tip)) return 'own'
  // 한때 이 폴더에 있었지만 지금 브랜치에도 main에도 없는 커밋
  const only = async (...from: string[]) => (await git(dir, ['rev-list', ...from, '--not', 'HEAD', 'refs/remotes/origin/main'])).split('\n').filter(Boolean)
  const gone = new Set(await only(...known.filter(Boolean), `--glob=${REWOUND}/*`, `--glob=${UNMERGED}/*`))
  return gone.size && (await only(tip)).some((c) => gone.has(c)) ? 'undone' : 'theirs'
}

/** 사용자가 되돌린, 열려 있던 병합의 커밋 */
const UNMERGED = 'refs/unmerged'
const COMMITS = 10
/** from에 없고 tip에만 있는 커밋을 「이름 지은이: 제목」으로 (새것부터). main에서 온 커밋은 뺀다 */
export async function newCommits(at: string, from: string, tip: string): Promise<string[]> {
  const out = (await git(at, ['log', '--first-parent', `-n${COMMITS + 1}`, '--format=%h %an: %s', tip, '--not', from, 'refs/remotes/origin/main'], { timeout: GIT_TIMEOUT.read })).split('\n').filter(Boolean)
  return out.length > COMMITS ? [...out.slice(0, COMMITS), '…'] : out
}

/** 갈라져서 거절된 올리기(diverged)의 오류: GitHub의 이 브랜치에만 있는 커밋이 누구의 무엇이고 무엇을 할지 적는다. 그런 커밋을 찾지 못하면 null */
async function movedOn(dir: string, branch: string): Promise<WorkbenchError | null> {
  const ref = `refs/remotes/origin/${branch}`
  try {
    await git(dir, ['fetch', '--quiet', '--no-tags', 'origin', `+refs/heads/${branch}:${ref}`])
    const tip = await git(dir, ['rev-parse', ref], { timeout: GIT_TIMEOUT.read }), side = await remoteSide(dir, branch, tip)
    if (side === 'none') return null
    const list = (await newCommits(dir, 'HEAD', tip)).join('\n')
    const [why, todo] = side === 'theirs'
      ? [t('다른 곳에서 이 브랜치에 커밋을 더 올려, 올리기가 거절됐습니다.', 'The push was refused, because someone else pushed commits to this branch.'),
        t('app_sync를 부르면 그 커밋을 병합합니다. 확인한 뒤 app_submit을 다시 부르세요.', 'Call app_sync to merge them, check your work, then call app_submit again.')]
      : [side === 'own'
        ? t('GitHub의 이 브랜치에 전부터 있던 커밋이 지금 브랜치에는 없어(amend · reset · rebase · 다시 만든 폴더), 올리기가 거절됐습니다.', 'The push was refused, because your branch does not have commits that were already on it on GitHub (amend, reset, rebase, or a recreated folder).')
        : t('지금 브랜치에서 없앤 커밋이 GitHub에는 남아 있고 다른 곳의 커밋도 있어, 올리기가 거절됐습니다.', 'The push was refused, because GitHub still has commits your branch no longer has, along with commits from elsewhere.'),
      t(`app_sync는 이것을 병합하지 않습니다. 없앤 커밋이 되살아나기 때문입니다. 사용자에게 알리고 어떻게 할지 물으세요. 사용자가 되살리라고 하면 app_sync로 main을 먼저 병합한 뒤 git merge origin/${branch}를 합니다.`, `app_sync does not merge these, because that would bring the removed commits back. Tell the user and ask what to do. If the user wants them back, call app_sync first to merge main, then run git merge origin/${branch}.`)]
    return new WorkbenchError(409, `${why} ${t('GitHub에만 있는 커밋', 'Commits only on GitHub')}:\n${list}\n${todo} ${t('작업 폴더의 커밋은 그대로 있습니다.', 'The commits in the work folder are kept.')}`)
  } catch { return null }
}

/** 따로 둔 색인 파일로 git을 부른다 (작업 폴더의 색인은 건드리지 않는다) */
async function withIndex<T>(dir: string, f: (env: Record<string, string>) => Promise<T>): Promise<T> {
  // clone이면 제 .git 안에: 격리에 든 git은 작업 폴더에만 쓴다 (gitBox.ts)
  const idx = path.join(isClone(dir) ? path.join(dir, '.git') : os.tmpdir(), `rw-snap-${crypto.randomBytes(6).toString('hex')}`)
  try { return await f({ GIT_INDEX_FILE: idx }) } finally { fs.rmSync(idx, { force: true }) }
}

/**
 * git이 무시하지만 다시 만들 수 없는 것: 에이전트가 그린 시안 (12/25 명세 134 C5). 나머지 무시 파일(node_modules · dist · shots · .sandbox)은 명령으로 다시 만든다.
 * mockups/를 무시하지 않는 저장소면 비어 있다 (보통 파일처럼 찍힌다)
 */
const keptIgnored = async (dir: string): Promise<string[]> =>
  (await git(dir, ['ls-files', '-o', '-i', '--exclude-standard', '-z', '--', 'mockups'], { timeout: GIT_TIMEOUT.read })).split('\0').filter(Boolean)

/** 시안이 이보다 많으면 차례마다 찍지 않는다 (꾸러미나 산출물이 든 폴더로 저장소가 커지지 않게). 되돌리기 직전에는 늘 모두 찍는다 */
const KEPT_MAX = 500

export async function worktreeSnapshot(dir: string, max = KEPT_MAX): Promise<Snap> {
  const head = await git(dir, ['rev-parse', 'HEAD'], { timeout: GIT_TIMEOUT.read })
  const tree = await withIndex(dir, async (env) => {
    await git(dir, ['read-tree', 'HEAD'], { env })
    await git(dir, ['add', '-A'], { env })
    const n = (await keptIgnored(dir)).length
    if (n && n <= max) await git(dir, ['add', '-f', '--', 'mockups'], { env })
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
  const now = await worktreeSnapshot(dir, Infinity)
  const names = async (...o: string[]) => (await git(dir, ['diff-tree', '-r', '-z', '--name-only', '--no-renames', ...o, snap.tree, now.tree])).split('\0').filter(Boolean)
  if (now.tree === snap.tree && now.head === snap.head) return 0
  // 그 뒤에 그린 시안은 지우지 않는다: 지운 것 · 바뀐 것만 되돌린다. 시안을 찍기 전에 찍어 둔 자리로 되돌릴 때 시안이 모두 지워지는 것도 막는다
  const later = new Set(await names('--diff-filter=A')), drawn = new Set((await keptIgnored(dir)).filter((f) => later.has(f)))
  const changed = (await names()).filter((f) => !drawn.has(f)), added = [...later].filter((f) => !drawn.has(f))
  // 폴더 속 git 저장소는 내용을 남겨 둘 수 없다: 반쯤 지우다 멈추지 않게 먼저 거절한다
  if (added.some((f) => fs.lstatSync(path.join(dir, f), { throwIfNoEntry: false })?.isDirectory())) throw new WorkbenchError(409, t('작업 폴더 안에 새로 생긴 다른 git 저장소가 있어 파일을 되돌릴 수 없습니다', 'Files cannot be restored: another git repository was created inside the work folder'))
  const who = { GIT_AUTHOR_NAME: 'Emergence Workbench', GIT_AUTHOR_EMAIL: 'workbench@localhost', GIT_COMMITTER_NAME: 'Emergence Workbench', GIT_COMMITTER_EMAIL: 'workbench@localhost' }
  const kept = await git(dir, ['commit-tree', now.tree, '-p', now.head, '-m', 'Before rewind'], { env: who })
  const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-${kept.slice(0, 8)}`
  await git(dir, ['update-ref', `${REWOUND}/${name}`, kept])
  // 열린 병합을 되돌리면 그 병합하던 커밋도 되돌린 것이다: app_sync가 다시 들이지 않게 적어 둔다 (remoteSide). 덮어 올려도 되는지 보는 refs/rewound에는 섞지 않는다
  const merging = await git(dir, ['rev-parse', '--verify', '-q', 'MERGE_HEAD^{commit}'], { timeout: GIT_TIMEOUT.read }).catch(() => '')
  if (merging) await git(dir, ['update-ref', `${UNMERGED}/${name}`, merging])
  // 그 뒤에 생긴 파일은 지우고, 나머지는 그때 내용으로 쓴다
  const write = (tree: string) => withIndex(dir, async (env) => {
    await git(dir, ['read-tree', tree], { env })
    await git(dir, ['checkout-index', '-a', '-f'], { env })
  })
  try {
    await removeIn(dir, added)
    await write(snap.tree)
  } catch (e) {
    // 한 파일이라도 쓰지 못하면 되돌리기 전으로 돌려놓는다 (반만 바뀐 채 두지 않게)
    for (const f of await names('--diff-filter=D')) await removeIn(dir, [f]).catch(() => undefined) // 쓰지 못한 자리
    await write(now.tree).catch(() => undefined)
    throw e
  }
  await git(dir, ['reset', '-q', snap.head])
  return changed.length
}

/** 앱이 마지막으로 올린 커밋을 적어 두는 ref (작업 폴더 안에만) */
const PUSHED = 'refs/pushed'
/** 남이 이 브랜치에 올린 것을 받아 왔으면 그 끝 커밋을 적어 둔다: 앱이 그 위에 올린 뒤 되돌려도 남의 커밋을 빼지 않게 */
const THEIRS = 'refs/theirs'
export async function markTheirs(dir: string, branch: string): Promise<void> {
  const at = (ref: string) => git(dir, ['rev-parse', '--verify', '-q', ref], { timeout: GIT_TIMEOUT.read }).catch(() => '')
  const tip = await at(`refs/remotes/origin/${branch}`)
  if (tip && tip !== await at(`${PUSHED}/${branch}`)) await git(dir, ['update-ref', `${THEIRS}/${branch}`, tip])
}

export const markPushed = (dir: string, branch: string) => git(dir, ['update-ref', `${PUSHED}/${branch}`, 'HEAD'])

/** 이 작업 폴더의 지금 커밋이거나 여기서 마지막으로 올린 커밋인가 (appTake.ts readyToMerge). 읽지 못하면 아니다 */
export async function isOurs(dir: string, branch: string, sha: string): Promise<boolean> {
  for (const ref of ['HEAD', `${PUSHED}/${branch}`]) if (await git(dir, ['rev-parse', '--verify', '-q', ref], { timeout: GIT_TIMEOUT.read }).catch(() => '') === sha) return true
  return false
}

/**
 * 올린 커밋보다 앞으로 되돌린 브랜치의 다음 올리기: 보통 push는 거절되므로, 그 대화의 브랜치만 바꿔 올리는 인자를 돌려준다.
 * GitHub의 끝 커밋이 앱이 마지막으로 올린 것(refs/pushed)이고 refs/rewound에 남아 있을 때만이다. 그 밖(남이 더 올림)은 빈 배열이라 전처럼 거절된다
 */
export async function rewoundLease(dir: string, branch: string): Promise<string[]> {
  const tip = await git(dir, ['rev-parse', '--verify', '-q', `refs/remotes/origin/${branch}`], { timeout: GIT_TIMEOUT.read }).catch(() => '')
  if (!tip || await git(dir, ['merge-base', '--is-ancestor', tip, 'HEAD']).then(() => true, () => false)) return []
  // 앱이 올린 뒤 남이 더 올린 것(GitHub의 Update branch 등)을 받아 왔으면, 되돌리며 그것까지 빼지 않게 아니다
  if (await git(dir, ['rev-parse', '--verify', '-q', `${PUSHED}/${branch}`], { timeout: GIT_TIMEOUT.read }).catch(() => '') !== tip) return []
  const theirs = await git(dir, ['rev-parse', '--verify', '-q', `${THEIRS}/${branch}`], { timeout: GIT_TIMEOUT.read }).catch(() => '')
  if (theirs && !(await git(dir, ['merge-base', '--is-ancestor', theirs, 'HEAD']).then(() => true, () => false))) return []
  const kept = await git(dir, ['for-each-ref', '--contains', tip, '--format=%(refname)', REWOUND])
  return kept ? [`--force-with-lease=refs/heads/${branch}:${tip}`] : []
}
