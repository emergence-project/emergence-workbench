/**
 * 에이전트 제안 플러그인의 서버 쪽 (12/2 사용자 결정 「앱의 에이전트도 개선점을 제시 … 검수자도 두자」, 설정 › 기능에서 끈다).
 * API · 정기 검수(routes.ts), MCP 도구(mcp.ts). 파일은 store.ts, 검수 조건 · 지시는 screen.ts. 규칙은 docs/feedback/README.md 9절
 */
import type { ServerPlugin } from '../index.js'
import { PROPOSALS_MANIFEST } from '@rw/core/plugins/proposals'
import { registerProposals } from './routes.js'
import { PROPOSALS_INSTRUCTIONS, registerProposalTools } from './mcp.js'

export const proposalsPlugin: ServerPlugin = {
  manifest: PROPOSALS_MANIFEST,
  routes: registerProposals,
  mcp: { instructions: PROPOSALS_INSTRUCTIONS, register: registerProposalTools, perChat: true },
}
