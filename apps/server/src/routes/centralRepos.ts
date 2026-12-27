// 중앙 대화가 읽는 저장소 상태 (MCP repo_status, 12/1 「중앙이 읽기 명령에 허락을 묻는 문제」 1단계, repoStatus.ts):
// 앱 폴더 · 작업 폴더 · 등록한 연구 저장소 · 지식 라이브러리마다 브랜치 · 남은 고침 · 앞섬/뒤처짐 · 작업 사본 · 열린 PR과 CI. 읽기만 한다
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import { LIBRARY_RID } from '@rw/core'
import * as C from '@rw/core/contract/centralRepos'
import { centralGh } from '../centralGh.js'
import { parseBody, replies } from '../contract.js'
import { realGh, reposState, type RepoGh, type RepoTarget } from '../repoStatus.js'
import { workFolderOf } from '../workFolder.js'
import type { RouteContext } from './context.js'

export function registerCentralRepos(app: FastifyInstance, ctx: RouteContext, gh: RepoGh = realGh): void {
  // 앱이 아는 저장소: 앱 폴더 · 작업 폴더 · 등록한 연구 저장소 · 지식 라이브러리
  const targets = (): RepoTarget[] => {
    const appRoot = ctx.opts.appRepo?.root
    const work = workFolderOf(ctx.registry.workFolder, appRoot)
    return [
      ...(appRoot ? [{ kind: 'app' as const, dir: appRoot, clones: path.join(ctx.opts.configDir, 'agent-worktrees') }] : []),
      ...(appRoot && work?.ok ? [{ kind: 'work' as const, dir: work.path }] : []),
      ...ctx.registry.list().filter((r) => r.available).map((r) => ({ kind: 'project' as const, dir: ctx.repoPath(r.id), id: r.id })),
      ...(ctx.registry.libraryPath ? [{ kind: 'library' as const, dir: ctx.repoPath(LIBRARY_RID), id: LIBRARY_RID }] : []),
    ]
  }
  app.get('/api/agent-central/repos', replies(C.CentralRepos), async (): Promise<C.CentralRepos> => reposState(targets(), gh))
  // 중앙의 gh 읽기 (MCP github_read, 12/2, centralGh.ts): 허락 목록의 읽기만, 앱이 아는 저장소에서만. 아무것도 바꾸지 않는다
  app.get('/api/agent-central/gh', replies(C.CentralGh), async (req): Promise<C.CentralGh> => centralGh(targets(), parseBody(C.CentralGhQuery, req.query), gh))
}
