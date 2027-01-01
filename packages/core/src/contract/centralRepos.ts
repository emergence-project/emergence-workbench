/**
 * 중앙 대화의 저장소 상태 (GET /agent-central/repos, MCP repo_status, 12/1 「중앙이 읽기 명령에 허락을 묻는 문제」 1단계).
 * 중앙이 셸 반복문으로 git · gh를 훑던 것을 서버가 한 번에 읽어 준다. 읽기만 하고 받기(fetch)는 하지 않는다.
 * 경로는 마지막 이름만 싣는다(공개 저장소 · 대화 기록에 로컬 경로가 남지 않게).
 */
import { z } from 'zod'

export const REPO_KINDS = ['app', 'work', 'project', 'library'] as const
export const CI_STATES = ['passed', 'failed', 'pending', 'none'] as const

/** 작업 사본(worktree) 하나: 폴더 이름, 브랜치, 남은 고침 수, origin/main보다 앞선 커밋 수, 합쳐졌나(앞선 커밋이 없거나 그 브랜치의 PR이 합쳐짐), 폴더가 없어짐 */
export const RepoWorktree = z.object({
  name: z.string(), branch: z.string(),
  dirty: z.number().int().optional(), ahead: z.number().int().optional(),
  merged: z.boolean().optional(), missing: z.boolean().optional(),
}).strict()

/** 열린 PR 하나: CI는 검사 결과를 하나로 줄인 것 */
export const RepoPr = z.object({ number: z.number().int(), branch: z.string(), title: z.string(), draft: z.boolean().optional(), ci: z.enum(CI_STATES) }).strict()

/**
 * 저장소 하나. name = 폴더 이름(경로 없이), id = 프로젝트 id, upstream · ahead · behind = 받아 둔 ref 기준(받기 없이),
 * fetched = 마지막으로 받은 때(FETCH_HEAD), more = 목록에 적지 않은 작업 사본 수,
 * prs가 없으면 noPrs가 까닭(GitHub 저장소가 아님 · gh를 못 씀)
 */
export const RepoState = z.object({
  kind: z.enum(REPO_KINDS), name: z.string(), id: z.string().optional(),
  branch: z.string().optional(), dirty: z.number().int().optional(),
  upstream: z.string().optional(), ahead: z.number().int().optional(), behind: z.number().int().optional(),
  fetched: z.string().optional(),
  worktrees: z.array(RepoWorktree), more: z.number().int().optional(),
  prs: z.array(RepoPr).optional(), noPrs: z.enum(['not-github', 'gh-failed']).optional(),
  error: z.string().optional(),
}).strict()

export const CentralRepos = z.object({ repos: z.array(RepoState), at: z.string() }).strict()

/**
 * 중앙 대화의 gh 읽기 (GET /agent-central/gh, MCP github_read, 12/2): 중앙의 셸은 OS 격리 안이라 gh 가 돌지 않아, 서버가 정해 둔 읽기만 대신 돌린다.
 * what = 허락 목록의 하나, repo = repo_status 가 보이는 저장소(app · work · 프로젝트 id, 없으면 작업 폴더 · 앱 폴더),
 * number = PR 번호(pr-*) · 실행 id(run-*, 주소의 글이라 숫자로 바꿔 읽는다), branch = 브랜치 이름(-로 시작하지 않는 글자 · 숫자 · . _ / -)
 */
export const GH_READS = ['pr-list', 'pr-view', 'pr-checks', 'pr-comments','run-list', 'run-view', 'run-log', 'repo-view'] as const
export const CentralGhQuery = z.object({
  what: z.enum(GH_READS),
  repo: z.string().min(1).max(100).optional(),
  number: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  branch: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/).optional(),
}).strict()
/** ok = gh 가 답했다(검사 실패 · 진행 중으로 0이 아닌 끝도 답이다). repo = 저장소 폴더 이름, cut = 잘라 낸 글자 수 */
export const CentralGh = z.object({ ok: z.boolean(), repo: z.string().optional(), text: z.string(), cut: z.number().int().optional() }).strict()

export type CentralGhQuery = z.infer<typeof CentralGhQuery>
export type CentralGh = z.infer<typeof CentralGh>
export type RepoWorktree = z.infer<typeof RepoWorktree>
export type RepoPr = z.infer<typeof RepoPr>
export type RepoState = z.infer<typeof RepoState>
export type CentralRepos = z.infer<typeof CentralRepos>
