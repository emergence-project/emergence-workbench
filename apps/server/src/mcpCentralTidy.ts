// 중앙 대화의 정리 도구 (12/1 사용자 결정 「중앙은 읽고 나누고 전하기만」): 중앙의 셸에서 git 쓰기를 뺀 대신(agentPolicy.ts) 서버가 확인하고 대신 하는 두 가지.
// repos_tidy = 합쳐진 작업 사본(worktree)과 그 브랜치 치우기(인자 없이 = 미리보기, remove = 이름을 받은 것만), repos_pull = 작업 폴더의 main 받기(빨리감기만).
// 중앙 대화만 받는다(mcpChats.ts의 opts.central). 앱 서버 API만 부른다: 확인과 지우기는 서버가 한다(centralTidy.ts)
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { CentralPull, CentralTidy, type TidyResult, type TidyRow, type TidyStop, type TidyWhy } from '@rw/core/contract/centralTidy'
import { TIDY_TOOL } from './centralGuide.js'
import type { Text } from './mcp.js'

type Reply = { ok: true; body: unknown } | { ok: false; error: Text }
const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const SHAPE = 'The app server answered in a shape this entrance does not know (the entrance and the running app are different versions).'

const STOP: Record<TidyStop, string> = {
  'no-app-repo': 'this app runs without its repository (installed build or sample mode)',
  'no-work-folder': 'this computer has no separate work folder (Settings › App info), and the running app\'s folder is never written. The app tidies the work folders of its own app conversations by itself',
  'touches-app': 'the work folder touches the running app\'s folder or shares its repository, and that is never written',
  'touches-research': 'the work folder touches a registered research repository or the knowledge library, and those are never written',
  'not-git': 'the work folder is not readable as a git repository',
}
const WHY: Record<TidyWhy, string> = {
  'bad-name': 'not a folder name (give the name the preview shows, no path)',
  'unknown-name': 'no work copy with this name',
  'ambiguous-name': 'more than one work copy has this name',
  missing: 'its folder is gone, so nothing can be verified (left as it is)',
  link: 'its folder is a link',
  'in-app': 'it touches the running app\'s folder',
  'in-research': 'it touches a research repository or the knowledge library',
  'holds-work-folder': 'it contains the work folder',
  'holds-work-copy': 'another work copy sits inside its folder and would go with it',
  'holds-git': 'another git repository (.git) sits inside its ignored folders and would go with it',
  'ignored-files': 'it has ignored files that are not known to be regenerable (only node_modules and build output are), and they would go with the folder',
  'fetch-failed': 'fetching from origin failed, so nothing is removed against a stale origin/main (the preview still works)',
  'not-this-repo': 'the folder is not a work copy of this repository',
  locked: 'it is locked',
  'in-progress': 'a merge, rebase, cherry-pick or bisect is in progress',
  recent: 'it was made or touched within the last hour (it may be in use)',
  dirty: 'it has uncommitted or untracked files',
  'hidden-changes': 'files are marked assume-unchanged or skip-worktree, so changes cannot be ruled out',
  'default-branch': 'it has the default branch checked out',
  'no-default': 'there is no origin/main to compare with',
  'pr-open': 'its pull request is still open',
  'newer-commits': 'it has commits made after its pull request was merged',
  'not-merged': 'its last commit is neither in the default branch on origin nor in a merged pull request (not pushed or not merged)',
  'gh-failed': 'gh is not available or not logged in, so a merged pull request cannot be verified',
  'git-refused': 'git refused to remove it',
}
const why = (w: readonly TidyWhy[] | undefined) => (w ?? []).map((x) => WHY[x]).join('; ')
const how = (r: Pick<TidyRow, 'how' | 'pr'>) => (r.how === 'pr-merged' ? `pull request #${r.pr} merged` : 'its last commit is in the default branch on origin')
const head = (r: Pick<TidyRow, 'name' | 'branch' | 'head'>) => `${r.name} · ${r.branch ?? 'detached'}${r.head ? ` @ ${r.head}` : ''}`

/** 미리보기 · 지운 결과를 중앙이 읽을 글로 */
export function tidyText(b: CentralTidy): string {
  if (b.stop) return `Nothing was removed: ${STOP[b.stop]}.`
  const top = `Work folder ${b.repo}, compared with ${b.base ?? 'no default branch'}${b.fetched ? ' (fetched now)' : ' (fetch failed: compared with the last fetch; nothing can be removed until a fetch works)'}.`
  if (b.results) {
    const lines = b.results.map((r: TidyResult) => (r.removed
      ? `- removed ${head(r)} (${how(r)})${r.branch ? (r.branchDeleted ? '; local branch deleted' : '; local branch kept (it moved or git refused)') : ''}${r.ignored?.length ? `; ignored files that went with the folder: ${r.ignored.join(', ')}` : ''}`
      : `- NOT removed ${head(r)}: ${why(r.why)}${r.dirty ? ` (${r.dirty} files)` : ''}${r.ignoredOther?.length ? ` (ignored: ${r.ignoredOther.join(', ')})` : ''}${r.note ? ` — ${r.note}` : ''}`))
    return [top, ...lines, 'Remote branches were not touched. Tell the user what was removed and what was left, with the reason.'].join('\n')
  }
  const rows = b.rows ?? []
  if (!rows.length) return `${top}\nNo work copies besides the work folder itself.`
  const lines = rows.map((r) => (r.removable
    ? `- can go: ${head(r)} (${how(r)})${r.ignored?.length ? `; ignored files go with the folder: ${r.ignored.join(', ')}` : ''}`
    : `- stays: ${head(r)}: ${why(r.why)}${r.dirty ? ` (${r.dirty} files)` : ''}${r.ignoredOther?.length ? ` (ignored: ${r.ignoredOther.join(', ')})` : ''}`))
  return [top, ...lines, ...(b.more ? [`… ${b.more} more work copies not checked`] : []), `This was a preview; nothing was removed. To remove, call ${TIDY_TOOL} with remove: [names] for the ones marked "can go" that should go (each is verified again right before it is removed).`].join('\n')
}

export function pullText(b: CentralPull): string {
  if (b.stop) return `Nothing was pulled: ${STOP[b.stop]}.`
  const at = `Work folder ${b.repo} on ${b.branch || '?'}`
  if (b.pulled) return `${at}: fast-forwarded ${b.from}..${b.to} (${b.commits} commits from ${b.base}).`
  const say: Record<NonNullable<CentralPull['why']>, string> = {
    'not-on-default': 'it is not on the default branch, so nothing was pulled',
    'in-progress': 'a merge, rebase, cherry-pick or bisect is in progress, so nothing was pulled',
    'no-default': 'there is no origin/main to pull from',
    'fetch-failed': 'fetching from origin failed',
    'up-to-date': `already up to date with ${b.base}`,
    ahead: `nothing to pull; it is ${b.ahead} commits ahead of ${b.base} (not pushed)`,
    diverged: `it has diverged from ${b.base} (${b.ahead} ahead, ${b.behind} behind), so it was not pulled: a fast-forward is not possible. Tell the user; do not try to merge or rebase it yourself`,
    'local-changes': `uncommitted changes would be overwritten, so it was not pulled (${b.behind} commits behind). Tell the user`,
    'git-refused': 'git refused the fast-forward',
  }
  return `${at}: ${b.why ? say[b.why] : 'not pulled'}${b.note ? ` — ${b.note}` : ''}.`
}

export function registerCentralTidyTools(server: McpServer, post: (url: string, payload: unknown) => Promise<Reply>): void {
  server.registerTool('repos_tidy', {
    title: 'Remove merged work copies',
    description: 'Remove merged work copies (git worktrees) of the user\'s work folder together with their local branches, instead of git worktree remove / git branch -d in the shell. Without arguments it is a preview: every work copy with "can go" or "stays" and why. With remove: [names] the app removes only those names, and only the ones it verifies itself right then as clean (no changed or untracked files), pushed and merged into the default branch (its last commit is in origin/main, or the pull request ending in that commit was merged, squash merges included), whose folder holds no other work copy or repository and no ignored files besides node_modules and build output, and only after a fetch from origin worked; anything else is left and the reason comes back. There is no "all": name each one. It writes only in the separate work folder, never in the running app\'s folder or a research repository, and never touches remote branches.',
    inputSchema: { remove: z.array(z.string().min(1).max(200)).min(1).max(10).optional().describe('Folder names from the preview to remove (at most 10). Leave out for the preview') },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  }, async ({ remove }) => {
    const r = await post('/api/agent-central/tidy', remove ? { remove } : {})
    if (!r.ok) return r.error
    const b = CentralTidy.safeParse(r.body)
    return text(b.success ? tidyText(b.data) : SHAPE)
  })
  server.registerTool('repos_pull', {
    title: 'Pull main in the work folder',
    description: 'Bring the default branch of the user\'s work folder up to date with origin, instead of git pull in the shell: fetch, then fast-forward only. If the work folder is on another branch, has diverged, or has changes the pull would overwrite, nothing is pulled and the reason comes back. Never touches the running app\'s folder (the app updates itself there).',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async () => {
    const r = await post('/api/agent-central/pull', {})
    if (!r.ok) return r.error
    const b = CentralPull.safeParse(r.body)
    return text(b.success ? pullText(b.data) : SHAPE)
  })
}
