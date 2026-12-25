// 환경마다 사용자가 더한 폴더 (명세 138 PR 1, envFolders.ts). 더하고 빼는 것은 사용자만 한다
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { CHAT_ENVS, envOf } from '@rw/core'
import type { Chat } from '@rw/core/contract/agentChats'
import * as C from '@rw/core/contract/envFolders'
import { appFile } from '../agentPaths.js'
import { parseBody, replies } from '../contract.js'
import { bansOf, chatFoldersOf, checkFolder, folderProblem, loweredWhy, scanAdded, wallsHere, type Bans, type ChatFolders } from '../envFolders.js'
import { appBoxOn } from '../appBox.js'
import { t } from '../i18n.js'
import { startRoot } from '../workFolder.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

const bansHere = ({ registry, opts }: RouteContext): Bans => bansOf({ configDir: registry.configDir, appRoots: [appFile(''), ...(opts.appRepo ? [opts.appRepo.root] : [])], work: registry.workFolder ? [registry.workFolder] : [] })

/**
 * 대화 하나의 폴더: 환경의 처음 값과 사용자가 더한 것.
 * 중앙은 등록한 프로젝트 · 라이브러리 · 앱 작업 폴더, 프로젝트는 함께 고른 프로젝트(scope.also)와 라이브러리, 앱 개발은 앱 저장소를 읽는다.
 * 범위가 「전체」인 옛 프로젝트 대화는 모든 프로젝트를 고른 것으로 본다. files = 앱이 붙인 스킬의 폴더 (파일 도구로만)
 */
export function envFoldersOf(ctx: RouteContext, c: Pick<Chat, 'rid' | 'scope'>, files: string[]): ChatFolders {
  const { registry, opts } = ctx, env = envOf(c.rid), all = registry.list(), library = registry.libraryPath ? [registry.libraryPath] : []
  const app = startRoot(opts.appRepo?.root, registry.workFolder), also = c.scope.kind === 'all' ? all.map((r) => r.id) : c.scope.kind === 'project' ? c.scope.also ?? [] : []
  const base = env === 'central' ? [...library, ...all.map((r) => r.path), ...(app ? [app] : [])]
    : env === 'project' ? [...library, ...all.filter((r) => also.includes(r.id) && r.id !== c.rid).map((r) => r.path)]
      : app && !(c.scope.kind === 'app' && c.scope.app) ? [app] : []
  const added = CHAT_ENVS.flatMap((e) => registry.envFolders[e] ?? [])
  return chatFoldersOf({ base, files, added: registry.envFolders[env] ?? [], bans: bansHere(ctx), writes: added.filter((f) => f.access === 'write').map((f) => f.path), roots: [...library, ...all.map((r) => r.path), ...added.map((f) => f.path)] })
}

export function registerEnvFolders(app: FastifyInstance, ctx: RouteContext): void {
  const { registry } = ctx
  const view = async (): Promise<C.EnvFoldersView> => {
    await scanAdded(registry.envFolders)
    const bans = bansHere(ctx)
    return { envs: CHAT_ENVS.map((env) => ({ env, walls: wallsHere() && (env !== 'app' || appBoxOn()), folders: (registry.envFolders[env] ?? []).map((f) => { const problem = folderProblem(f, bans), lowered = problem ? undefined : loweredWhy(f); return { ...f, ...(problem && { problem }), ...(lowered && { lowered }) } }) })) }
  }
  const userOnly = (req: FastifyRequest) => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('환경의 폴더는 사용자만 추가하고 제거합니다. 에이전트 도구로는 바꾸지 못합니다', 'Only the user adds or removes the folders of an environment. An agent tool cannot change them'))
  }
  app.get('/api/settings/env-folders', replies(C.EnvFoldersView), async (): Promise<C.EnvFoldersView> => view())
  app.post('/api/settings/env-folders', replies(C.EnvFoldersView), async (req): Promise<C.EnvFoldersView> => {
    userOnly(req)
    const b = parseBody(C.AddFolderBody, req.body), f = await checkFolder(b.path, b.access, b.env, bansHere(ctx)), now = registry.envFolders
    const had = now[b.env] ?? []
    registry.setEnvFolders({ ...now, [b.env]: had.some((x) => x.path === f.path) ? had.map((x) => (x.path === f.path ? f : x)) : [...had, f] })
    ctx.agentChats?.foldersChanged()
    return view()
  })
  app.post('/api/settings/env-folders/remove', replies(C.EnvFoldersView), async (req): Promise<C.EnvFoldersView> => {
    userOnly(req)
    const b = parseBody(C.RemoveFolderBody, req.body), now = registry.envFolders
    registry.setEnvFolders({ ...now, [b.env]: (now[b.env] ?? []).filter((x) => x.path !== b.path) })
    ctx.agentChats?.foldersChanged()
    return view()
  })
}
