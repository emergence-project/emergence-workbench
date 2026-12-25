// 대화의 에이전트가 무엇인지 (AgentPick.tsx에서 나눔: ClaudeAccountsSettings.tsx도 써서 서로 불러오지 않게)
import type { AgentKind } from './api'

/** 사용자가 더한 에이전트 (x-이름, 12/14 설정 › 에이전트 › 맡길 에이전트) */
export const isCustomAgent = (v: string | undefined): v is `x-${string}` => !!v && /^x-[A-Za-z][A-Za-z0-9]{0,23}$/.test(v)
/** 저장된 값이 모르는 에이전트면 Claude */
export const agentOf = (v: string | undefined): AgentKind => (v === 'codex' || v === 'gemini' || isCustomAgent(v) ? v : 'claude-code')
/** Claude만 되는 것 (계획 · 되돌리기 · 탐색 하위 에이전트 · 맥락 막대) */
export const isClaude = (v: string | undefined) => agentOf(v) === 'claude-code'
