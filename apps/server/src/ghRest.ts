/**
 * GitHub의 GraphQL 호출 한도가 찼을 때 PR과 검사를 REST로 읽는다 (12/27 피드백 「app_checks」).
 * gh pr list · gh pr checks · gh pr view는 GraphQL이고, gh api repos/…는 REST다. 두 한도는 따로 센다: GraphQL이 차도 REST로는 읽힌다.
 * 평소에는 쓰지 않는다: 부르는 수가 더 많다. 둘 다 찼으면 풀리는 때를 적은 GhLimited(429)를 던진다.
 * 쓰는 곳: app_checks(appWorktree.ts), 중앙 github_read(centralGh.ts). 합치기 관문(highRisk.ts)은 쓰지 않는다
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
