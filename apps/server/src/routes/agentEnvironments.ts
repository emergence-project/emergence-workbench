// 에이전트가 환경마다 실제로 받는 것 (명세 133 PR 3, agentEnvironments.ts). 쓰는 길은 없다
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/agentEnvironments'
import { groupRoomOn, LIBRARY_RID } from '@rw/core'
import { outsideApp } from '../adminApp.js'
import { agentEnvironment, guideDocs, guideDocText, type EnvOpts } from '../agentEnvironments.js'
import { devReportOn } from '../agentGuide.js'
import { sandboxReady } from '../agentIsolation.js'
import { appBoxOn } from '../appBox.js'
import { parseBody, replies } from '../contract.js'
import { agentLang, t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

export function registerAgentEnvironments(app: FastifyInstance, { opts, registry, repoPath }: RouteContext): void {
  /** 고른 프로젝트, 없으면 첫 프로젝트, 프로젝트가 없으면 라이브러리 */
  const projectOf = (id?: string): EnvOpts['project'] => {
    const all = registry.list().filter((r) => r.available)
    const r = id ? all.find((x) => x.id === id) : all[0]
    if (r) return { id: r.id, title: r.title, repo: repoPath(r.id) }
    if (id && id !== LIBRARY_RID) throw new WorkbenchError(404, t(`등록하지 않은 프로젝트: ${id}`, `Not a registered project: ${id}`))
    return registry.libraryPath ? { id: LIBRARY_RID, title: t('지식 라이브러리', 'Knowledge library'), repo: repoPath(LIBRARY_RID) } : undefined
  }
  // 대화를 여는 곳(routes/agentChats.ts의 deps)과 같은 값
  const envOpts = (project?: string): EnvOpts => ({
    configDir: registry.configDir, work: registry.workFolder, devReport: devReportOn(outsideApp(opts), registry.agents), lang: agentLang(registry.ui?.language),
    room: groupRoomOn(registry.plugins), settings: registry.agents, boxed: sandboxReady().ready, appBoxed: appBoxOn() && process.env.RW_AGENT_SANDBOX !== '0', project: projectOf(project),
  })
  app.get('/api/agent-environments', replies(C.AgentEnvironments), async (): Promise<C.AgentEnvironments> => {
    const o = envOpts()
    const envs = await Promise.all(C.AGENT_ENVS.map((id) => agentEnvironment(id, o)))
    return { envs: envs.map((e) => ({ id: e.id, files: e.files.length, chars: e.chars, tokens: e.tokens })), docs: guideDocs() }
  })
  app.get('/api/agent-environments/env', replies(C.AgentEnvironment), async (req): Promise<C.AgentEnvironment> => {
    const q = parseBody(C.AgentEnvironmentQuery, req.query)
    return agentEnvironment(q.id, envOpts(q.project))
  })
  app.get('/api/agent-environments/doc', replies(C.GuideDocText), async (req): Promise<C.GuideDocText> => {
    const { path } = parseBody(C.GuideDocQuery, req.query)
    const text = guideDocText(path)
    if (text === null) throw new WorkbenchError(404, t('에이전트 지침에 없는 글입니다', 'Not in the agent guidance'))
    return { path, text }
  })
}
