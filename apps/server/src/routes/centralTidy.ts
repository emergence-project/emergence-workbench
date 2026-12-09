// 중앙 대화의 정리 도구 (MCP repos_tidy · repos_pull, 12/1 사용자 결정 「중앙은 읽고 나누고 전하기만」, centralTidy.ts):
// 합쳐진 작업 사본과 그 브랜치 치우기(서버가 깨끗함 · 올라감 · 합쳐짐을 확인한 것만, 이름을 받은 것만), 작업 폴더의 main 받기(빨리감기만).
// 쓰는 곳은 따로 둔 작업 폴더뿐이다: 앱 폴더와 등록한 연구 저장소 · 지식 라이브러리에는 쓰지 않는다
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/centralTidy'
import { pullMain, tidy, type TidyDeps } from '../centralTidy.js'
import { parseBody, replies } from '../contract.js'
import { realGh, type RepoGh } from '../repoStatus.js'
import type { RouteContext } from './context.js'

export function registerCentralTidy(app: FastifyInstance, ctx: RouteContext, gh: RepoGh = realGh, idleMs?: number): void {
  const deps = (): TidyDeps => ({
    appRoot: ctx.opts.appRepo?.root,
    workFolder: ctx.registry.workFolder,
    // 등록한 연구 저장소는 지금 쓸 수 없는 것(폴더가 잠깐 없는 것)도 지킨다
    protect: [...ctx.registry.list().map((r) => r.path), ...(ctx.registry.libraryPath ? [ctx.registry.libraryPath] : [])],
    gh,
    log: (line) => app.log.info(line),
    ...(idleMs !== undefined && { idleMs }),
  })
  // 미리보기도 POST 다: origin 에서 받기(fetch)를 하므로 읽기만 하는 GET 이 아니다
  app.post('/api/agent-central/tidy', replies(C.CentralTidy), async (req): Promise<C.CentralTidy> => tidy(deps(), parseBody(C.CentralTidyBody, req.body).remove))
  app.post('/api/agent-central/pull', replies(C.CentralPull), async (): Promise<C.CentralPull> => pullMain(deps()))
}
