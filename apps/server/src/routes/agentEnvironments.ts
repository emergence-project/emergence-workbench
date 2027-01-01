// 에이전트가 환경마다 실제로 받는 것 (명세 133 PR 3, agentEnvironments.ts). 쓰는 길은 없다
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/agentEnvironments'
import { groupRoomOn, LIBRARY_RID, proposalsOn } from '@rw/core'
import { outsideApp } from '../adminApp.js'
import { agentEnvironment, guideDocs, type EnvOpts } from '../agentEnvironments.js'
import { devReportOn } from '../agentGuide.js'
import { sandboxReady } from '../agentIsolation.js'
import { appBoxOn } from '../appBox.js'
import { parseBody, replies } from '../contract.js'
import { scanAdded, wallsHere } from '../envFolders.js'
import { agentLang, t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'
import { envFoldersOf } from './envFolders.js'
import { fieldTools } from '../agentFieldTools.js'

export function registerAgentEnvironments(app: FastifyInstance, ctx: RouteContext): void {
  const { opts, registry, repoPath } = ctx
  /** 프로젝트 환경은 고른 프로젝트나 첫 프로젝트, 라이브러리 환경은 라이브러리 */
  const projectOf = (env: C.AgentEnv, id?: string): EnvOpts['project'] => {
    if (env === 'library') return registry.libraryPath ? { id: LIBRARY_RID, title: t('지식 · 문헌 라이브러리', 'Knowledge · literature library'), repo: repoPath(LIBRARY_RID) } : undefined
    const all = registry.list().filter((r) => r.available)
    const r = id ? all.find((x) => x.id === id) : all[0]
    if (!r && id) throw new WorkbenchError(404, t(`등록하지 않은 프로젝트: ${id}`, `Not a registered project: ${id}`))
    return r && { id: r.id, title: r.title, repo: repoPath(r.id) }
  }
  // 대화를 여는 곳(routes/agentChats.ts의 deps)과 같은 값
  const envOpts = (env: C.AgentEnv, id?: string): EnvOpts => { const project = projectOf(env, id); return {
    configDir: registry.configDir, work: registry.workFolder, devReport: devReportOn(outsideApp(opts), registry.agents), lang: agentLang(registry.ui?.language),
    room: groupRoomOn(registry.plugins), settings: registry.agents, boxed: sandboxReady().ready, appBoxed: appBoxOn() && process.env.RW_AGENT_SANDBOX !== '0', project,
    ...(project && { fieldTools: { ...fieldTools([ctx.taskWbOf(project.id)], registry.libraryPath), proposals: project.id !== LIBRARY_RID && proposalsOn(registry.agents, project.id) } }),
    ...(wallsHere() && { folders: (c) => envFoldersOf(ctx, c, []) }),
  } }
  app.get('/api/agent-environments', replies(C.AgentEnvironments), async (): Promise<C.AgentEnvironments> => {
    await scanAdded(registry.envFolders)
    const envs = await Promise.all(C.AGENT_ENVS.map((id) => agentEnvironment(id, envOpts(id))))
    return { envs: envs.map((e) => ({ id: e.id, files: e.files.length, chars: e.chars, tokens: e.tokens })), docs: guideDocs(undefined, devReportOn(outsideApp(opts), registry.agents)) }
  })
  app.get('/api/agent-environments/env', replies(C.AgentEnvironment), async (req): Promise<C.AgentEnvironment> => {
    const q = parseBody(C.AgentEnvironmentQuery, req.query)
    await scanAdded(registry.envFolders)
    return agentEnvironment(q.id, envOpts(q.id, q.project))
  })
}
