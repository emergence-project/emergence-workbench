// Claude 말고 대화 · 방을 맡는 실행기 고르기 (agentChatsBase.ts에서 나눔): Codex · Gemini, 사용자가 더한 ACP 에이전트 (x-이름, 12/14 설정 › 에이전트 › 에이전트 계정)
import type { AgentRunner } from './agentRun.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export interface OtherRunners {
  /** Codex · Gemini (ACP, 없으면 Claude 실행기가 모두 맡는다: 시험) */
  others?: Partial<Record<'codex' | 'gemini', AgentRunner>>
  /** 사용자가 더한 ACP 에이전트 (목록에 없으면 undefined) */
  otherFor?: (agent: string) => AgentRunner | undefined
  /** 사용자가 더한 에이전트의 id (/토론의 @이름: 방에 없어도 부른다) */
  customIds?: () => `x-${string}`[]
  /** Gemini CLI에 새 일을 맡길 수 있는가 (API 키가 있을 때만, agentKinds.ts geminiForNew). 없으면 가리지 않는다 */
  geminiForNew?: () => boolean
}

/** 그 에이전트의 실행기 (Claude면 undefined). 설정에서 지운 x-이름은 Claude로 몰래 돌리지 않고 알린다 */
export function otherRunnerOf(d: OtherRunners, agent: string | undefined): AgentRunner | undefined {
  if (agent === 'codex' || agent === 'gemini') return d.others?.[agent]
  if (!agent?.startsWith('x-')) return undefined
  const r = d.otherFor?.(agent)
  if (!r) throw new WorkbenchError(404, t(`${agent.slice(2)}는 이 기기의 에이전트 목록에 없습니다. 설정 › 에이전트 › 에이전트 계정에서 추가하세요`, `${agent.slice(2)} is not in this device's list of agents. Add it under Settings › Agents › Agent accounts`))
  return r
}
