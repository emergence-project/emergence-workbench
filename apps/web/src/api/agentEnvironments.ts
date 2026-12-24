// 에이전트가 환경마다 실제로 받는 것 (명세 133 PR 3, 서버 routes/agentEnvironments.ts). 읽기만
import { json, req } from './http'
import type { AgentEnv, AgentEnvironment, AgentEnvironments, GuideDocText } from '@rw/core/contract/agentEnvironments'

export const agentEnvironments = () => req('/api/agent-environments').then((r) => json<AgentEnvironments>(r))
export const agentEnvironment = (id: AgentEnv, project?: string) =>
  req(`/api/agent-environments/env?id=${id}${project ? `&project=${encodeURIComponent(project)}` : ''}`).then((r) => json<AgentEnvironment>(r))
export const guideDocText = (path: string) => req(`/api/agent-environments/doc?path=${encodeURIComponent(path)}`).then((r) => json<GuideDocText>(r))
