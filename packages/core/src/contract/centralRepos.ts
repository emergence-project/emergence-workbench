/**
 * 중앙 대화의 저장소 상태 (GET /agent-central/repos, MCP repos_status, 12/1 「중앙이 읽기 명령에 허락을 묻는 문제」 1단계).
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

export type RepoWorktree = z.infer<typeof RepoWorktree>
export type RepoPr = z.infer<typeof RepoPr>
export type RepoState = z.infer<typeof RepoState>
export type CentralRepos = z.infer<typeof CentralRepos>
