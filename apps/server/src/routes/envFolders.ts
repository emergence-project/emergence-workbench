// 환경마다 사용자가 더한 폴더와 정한 사이트 (명세 138, envFolders.ts · envNet.ts). 바꾸는 것은 사용자만 한다: 화면이나, 에이전트가 연 카드의 답
import os from 'node:os'
import path from 'node:path'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { CHAT_ENVS, envOf, type ChatEnv } from '@rw/core'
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
import type { EnvDeps } from '../agentEnvAsk.js'
import type { OwnFolders } from '../agentChatsStored.js'
import { heldBy, mergeFolder, removeFolder, type Now } from '../envFolderMerge.js'
import type { AddedFolder } from '../envFolderParts.js'
import { blockedLog } from '../envBlocked.js'
import { ALL_SITES, netNarrowed, siteOf } from '../envNet.js'

const bansHere = ({ registry, opts }: RouteContext): Bans => bansOf({ configDir: registry.configDir, appRoots: [appFile(''), ...(opts.appRepo ? [opts.appRepo.root] : [])], work: registry.workFolder ? [registry.workFolder] : [] })

/**
 * 대화 하나의 폴더: 환경의 처음 값과 사용자가 더한 것.
 * 중앙은 등록한 프로젝트 · 라이브러리 · 앱 작업 폴더, 프로젝트는 함께 고른 프로젝트(scope.also)와 라이브러리, 앱 개발은 앱 저장소를 읽는다.
 * 그 밖의 등록한 프로젝트 · 라이브러리 · 앱 작업 폴더도 모두 읽는다 (more, 12/25 사용자 승인). 앱의 지침에는 목록을 적지 않는다. worktree에서 도는 대화는 제 프로젝트의 본체 폴더도 읽는다.
 * own = 카드에서 「이 대화만」 허락한 폴더 (agentEnvAsk.ts): 이 대화에만 열고, 다른 대화의 것은 옮기지 못하게만 한다.
 * 범위가 「전체」인 옛 프로젝트 대화는 모든 프로젝트를 고른 것으로 본다. files = 앱이 붙인 스킬의 폴더 (파일 도구로만)
 */
export function envFoldersOf(ctx: RouteContext, c: Pick<Chat, 'rid' | 'scope'> & { worktree?: string | undefined }, files: string[], own: OwnFolders = { mine: [], all: [] }): ChatFolders {
  const { registry, opts } = ctx, env = envOf(c.rid), all = registry.list(), library = registry.libraryPath ? [registry.libraryPath] : []
  const app = startRoot(opts.appRepo?.root, registry.workFolder), also = c.scope.kind === 'all' ? all.map((r) => r.id) : c.scope.kind === 'project' ? c.scope.also ?? [] : []
  const base = env === 'central' ? [...library, ...all.map((r) => r.path), ...(app ? [app] : [])]
    : env === 'project' ? [...library, ...all.filter((r) => also.includes(r.id) && r.id !== c.rid).map((r) => r.path)]
      : app && !(c.scope.kind === 'app' && c.scope.app) ? [app] : []
  const added = [...CHAT_ENVS.flatMap((e) => registry.envFolders[e] ?? []), ...own.all]
  // 같은 폴더가 환경과 이 대화 모두에 있으면 「읽기와 수정」 하나만 남긴다: 둘 다 두면 읽기가 이긴다
  const mine = [...(registry.envFolders[env] ?? []), ...own.mine], writes = new Set(mine.filter((f) => f.access === 'write').map((f) => f.path))
  const more = [...library, ...all.filter((r) => r.id !== c.rid || c.worktree).map((r) => r.path), ...(app ? [app] : [])]
  return chatFoldersOf({ base, more, files, added: mine.filter((f) => f.access === 'write' || !writes.has(f.path)), bans: bansHere(ctx), writes: added.filter((f) => f.access === 'write').map((f) => f.path), roots: [...library, ...all.map((r) => r.path), ...added.map((f) => f.path)] })
}

const nowOf = (bans: Bans): Now => ({ bad: (x) => !!folderProblem(x, bans), low: (x) => !!loweredWhy(x) })
/** 환경에 폴더를 더한다. 이미 있으면 접근을 바꾸고, 겹치는 폴더는 합친다 (envFolderMerge.ts). ok = 합쳐서 수정할 수 있게 되어도 된다고 확인한 폴더. 확인이 남았으면 바꾸지 않는다. 먼저 scanAdded로 훑어 둔다: 「읽기」로 낮춘 상위인지 알아야 한다 */
function putFolder(ctx: RouteContext, env: ChatEnv, f: AddedFolder, o: { ok?: string[] | undefined; asked?: boolean }): C.EnvFoldersView['said'] {
  const { registry } = ctx, now = registry.envFolders, r = mergeFolder(now[env] ?? [], f, { ...nowOf(bansHere(ctx)), ...(o.asked && { asked: true }) })
  if (r.widened.some((p) => !o.ok?.includes(p))) return { confirm: r.widened }
  registry.setEnvFolders({ ...now, [env]: r.list })
  return r.covered ? { covered: r.covered, ...(r.editable && { editable: r.editable }) } : r.merged.length ? { merged: r.merged } : undefined
}

/** 「읽기와 수정」으로 추가했지만 바깥의 「읽기」 폴더가 막는 폴더면 그 까닭 */
function heldWhy(list: AddedFolder[], f: AddedFolder, bans: Bans): string | undefined {
  const by = f.access === 'write' ? heldBy(list, f, nowOf(bans)) : undefined
  return by && t(`「읽기」 폴더 ${path.basename(by.path)} 안이라 지금은 「읽기」로만 씁니다`, `It is inside the Read folder ${path.basename(by.path)}, so it is read only for now`)
}

const tooMany = () => new WorkbenchError(409, t(`한 환경에는 사이트를 ${C.SITES_MAX}개까지 추가합니다. 설정 › 에이전트 › 환경에서 제거한 뒤 다시 하세요`, `An environment takes up to ${C.SITES_MAX} sites. Remove some in Settings › Agents › Environments, then try again`))

/** 대화가 환경의 설정을 읽고, 사용자가 카드에서 「환경에 추가」를 고르면 고치는 것 (agentEnvAsk.ts) */
export function envDeps(ctx: RouteContext): EnvDeps {
  const { registry } = ctx, log = blockedLog(registry.configDir)
  return {
    net: (env) => registry.envNets[env],
    check: async (path, access, env) => { await scanAdded(registry.envFolders); return checkFolder(path, access, env, bansHere(ctx), true) },
    addFolder: (env, f) => { putFolder(ctx, env, f, { asked: true }) },
    addSite: (env, host) => { const net = registry.envNets[env] ?? ALL_SITES; if (net.sites.includes(host)) return; if (net.sites.length >= C.SITES_MAX) throw tooMany(); registry.setEnvNets({ ...registry.envNets, [env]: { ...net, sites: [...net.sites, host] } }) },
    blocked: log.add,
  }
}

export function registerEnvFolders(app: FastifyInstance, ctx: RouteContext): void {
  const { registry } = ctx, log = blockedLog(registry.configDir)
  const view = async (said?: C.EnvFoldersView['said']): Promise<C.EnvFoldersView> => {
    await scanAdded(registry.envFolders)
    const bans = bansHere(ctx)
    return { home: os.homedir(), envs: CHAT_ENVS.map((env) => ({ env, walls: wallsHere() && (env !== 'app' || appBoxOn()), folders: (registry.envFolders[env] ?? []).map((f) => { const problem = folderProblem(f, bans), lowered = problem ? undefined : loweredWhy(f) ?? heldWhy(registry.envFolders[env] ?? [], f, bans); return { ...f, ...(problem && { problem }), ...(lowered && { lowered }) } }), net: registry.envNets[env] ?? ALL_SITES, blocked: log.often(env) })), ...(said && { said }) }
  }
  const userOnly = (req: FastifyRequest) => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('환경의 폴더와 사이트는 사용자만 정합니다. 에이전트 도구로는 바꾸지 못합니다', 'Only the user sets the folders and sites of an environment. An agent tool cannot change them'))
  }
  app.get('/api/settings/env-folders', replies(C.EnvFoldersView), async (): Promise<C.EnvFoldersView> => view())
  app.post('/api/settings/env-folders', replies(C.EnvFoldersView), async (req): Promise<C.EnvFoldersView> => {
    userOnly(req)
    const b = parseBody(C.AddFolderBody, req.body)
    const f = await checkFolder(b.path, b.access, b.env, bansHere(ctx))
    await scanAdded(registry.envFolders)
    const said = putFolder(ctx, b.env, f, { ok: b.merge })
    if (!said?.confirm) ctx.agentChats?.foldersChanged()
    return view(said)
  })
  app.post('/api/settings/env-folders/remove', replies(C.EnvFoldersView), async (req): Promise<C.EnvFoldersView> => {
    userOnly(req)
    const b = parseBody(C.RemoveFolderBody, req.body)
    await scanAdded(registry.envFolders)
    const now = registry.envFolders, r = removeFolder(now[b.env] ?? [], b.path, nowOf(bansHere(ctx)))
    if (r.widened.some((p) => !b.merge?.includes(p))) return view({ confirm: r.widened })
    registry.setEnvFolders({ ...now, [b.env]: r.list })
    ctx.agentChats?.foldersChanged()
    return view()
  })
  /** 환경의 네트워크 (PR 2): 통째로 바꾼다. 좁히면 그 환경의 열린 대화를 닫아 다음 차례부터 막는다 */
  app.post('/api/settings/env-net', replies(C.EnvFoldersView), async (req): Promise<C.EnvFoldersView> => {
    userOnly(req)
    const { env, ...b } = parseBody(C.EnvNetBody, req.body), was = registry.envNets[env] ?? ALL_SITES
    const sites = b.sites.map((s) => {
      const site = siteOf(s, true)
      if (!site) throw new WorkbenchError(400, t(`「${s}」은 추가할 수 없습니다. example.org나 *.example.org처럼 공개 사이트의 이름을 적으세요`, `"${s}" cannot be added. Give the name of a public site, such as example.org or *.example.org`))
      return site
    })
    const net = { ...b, sites: [...new Set(sites)] }
    if (net.sites.length > C.SITES_MAX) throw tooMany()
    registry.setEnvNets({ ...registry.envNets, [env]: net })
    if (netNarrowed(was, net)) ctx.agentChats?.netNarrowed(env)
    return view()
  })
}
