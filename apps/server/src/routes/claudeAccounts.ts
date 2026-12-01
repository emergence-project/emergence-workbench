// Claude 계정 여럿 (11/16 사용자 "pro 계정을 주로 답변용으로" · "로그인 정보를 담아두고 쉽게 전환"): 설정 › 에이전트의 계정 목록 · 로그인 · 대화 종류마다 계정
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as C from '@rw/core/contract/claudeAccounts'
import type { ClaudeAccounts } from '../claudeAccounts.js'
import type { AgentRunner } from '../agentRun.js'
import { parseBody, replies } from '../contract.js'
import { setDeviceAccounts, setDeviceLogout } from '../devices.js'

/**
 * 앱 화면이 계정 목록을 읽을 때만 붙이는 머리 (apps/web/src/api/claudeAccounts.ts). 이 머리가 있는 GET만 한도를 뒤에서 채운다(바깥 호출).
 * 대화가 묻지 않고 부르는 루프백 curl(agentLoopback.ts)은 이 머리를 붙일 수 없다: 묻지 않는 curl 머리는 accept · cache-control 같은 것뿐이다(core chat-loopback.ts HEADER).
 * MCP 입구(x-rw-agent)가 붙여 와도 채우지 않는다
 */
export const SCREEN_HEADER = 'x-rw-screen'
export const fromScreen = (req: Pick<FastifyRequest, 'headers'>): boolean => req.headers[SCREEN_HEADER] === '1' && req.headers['x-rw-agent'] === undefined

/** sample: 예제 모드 · 시험이면 이 컴퓨터의 실제 계정을 보이지 않는다 (그림 · CI 산출물에 남지 않게) */
/** Codex 계정 (11/20 시안 4절)은 같은 모양으로 /api/codex-accounts에 */
/** usage = 계정마다 Claude Code 사용량 묻기 (agentRunner.ts의 usageOf): 화면이 목록을 읽을 때 비었거나 오래된 한도를 뒤에서 하나씩 채우고, 채우면 화면에 알린다 (refreshLimits) */
export function registerClaudeAccounts(app: FastifyInstance, accounts: ClaudeAccounts, sample: boolean, usage?: AgentRunner['usage'], changed?: () => void, chats?: { /** 대화 종류마다 다른 계정을 직접 골라 도는 열린 대화 수 */ picked(): C.ClaudeAccounts['picked']; /** 쉬는 열린 대화를 계정 규칙에 다시 맞춘다 */ sync(): void }): void {
  // 예제 한도: 첫 계정은 반쯤, 둘째는 80%를 넘겨 주황, 셋째부터 아직 모름 (그림에 막대가 보이게)
  const LIMITS: (C.ClaudeAccountRow['limits'])[] = [
    { five: { used: 34, resetsAt: '2026-10-21T14:00:00.000Z' }, week: { used: 62, resetsAt: '2026-10-24T00:00:00.000Z' }, at: '2026-10-21T10:00:00.000Z' },
    { five: { used: 86, resetsAt: '2026-10-21T13:00:00.000Z' }, week: { used: 41, resetsAt: '2026-10-25T00:00:00.000Z' }, at: '2026-10-21T10:00:00.000Z' },
  ]
  // 콘솔 계정 예 (11/30): 이번 달 추정 12.40달러 / 적은 한도
  const shown = (s0: C.ClaudeAccounts): C.ClaudeAccounts => { const picked = chats?.picked(), s = picked && Object.keys(picked).length ? { ...s0, picked } : s0; return sample
    ? { ...s, accounts: s.accounts.map(({ email: _e, plan: _p, limits: _l, billing: _b, spend, ...a }, i) => a.type === 'console'
      ? { ...a, login: true, email: 'console@example.com', billing: 'console' as const, spend: { month: '2026-10', usd: 12.4, ...(spend?.limit !== undefined && { limit: spend.limit }) } }
      : { ...a, login: true, email: i ? `name${i + 1}@example.com` : 'name@example.com', plan: s.kind === 'codex' ? 'Plus' : i ? 'Pro' : 'Max', ...(LIMITS[i] && { limits: LIMITS[i] }) }) }
    : s }
  /** 계정 목록 · 대화 종류별 계정을 바꾼 뒤: 고르지 않은 쉬는 대화가 따라간다 (도는 차례는 다음 차례부터) */
  const fit = (s: C.ClaudeAccounts): C.ClaudeAccounts => { chats?.sync(); return shown(s) }
  // 서버 › 기기에 올릴 로그인한 계정 (이름 · 요금제만, devices.ts)
  if (!sample) setDeviceAccounts(accounts.kind, () => accounts.state().accounts.filter((a) => a.login).map((a) => ({ kind: accounts.kind, ...(a.id !== C.DEFAULT_ACCOUNT && { name: a.name }), ...(a.plan && { plan: a.plan }) })))
  // 기기 로그아웃: 더한 계정을 뺀다 (기본 계정은 이 컴퓨터의 Claude Code · Codex 로그인이라 둔다)
  if (!sample) setDeviceLogout(accounts.kind, () => { for (const a of accounts.state().accounts) if (a.id !== C.DEFAULT_ACCOUNT) accounts.remove(a.id); chats?.sync() })
  const base = accounts.kind === 'codex' ? '/api/codex-accounts' : '/api/claude-accounts'
  app.get(base, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => {
    if (!sample && fromScreen(req)) accounts.refreshLimits(usage, changed)
    return shown(accounts.state())
  })
  /** 계정을 더하고 로그인을 시작한다 (브라우저가 열린다) */
  app.post(base, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => {
    const b = parseBody(C.AddAccountBody, req.body)
    return fit(accounts.add(b.name, b.type, b.limit))
  })
  /** 콘솔 계정의 월 한도 (달러, null = 지움) */
  app.post<{ Params: { id: string } }>(`${base}/:id/limit`, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => shown(accounts.setLimit(req.params.id, parseBody(C.SpendLimitBody, req.body).limit)))
  app.post<{ Params: { id: string } }>(`${base}/:id/login`, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => shown(accounts.login(req.params.id)))
  /** 브라우저가 코드를 보여 주면 그 코드를 넘긴다 */
  app.post<{ Params: { id: string } }>(`${base}/:id/code`, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => shown(accounts.code(req.params.id, parseBody(C.AccountCodeBody, req.body).code)))
  app.post(`${base}/roles`, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => {
    const b = parseBody(C.AccountRolesBody, req.body)
    return fit(accounts.setRole(b.role, b.id))
  })
  app.delete<{ Params: { id: string } }>(`${base}/:id`, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => fit(accounts.remove(req.params.id)))
  app.addHook('onClose', async () => accounts.stopAll())
}
