/**
 * GitHub의 GraphQL 호출 한도가 찼을 때 PR과 검사를 REST로 읽는다 (12/27 피드백 「app_checks」).
 * gh pr list · gh pr checks · gh pr view는 GraphQL이고, gh api repos/…는 REST다. 두 한도는 따로 센다: GraphQL이 차도 REST로는 읽힌다.
 * 평소에는 쓰지 않는다: 부르는 수가 더 많다. 둘 다 찼으면 풀리는 때를 적은 GhLimited(429)를 던진다.
 * 쓰는 곳: app_checks와 합치기(appWorktree.ts · appTake.ts · appDocsJob.ts), 합치기 관문(highRisk.ts), 중앙 github_read(centralGh.ts).
 * 관문이 읽는 끝 커밋과 합치는 호출이 여기 있어 이 파일도 고위험이다 (highRisk.ts gate)
 */
import { z } from 'zod'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

type Gh = (dir: string, args: string[]) => Promise<string>
export interface RestCheck { name: string; state: string; link?: string }

/** 호출 한도가 찼다. resetAt = 풀리는 때(ms). GitHub이 알려 주지 않으면 없음 */
export class GhLimited extends WorkbenchError {
  constructor(readonly resetAt?: number) {
    const d = resetAt === undefined ? undefined : new Date(resetAt)
    const at = d && `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    super(429, at
      ? t(`GitHub 호출 한도가 찼습니다. ${at}에 풀립니다. 그 뒤에 다시 부르세요`, `The GitHub API rate limit is used up. It resets at ${at} (this computer's time). Call again after that`)
      : t('GitHub 호출 한도에 걸렸습니다. 몇 분 뒤에 다시 부르세요', 'GitHub API rate limit hit. Call again in a few minutes'))
  }
}

/** gh 오류의 글. message에는 명령의 인자(브랜치 이름)도 들어 있어 stderr가 있으면 그것만 본다 */
export function errText(e: unknown): string {
  const { stderr, message } = z.object({ stderr: z.string().optional().catch(undefined), message: z.string().optional().catch(undefined) }).catch({}).parse(e)
  return stderr?.trim() ? stderr : message ?? ''
}
/** gh가 호출 한도 때문에 실패했나 (GraphQL · REST · 짧은 사이에 몰린 호출) */
export const isGhLimit = (e: unknown): boolean => e instanceof GhLimited || /API rate limit (?:already )?exceeded|secondary rate limit/i.test(errText(e))

const Limit = z.object({ remaining: z.number(), reset: z.number() })
/**
 * 풀리는 때를 적은 오류. rate_limit을 묻는 것은 한도를 쓰지 않는다.
 * only(대신 읽는 길이 없는 호출의 오류)가 있으면 그 명령이 쓴 한도의 때, 없으면 어느 쪽으로든 읽히므로 찬 한도 가운데 먼저 풀리는 때
 */
async function limited(gh: Gh, dir: string, only?: unknown): Promise<GhLimited> {
  try {
    const { resources: r } = z.object({ resources: z.object({ core: Limit, graphql: Limit }) }).parse(JSON.parse(await gh(dir, ['api', 'rate_limit'])))
    const used = only === undefined ? [r.core, r.graphql] : [/GraphQL/i.test(errText(only)) ? r.graphql : r.core]
    const full = used.filter((x) => x.remaining <= 0).map((x) => x.reset * 1000)
    return new GhLimited(full.length ? Math.min(...full) : undefined)
  } catch { return new GhLimited() }
}

/** first(GraphQL)가 한도로 실패하면 rest로 읽는다. rest도 한도면(또는 rest가 없으면) GhLimited. 다른 오류는 그대로 던진다 */
export async function orRest<T>(gh: Gh, dir: string, first: () => Promise<T>, rest?: () => Promise<T>): Promise<T> {
  try { return await first() } catch (e) {
    if (!isGhLimit(e)) throw e
    if (!rest) throw await limited(gh, dir, e)
    try { return await rest() } catch (e2) { throw isGhLimit(e2) ? await limited(gh, dir) : e2 }
  }
}

const Repo = z.object({ full_name: z.string() }).nullish()
const Pulls = z.array(z.object({ number: z.number().int(), html_url: z.string(), head: z.object({ ref: z.string(), repo: Repo }), base: z.object({ repo: Repo }) }))
/** 그 브랜치의 열린 PR들 (gh pr list --head와 같은 모양). fork의 저장소가 지워졌으면 다른 저장소의 것으로 본다 */
export async function restPrs(gh: Gh, dir: string, branch: string): Promise<{ number: number; url: string; isCrossRepository: boolean }[]> {
  const rows = Pulls.parse(JSON.parse(await gh(dir, ['api', `repos/{owner}/{repo}/pulls?state=open&per_page=100&head={owner}%3A${encodeURIComponent(branch)}`])))
  // 브랜치 이름을 다시 본다: GitHub이 head 거르기를 무시해도 다른 대화의 PR을 고르지 않게
  return rows.filter((p) => p.head.ref === branch).map((p) => ({ number: p.number, url: p.html_url, isCrossRepository: !p.head.repo || p.head.repo.full_name !== p.base.repo?.full_name }))
}

const Pull = z.object({ head: z.object({ sha: z.string().min(1) }), mergeable: z.boolean().nullish() })
const pull = async (gh: Gh, dir: string, number: number) => Pull.parse(JSON.parse(await gh(dir, ['api', `repos/{owner}/{repo}/pulls/${number}`])))
/** gh pr view --json mergeable과 같은 값 */
export async function restMergeable(gh: Gh, dir: string, number: number): Promise<string> {
  const { mergeable: m } = await pull(gh, dir, number)
  return m === true ? 'MERGEABLE' : m === false ? 'CONFLICTING' : 'UNKNOWN'
}

const Whole = z.object({
  title: z.string(), body: z.string().nullish(), draft: z.boolean(), changed_files: z.number(), mergeable: z.boolean().nullish(), merged: z.boolean(), merge_commit_sha: z.string().nullish(),
  head: z.object({ sha: z.string().min(1), repo: Repo }), base: z.object({ repo: z.object({ full_name: z.string() }) }),
})
/**
 * gh pr view --json <fields>. GraphQL 한도가 찼으면 REST의 같은 PR을 같은 이름의 칸으로 돌려준다 (12/28 피드백 「app_merge」: 합치기 관문이 읽는다).
 * REST는 fields와 상관없이 아래 칸을 모두 준다. 모양이 다르면 던진다. 부르는 쪽이 제 모양으로 다시 읽는다
 */
export const prView = (gh: Gh, dir: string, number: number, fields: string): Promise<unknown> => orRest<unknown>(gh, dir,
  async () => JSON.parse(await gh(dir, ['pr', 'view', String(number), '--json', fields])),
  async () => {
    const p = Whole.parse(JSON.parse(await gh(dir, ['api', `repos/{owner}/{repo}/pulls/${number}`])))
    return {
      title: p.title, body: p.body ?? '', headRefOid: p.head.sha, changedFiles: p.changed_files, isDraft: p.draft, isCrossRepository: p.head.repo?.full_name !== p.base.repo.full_name,
      mergeable: p.mergeable === true ? 'MERGEABLE' : p.mergeable === false ? 'CONFLICTING' : 'UNKNOWN',
      // 합치기 전의 merge_commit_sha는 GitHub이 시험 삼아 만든 커밋이다: 합친 PR의 것만
      mergeCommit: p.merged && p.merge_commit_sha ? { oid: p.merge_commit_sha } : null,
    }
  })

const Merged = z.object({ merged: z.literal(true), sha: z.string().min(1) })
/** GitHub이 합칠 수 있는지 계산하는 중이라 REST로 합치지 않았다 */
class Computing extends WorkbenchError {}
const State = z.object({ head: z.object({ sha: z.string() }), mergeable_state: z.string().nullish() })
/**
 * REST로 합치기 바로 앞: 합쳐도 되는 상태일 때만 지나간다. gh pr merge는 BLOCKED · BEHIND · DIRTY면 부르기 전에 스스로 멈추지만 REST의 PUT에는 그 멈춤이 없고,
 * 관리자 토큰이면 GitHub이 필수 검사를 채우지 못한 PR도 합칠 수 있다 (12/28 독립 검토). 아는 상태만 지나가고 나머지는 막는다
 */
async function restReady(gh: Gh, dir: string, number: number, head: string): Promise<void> {
  const p = State.parse(JSON.parse(await gh(dir, ['api', `repos/{owner}/{repo}/pulls/${number}`])))
  if (p.head.sha !== head) throw new WorkbenchError(409, t(`확인하는 사이에 PR이 바뀌어 합치지 않았습니다 (#${number}). 다시 부르세요`, `The pull request changed while it was being checked, so it was not merged (#${number}). Call again`))
  const s = p.mergeable_state ?? 'unknown'
  if (['clean', 'unstable', 'has_hooks'].includes(s)) return
  if (s === 'unknown') throw new Computing(409, t(`GitHub이 PR을 합칠 수 있는지 아직 계산하는 중이라 합치지 않았습니다 (#${number}). 잠시 뒤 다시 부르세요`, `GitHub is still working out whether the pull request can be merged, so it was not merged (#${number}). Call again in a moment`))
  const why = s === 'blocked' ? t('main의 보호 규칙(필수 검사 · 검토)을 채우지 못함', 'the protection rules of main (required checks, reviews) are not met')
    : s === 'behind' ? t('브랜치가 main보다 뒤처짐', 'the branch is behind main')
      : s === 'dirty' ? t('main과 부딪힘', 'it conflicts with main')
        : s === 'draft' ? t('초안임', 'it is a draft') : t('모르는 상태', 'unknown state')
  throw new WorkbenchError(409, t(`GitHub이 합칠 수 없는 상태라고 해 합치지 않았습니다 (#${number}): ${why} (${s})`, `GitHub says the pull request is not ready to merge, so it was not merged (#${number}): ${why} (${s})`))
}
/**
 * squash로 합친다. GraphQL 한도로 gh pr merge가 실패하면 REST로 합치고 그 커밋을 돌려준다 (gh로 합쳤으면 없음).
 * 두 길 모두 끝 커밋이 head일 때만 합친다(--match-head-commit = sha). 필수 검사 · 뒤처짐 · 충돌은 gh의 길에서는 gh가, REST의 길에서는 restReady가 먼저 본다
 */
export const squashMerge = (gh: Gh, dir: string, number: number, o: { subject: string; body?: string | undefined; head: string }): Promise<string | undefined> => orRest<string | undefined>(gh, dir,
  async () => { await gh(dir, ['pr', 'merge', String(number), '--squash', '--subject', o.subject, ...(o.body === undefined ? [] : ['--body', o.body]), '--match-head-commit', o.head]); return undefined },
  async () => {
    await restReady(gh, dir, number, o.head)
    // -f는 값을 글자 그대로 보낸다 (-F는 @파일과 {owner}를 바꾼다)
    return Merged.parse(JSON.parse(await gh(dir, ['api', '--method', 'PUT', `repos/{owner}/{repo}/pulls/${number}/merge`, '-f', 'merge_method=squash', '-f', `sha=${o.head}`, '-f', `commit_title=${o.subject}`, ...(o.body === undefined ? [] : ['-f', `commit_message=${o.body}`])]))).sha
  })

/** 합치는 순간 main이 바뀌어 GitHub이 거절했다 (다른 PR이 막 합쳐짐). 끝 커밋이 바뀐 것(Head branch was modified)은 아니다 */
const isBaseMoved = (e: unknown): boolean => /\bBase branch was modified\b/i.test(errText(e))
/** 다시 합치기 전에 쉬는 시간(ms). 다 쓰면 GitHub의 오류를 그대로 던진다 */
export const MERGE_WAITS: readonly number[] = [2000, 4000, 8000]
const Again = z.object({ headRefOid: z.string(), mergeable: z.string(), mergeCommit: z.object({ oid: z.string() }).nullish() })
/**
 * squashMerge와 같고, main이 바뀌었다는 거절에만 잠시 쉬고 다시 합친다 (12/28 피드백 「app_merge」: 충돌이 없어도 사용자가 같은 커밋의 카드에 다시 답해야 했다).
 * 다시 할 때마다 끝 커밋 · 충돌 · 검사(ciOk) · 보류와 승인 취소(still이 던진다)를 새로 본다. 하나라도 다르면 합치지 않는다. 허락한 커밋(head)만 합치는 것은 그대로다
 */
export async function mergeSteady(gh: Gh, dir: string, number: number, o: Parameters<typeof squashMerge>[3], again: { ciOk: () => Promise<boolean>; still?: (() => void | Promise<void>) | undefined }): Promise<string | undefined> {
  for (let n = 0; ; n++) {
    try { return await squashMerge(gh, dir, number, o) } catch (e) {
      const wait = MERGE_WAITS[n]
      // 계산하는 중(Computing)은 main이 바뀐 뒤에 따라오는 것일 때만 더 기다린다
      if (!(isBaseMoved(e) || (n > 0 && e instanceof Computing)) || wait === undefined) throw e
      await new Promise((r) => setTimeout(r, wait))
    }
    const stop = (ko: string, en: string) => new WorkbenchError(409, t(`합치는 순간 main이 바뀌었고, 다시 확인하니 ${ko} 합치지 않았습니다 (#${number})`, `main changed at the moment of the merge, and on checking again ${en}, so it was not merged (#${number})`))
    const v = Again.parse(await prView(gh, dir, number, 'headRefOid,mergeable,mergeCommit'))
    if (v.headRefOid !== o.head) throw stop('끝 커밋이 달라져', 'the last commit is different')
    // 쉬는 사이 다른 곳(GitHub 화면)에서 같은 커밋을 이미 합쳤다
    if (v.mergeCommit) return v.mergeCommit.oid
    // UNKNOWN은 main이 막 바뀌어 GitHub이 계산하는 중이다: 부딪히면 GitHub이 합치기를 거절한다
    if (v.mergeable === 'CONFLICTING') throw stop('main과 부딪혀', 'it conflicts with main')
    if (!(await again.ciOk())) throw stop('CI가 통과한 상태가 아니라', 'CI is not green')
    await again.still?.()
  }
}

const Run = z.object({ name: z.string(), status: z.string(), conclusion: z.string().nullish(), started_at: z.string().nullish(), details_url: z.string().nullish(), suite: z.number().nullish() })
const Flow = z.object({ suite: z.number(), workflow: z.number(), event: z.string() })
const Status = z.object({ context: z.string(), state: z.string(), target_url: z.string().nullish() })
const lines = (s: string): unknown[] => s.split('\n').filter((l) => l.trim()).map((l): unknown => JSON.parse(l))

/**
 * PR 끝 커밋의 검사 (gh pr checks --json name,state,link와 같은 모양). 옛 상태(commit status)도 넣는다.
 * 같은 커밋에서 같은 워크플로가 같은 일로 다시 돌았으면(PR 설명을 고쳐 다시 도는 protected) gh처럼 마지막 것만 남긴다.
 * 어느 워크플로인지 모르는 것은 합치지 않는다: 다른 워크플로의 같은 이름이 실패를 가리지 않게
 */
export async function restChecks(gh: Gh, dir: string, number: number): Promise<RestCheck[]> {
  const { head: { sha } } = await pull(gh, dir, number)
  const all = async (url: string, jq: string) => lines(await gh(dir, ['api', '--paginate', `repos/{owner}/{repo}/${url}`, '--jq', jq]))
  const [runs, flows, statuses] = await Promise.all([
    all(`commits/${sha}/check-runs?per_page=100`, '.check_runs[] | {name, status, conclusion, started_at, details_url, suite: .check_suite.id} | @json').then((r) => z.array(Run).parse(r)),
    all(`actions/runs?head_sha=${sha}&per_page=100`, '.workflow_runs[] | {suite: .check_suite_id, workflow: .workflow_id, event} | @json').then((r) => z.array(Flow).parse(r)),
    all(`commits/${sha}/status?per_page=100`, '.statuses[] | {context, state, target_url} | @json').then((r) => z.array(Status).parse(r)),
  ])
  const flowOf = new Map(flows.map((f) => [f.suite, `${f.workflow}/${f.event}`]))
  const last = new Map<string, z.infer<typeof Run>>()
  // 아직 끝나지 않았고 시작한 때가 없는 것은 가장 새것으로 본다
  const when = (r: z.infer<typeof Run>) => (r.started_at ? Date.parse(r.started_at) : Infinity)
  const good = (r: z.infer<typeof Run>) => r.status === 'completed' && ['success', 'skipped', 'neutral'].includes(r.conclusion ?? '')
  runs.forEach((r, i) => {
    const flow = r.suite == null ? undefined : flowOf.get(r.suite)
    // 끝났는데 시작한 때가 없으면 차례를 모른다: 합치지 않는다. 같은 때면 통과가 아닌 것을 남긴다 (12/27 독립 검토: 실패를 가리지 않게)
    const key = flow && (r.started_at || r.status !== 'completed') ? `${flow}/${r.name}` : `#${i}`
    const had = last.get(key)
    if (!had || when(r) > when(had) || (when(r) === when(had) && good(had) && !good(r))) last.set(key, r)
  })
  return [
    ...[...last.values()].map((r) => ({ name: r.name, state: (r.status === 'completed' ? r.conclusion ?? 'pending' : r.status).toUpperCase(), ...(r.details_url && { link: r.details_url }) })),
    ...statuses.map((s) => ({ name: s.context, state: s.state.toUpperCase(), ...(s.target_url && { link: s.target_url }) })),
  ]
}
