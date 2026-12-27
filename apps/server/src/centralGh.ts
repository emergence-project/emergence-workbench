/**
 * 중앙 대화의 gh 읽기 (12/2, MCP github_read · GET /api/agent-central/gh). 중앙의 셸은 OS 격리 안에서 돌아 gh 가 로그인 파일을 읽지 못한다(agentSandbox.ts):
 * 중앙이 실제로 쓰는 읽기 몇 가지만 서버가 대신 돌린다.
 * - 허락 목록: 하위 명령은 아래 표의 일곱 뿐이고 인자는 서버가 짠다. 받는 값은 번호(양의 정수)와 브랜치 이름(계약의 무늬, -로 시작하지 않는다)뿐이다
 * - 저장소: 앱이 아는 것만 (앱 폴더 · 작업 폴더 · 등록한 연구 저장소 · 지식 라이브러리) 가운데 GitHub 저장소. gh 는 그 폴더에서 셸 없이 돈다
 * - 읽기만: 바꾸는 gh(merge · comment · edit · create)는 없다. 그런 일은 PR 을 가진 하위 대화가 한다(app_merge)
 */
import path from 'node:path'
import type { CentralGh, CentralGhQuery } from '@rw/core/contract/centralRepos'
import { failedFirst } from './ciLog.js'
import { GhLimited, orRest, restChecks, restPrs } from './ghRest.js'
import { onGithub, type RepoGh, type RepoTarget } from './repoStatus.js'

/** 답의 길이 한도 (글자). run-log 는 실패한 줄과 끝을(ciLog.ts), 나머지는 처음을 남긴다 */
const MAX = 12_000
const REPO_FIELDS = 'nameWithOwner,description,visibility,isPrivate,defaultBranchRef,url,pushedAt'

/** 요청 → gh 인자. 모자란 값이 있으면 그 까닭(글) */
export function ghArgs(b: CentralGhQuery): string[] | string {
  const target = b.number !== undefined ? [String(b.number)] : b.branch ? [b.branch] : []
  switch (b.what) {
    case 'pr-list': return ['pr', 'list', '--state', 'open', '--limit', '30', ...(b.branch ? ['--head', b.branch] : [])]
    case 'pr-view': return target.length ? ['pr', 'view', ...target] : 'pr-view needs number or branch'
    case 'pr-checks': return target.length ? ['pr', 'checks', ...target] : 'pr-checks needs number or branch'
    case 'run-list': return ['run', 'list', '--limit', '15', ...(b.branch ? ['--branch', b.branch] : [])]
    case 'run-view': return b.number !== undefined ? ['run', 'view', String(b.number)] : 'run-view needs number (the run id from run-list or pr-checks)'
    case 'run-log': return b.number !== undefined ? ['run', 'view', String(b.number), '--log-failed'] : 'run-log needs number (the run id from run-list or pr-checks)'
    case 'repo-view': return ['repo', 'view', '--json', REPO_FIELDS]
  }
}

/** 저장소 고르기: app · work · 프로젝트 id. 적지 않으면 작업 폴더, 없으면 앱 폴더 */
export function ghTarget(targets: readonly RepoTarget[], repo?: string): RepoTarget | undefined {
  if (repo) return targets.find((t) => (t.kind === 'app' || t.kind === 'work' ? t.kind === repo : t.id === repo))
  return targets.find((t) => t.kind === 'work') ?? targets.find((t) => t.kind === 'app')
}

const outOf = (e: unknown, k: 'stdout' | 'stderr'): string => { const v: unknown = e && typeof e === 'object' ? Reflect.get(e, k) : undefined; return typeof v === 'string' ? v : '' }

/** gh pr checks의 표 대신: 검사 이름 · 상태 · 링크를 한 줄씩 */
async function checksByRest(gh: RepoGh, dir: string, b: CentralGhQuery): Promise<string> {
  const number = b.number ?? (b.branch ? (await restPrs(gh, dir, b.branch)).find((p) => !p.isCrossRepository)?.number : undefined)
  if (number === undefined) return `No open pull request for ${b.branch ?? 'this branch'}.`
  const rows = (await restChecks(gh, dir, number)).map((c) => [c.name, c.state.toLowerCase(), c.link].filter(Boolean).join('\t'))
  return `Read through REST because the GraphQL rate limit is used up; states are GitHub's own words (success, failure, in_progress, ...).\n${rows.join('\n') || 'No checks reported yet.'}`
}

export async function centralGh(targets: readonly RepoTarget[], b: CentralGhQuery, gh: RepoGh): Promise<CentralGh> {
  const t = ghTarget(targets, b.repo)
  const known = targets.map((x) => (x.kind === 'app' || x.kind === 'work' ? x.kind : x.id)).filter(Boolean).join(', ')
  if (!t) return { ok: false, text: `No such repository${b.repo ? ` "${b.repo}"` : ''}. Known: ${known || 'none'}.` }
  const repo = path.basename(t.dir)
  if (!(await onGithub(t.dir))) return { ok: false, repo, text: 'This repository is not on GitHub.' }
  const args = ghArgs(b)
  if (typeof args === 'string') return { ok: false, repo, text: args }
  // 검사가 실패 · 진행 중이면 gh 는 0이 아닌 값으로 끝나지만 표는 낸다: 표준 출력이 있으면 답으로 본다
  // GraphQL 호출 한도가 찼으면 검사는 REST로 읽고, 나머지는 풀리는 때를 알린다 (12/27 피드백, ghRest.ts)
  const out = await orRest(gh, t.dir, () => gh(t.dir, args), b.what === 'pr-checks' ? () => checksByRest(gh, t.dir, b) : undefined)
    .then((s) => ({ ok: true, s }), (e: unknown) => (outOf(e, 'stdout').trim() ? { ok: true, s: outOf(e, 'stdout') } : { ok: false, s: e instanceof GhLimited ? e.message : outOf(e, 'stderr').trim() || 'gh is not available or not logged in on this computer.' }))
  const s = out.s.trim() || '(no output)'
  const cut = Math.max(0, s.length - MAX)
  return { ok: out.ok, repo, text: cut ? (b.what === 'run-log' ? failedFirst(s, MAX) : s.slice(0, MAX)) : s, ...(cut && { cut }) }
}
