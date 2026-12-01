// 중앙 대화가 읽는 저장소 상태 (MCP repos_status, 12/1 「중앙이 읽기 명령에 허락을 묻는 문제」 1단계, repoStatus.ts):
// 앱 폴더 · 작업 폴더 · 등록한 연구 저장소 · 지식 라이브러리마다 브랜치 · 남은 고침 · 앞섬/뒤처짐 · 작업 사본 · 열린 PR과 CI. 읽기만 한다
import type { FastifyInstance } from 'fastify'
import { LIBRARY_RID } from '@rw/core'
import * as C from '@rw/core/contract/centralRepos'
import { replies } from '../contract.js'
import { realGh, reposState, type RepoGh, type RepoTarget } from '../repoStatus.js'
import { workFolderOf } from '../workFolder.js'
import type { RouteContext } from './context.js'

export function registerCentralRepos(app: FastifyInstance, ctx: RouteContext, gh: RepoGh = realGh): void {
  app.get('/api/agent-central/repos', replies(C.CentralRepos), async (): Promise<C.CentralRepos> => {
    const appRoot = ctx.opts.appRepo?.root
    const work = workFolderOf(ctx.registry.workFolder, appRoot)
    const targets: RepoTarget[] = [
      ...(appRoot ? [{ kind: 'app' as const, dir: appRoot }] : []),
      ...(appRoot && work?.ok ? [{ kind: 'work' as const, dir: work.path }] : []),
      ...ctx.registry.list().filter((r) => r.available).map((r) => ({ kind: 'project' as const, dir: ctx.repoPath(r.id), id: r.id })),
      ...(ctx.registry.libraryPath ? [{ kind: 'library' as const, dir: ctx.repoPath(LIBRARY_RID), id: LIBRARY_RID }] : []),
    ]
    return reposState(targets, gh)
  })
}
