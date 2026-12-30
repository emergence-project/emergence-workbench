// 에이전트의 이름표 (agentChatsItems.ts에서 나눔: 프로젝트의 새 대화 값 research.ts도 쓴다)
import { z } from 'zod'

/**
 * 대화를 맡는 에이전트 (10/30 사용자 결정 "둘 다, 공통 규약(ACP)으로"): claude-code = Agent SDK, codex · gemini = Agent Client Protocol.
 * 대화마다 하나로 정하고 바꾸지 않는다 (세션이 에이전트마다 따로라서)
 */
export const AGENT_KINDS = ['claude-code', 'codex', 'gemini'] as const
/**
 * 사용자가 설정 › 에이전트 › 맡길 에이전트에 더한 ACP 에이전트 (12/14 사용자 결정 「에이전트 추가 · 삭제」): x- + 화면 이름 (@부르기에 쓰는 글자 · 숫자).
 * 기본 제공 셋과 겹치지 않게 앞에 x-를 붙인다. 이 컴퓨터의 설정 폴더(acp-agents.json)에 둔다 (apps/server/src/acpCustom.ts)
 */
export const CUSTOM_AGENT_NAME = /^[A-Za-z][A-Za-z0-9]{0,23}$/
export const CustomAgentId = z.templateLiteral(['x-', z.string().regex(CUSTOM_AGENT_NAME)])
/** 대화 · 방이 받는 에이전트: 기본 제공 셋 또는 사용자가 더한 것 */
export const AgentId = z.union([z.enum(AGENT_KINDS), CustomAgentId])
