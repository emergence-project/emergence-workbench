// Claude 계정 여럿 (11/16 사용자 "pro 계정을 주로 답변용으로" · "로그인 정보를 담아두고 쉽게 전환"): 설정 › 에이전트의 계정 목록 · 로그인 · 대화 종류마다 계정
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as C from '@rw/core/contract/claudeAccounts'
import type { ClaudeAccounts } from '../claudeAccounts.js'
import type { AgentRunner } from '../agentRun.js'
import { removeHere } from '../accountRemove.js'
import { knownOnly, parseBody, replies } from '../contract.js'
import { setDeviceAccounts, setDeviceJobs, setDeviceLogout, setDeviceRemove } from '../devices.js'
import { DEVICE_KEY_HEADER, type ServerConfig } from '../deviceServer.js'
import { ServerRefused, askServer, serverName } from '../serverRelay.js'
import { WorkbenchError } from '../workbench.js'
import { t, HERE } from '../i18n.js'

/**
 * 서버를 쓰는 맥 (12/1, 시안 E8eUvtr1hE7hxxUf9vXzQz 4절): 대화가 서버에서 돌아 서버의 계정을 쓰므로, 화면이 읽는 계정 목록과 대화 종류별 계정은 서버의 것.
 * ?here=1은 이 맥의 목록(「이 맥」에서 도는 대화용, 더하기 · 로그인은 이 맥에서). 서버가 기기 열쇠로 물으면 늘 이 컴퓨터의 것
 */
export interface AccountsRelay { remote(): ServerConfig | null; fetch: typeof fetch; /** 다른 컴퓨터의 앱이 맞는 기기 열쇠를 붙여 넘긴 요청인가 (deviceServer.ts deviceKeyOk) */ device?(headers: FastifyRequest['headers']): boolean }

/**
 * 앱 화면이 붙이는 머리: 계정 목록을 읽을 때(apps/web/src/api/claudeAccounts.ts)와 무엇을 바꿀 때(api/http.ts send). 이 머리가 있는 GET만 한도를 뒤에서 채운다(바깥 호출).
 * 대화가 묻지 않고 부르는 루프백 curl(agentLoopback.ts)은 이 머리를 붙일 수 없다: 묻지 않는 curl 머리는 accept · cache-control 같은 것뿐이다(core chat-loopback.ts HEADER).
 * MCP 입구(x-rw-agent)가 붙여 와도 채우지 않는다
 */
export const SCREEN_HEADER = 'x-rw-screen'
export const fromScreen = (req: Pick<FastifyRequest, 'headers'>): boolean => req.headers[SCREEN_HEADER] === '1' && req.headers['x-rw-agent'] === undefined

/** 사용자가 한 일인가: 이 컴퓨터의 화면이거나, 다른 컴퓨터의 앱이 거기서 사용자인지 보고 넘긴 것 */
export const byUser = (req: Pick<FastifyRequest, 'headers'>, relay?: Pick<AccountsRelay, 'device'>): boolean => fromScreen(req) || (req.headers['x-rw-agent'] === undefined && !!relay?.device?.(req.headers))
/** 계정을 더하고 · 빼고 · 고르고 · 로그인하는 것은 사용자만 (12/25 사용자 「돈 드는 계정은 사용자만 바꾸게하자」) */
export function userOnly(req: Pick<FastifyRequest, 'headers'>, relay?: Pick<AccountsRelay, 'device'>): void {
  if (!byUser(req, relay)) throw new WorkbenchError(403, t('계정은 사용자가 화면에서만 바꿉니다', 'Only you can change accounts, on the screen'))
}

/** 대화의 계정을 지정하는 요청: 쓴 만큼 돈을 낼 수 있는 계정(why)은 사용자만 고른다. 에이전트 도구로는 어떤 대화도 그런 계정으로 열거나 바꾸지 못한다 */
export function pickOk(req: Pick<FastifyRequest, 'headers'>, why: string | undefined, device?: AccountsRelay['device']): void {
  if (why && !byUser(req, { ...(device && { device }) })) throw new WorkbenchError(403, t(`이 계정은 사용자가 화면에서만 고릅니다: ${why}. 에이전트는 대화를 연 뒤 도구 account_propose로 이 계정을 제안할 수 있습니다.`, `Only you can pick this account, on the screen: ${why}. An agent can propose it with the tool account_propose once the conversation is open.`))
}

/** 작업 · 블록을 맡기며 여는 새 대화(core TaskStart)의 계정도 같은 기준으로. 계정을 지정하지 않았으면 보지 않는다 */
export function startOk(req: Pick<FastifyRequest, 'headers'>, chats: { costlyPick(c: { rid: string; agent?: string | undefined }, id: string | undefined): string | undefined } | undefined, rid: string, start: { agent?: string | undefined; account?: string | undefined } | undefined): void {
  if (start?.account) pickOk(req, chats?.costlyPick({ rid, agent: start.agent }, start.account))
}

/** sample: 예제 모드 · 시험이면 이 컴퓨터의 실제 계정을 보이지 않는다 (그림 · CI 산출물에 남지 않게) */
/** Codex 계정 (11/20 시안 4절)은 같은 모양으로 /api/codex-accounts에 */
/** usage = 계정마다 Claude Code 사용량 묻기 (agentRunner.ts의 usageOf): 화면이 목록을 읽을 때 비었거나 오래된 한도를 뒤에서 하나씩 채우고, 채우면 화면에 알린다 (refreshLimits) */
export function registerClaudeAccounts(app: FastifyInstance, accounts: ClaudeAccounts, sample: boolean, usage?: AgentRunner['usage'], changed?: () => void, chats?: { /** 대화 종류마다 다른 계정을 직접 골라 도는 열린 대화 수 */ picked(): C.ClaudeAccounts['picked']; /** 쉬는 열린 대화를 계정 규칙에 다시 맞춘다 */ sync(): void }, relay?: AccountsRelay): (req: FastifyRequest, id: unknown) => Promise<boolean> {
  // 예제 한도: 첫 계정은 반쯤, 둘째는 80%를 넘겨 주황, 셋째부터 아직 모름 (그림에 막대가 보이게)
  const LIMITS: (C.ClaudeAccountRow['limits'])[] = [
    { five: { used: 34, resetsAt: '2026-10-21T14:00:00.000Z' }, week: { used: 62, resetsAt: '2026-10-24T00:00:00.000Z' }, at: '2026-10-21T10:00:00.000Z' },
    { five: { used: 86, resetsAt: '2026-10-21T13:00:00.000Z' }, week: { used: 41, resetsAt: '2026-10-25T00:00:00.000Z' }, at: '2026-10-21T10:00:00.000Z' },
  ]
  // Claude의 기기 기본 로그인은 이번 주 값만 (12/2: 계정에 따라 Claude의 /usage가 five_hour를 null로 준다. 화면은 5시간 자리에 「Claude가 알려 주지 않음」)
  const WEEK_ONLY: C.ClaudeAccountRow['limits'] = { week: { used: 62, resetsAt: '2026-10-24T00:00:00.000Z' }, at: '2026-10-21T10:00:00.000Z' }
  const limitsOf = (kind: string | undefined, i: number) => kind === 'claude' && !i ? WEEK_ONLY : LIMITS[i]
  // 콘솔 계정 예 (11/30): 이번 달 추정 12.40달러 / 적은 한도
  const shown = (s0: C.ClaudeAccounts): C.ClaudeAccounts => { const picked = chats?.picked(), s = picked && Object.keys(picked).length ? { ...s0, picked } : s0; return sample
    ? { ...s, accounts: s.accounts.map(({ email: _e, plan: _p, limits: _l, billing: _b, cost: _c, spend, ...a }, i) => a.type === 'console'
      ? { ...a, cost: t('쓴 만큼 돈을 내는 콘솔 계정입니다', 'This is a Console account billed by usage'), login: true, email: 'console@example.com', billing: 'console' as const, spend: { month: '2026-10', usd: 12.4, ...(spend?.limit !== undefined && { limit: spend.limit }) } }
      : { ...a, login: true, email: i ? `name${i + 1}@example.com` : 'name@example.com', plan: s.kind === 'codex' ? 'Plus' : i ? 'Pro' : 'Max', ...(limitsOf(s.kind, i) && { limits: limitsOf(s.kind, i) }) }) }
    : s }
  /** 계정 목록 · 대화 종류별 계정을 바꾼 뒤: 고르지 않은 쉬는 대화가 따라간다 (도는 차례는 다음 차례부터) */
  const fit = (s: C.ClaudeAccounts): C.ClaudeAccounts => { chats?.sync(); return shown(s) }
  // 서버 › 기기에 올릴 로그인한 계정 (이름 · 요금제만, devices.ts)
  // 앱으로 더한 계정은 로그인이 풀려도 싣는다 (12/2 「다른 기기에 로그인하기」: 다른 기기 화면에서 다시 로그인을 건다). 로그인 중이면 주소 · 코드도
  // 기본 로그인에 붙인 이름(named)은 싣지 않는다: 서버는 이름이 있으면 더한 계정으로 보아(deviceServer.ts signedOut), 걸어 둔 기기 로그아웃이 끝나지 않는다 (12/26 독립 검토)
  if (!sample) setDeviceAccounts(accounts.kind, () => accounts.state().accounts.filter((a) => a.login || a.id !== C.DEFAULT_ACCOUNT).map((a) => ({
    kind: accounts.kind, ...(a.id !== C.DEFAULT_ACCOUNT && { name: a.name, id: a.id }), ...(a.plan && { plan: a.plan }), ...(a.limits && { limits: a.limits }),
    ...(!a.login && { off: true as const }), ...(a.signing && { signing: { ...(a.signing.url && { url: a.signing.url.slice(0, 2000) }), ...(a.signing.userCode && { userCode: a.signing.userCode.slice(0, 40) }), ...(a.signing.error && { error: a.signing.error.slice(0, 300) }) } }),
  })))
  // 다른 기기 화면에서 건 계정 일 (12/2): 더하기 · 로그인은 다른 곳에서 로그인하는 방식(remote)으로. 기본 계정은 그 기기의 터미널에서
  if (!sample) setDeviceJobs(accounts.kind, {
    busy: () => accounts.signingNow(),
    run: (job) => {
      if (job.op === 'add') { accounts.add(job.name, job.type, undefined, true); chats?.sync(); return }
      if (job.id === C.DEFAULT_ACCOUNT || !accounts.state().accounts.some((a) => a.id === job.id)) throw new WorkbenchError(409, t('그 기기에 그 계정이 없습니다', 'That account is not on that device'))
      if (job.op === 'login') accounts.login(job.id, true)
      else accounts.code(job.id, job.code)
    },
  })
  // 기기 로그아웃: 더한 계정을 뺀다 (기본 계정은 이 컴퓨터의 Claude Code · Codex 로그인이라 둔다)
  if (!sample) setDeviceLogout(accounts.kind, () => { for (const a of accounts.state().accounts) if (a.id !== C.DEFAULT_ACCOUNT) accounts.remove(a.id); chats?.sync() })
  // 다른 기기에서 건 계정 빼기 (12/2): 그 계정만. 없는 계정 · 기본 로그인은 그대로
  if (!sample) setDeviceRemove(accounts.kind, { ids: () => accounts.state().accounts.map((a) => a.id).filter((id) => id !== C.DEFAULT_ACCOUNT), remove: (id) => { accounts.remove(id); chats?.sync() } })
  const base = accounts.kind === 'codex' ? '/api/codex-accounts' : '/api/claude-accounts'
  /** 서버의 목록을 읽을 곳 (없으면 이 컴퓨터의 목록) */
  const remoteFor = (req: FastifyRequest): ServerConfig | null =>
    relay && req.headers[DEVICE_KEY_HEADER] === undefined && (req.query as { here?: string } | undefined)?.here !== '1' ? relay.remote() : null
  const fromServer = async (cfg: ServerConfig, init?: { method: string; body: unknown }): Promise<C.ClaudeAccounts> =>
    ({ ...C.ClaudeAccounts.parse(knownOnly(C.ClaudeAccounts, await askServer(cfg, base, init ?? {}, relay?.fetch))), place: { server: serverName(cfg) } })
  app.get(base, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => {
    const cfg = remoteFor(req)
    if (cfg) {
      try { return await fromServer(cfg) } catch (e) {
        return { ...shown(accounts.state()), place: { server: serverName(cfg), error: t(`서버(${serverName(cfg)})에 닿지 않아 ${HERE.ko}의 계정을 보입니다: ${e instanceof Error ? e.message : String(e)}`, `Could not reach the server (${serverName(cfg)}); showing the accounts of ${HERE.en}: ${e instanceof Error ? e.message : String(e)}`) } }
      }
    }
    if (!sample && fromScreen(req)) accounts.refreshLimits(usage, changed)
    return shown(accounts.state())
  })
  /** 계정을 더하고 로그인을 시작한다 (브라우저가 열린다) */
  app.post(base, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => {
    userOnly(req)
    const b = parseBody(C.AddAccountBody, req.body)
    return fit(accounts.add(b.name, b.type, b.limit))
  })
  /** 콘솔 계정의 월 한도 (달러, null = 지움) */
  app.post<{ Params: { id: string } }>(`${base}/:id/limit`, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => { userOnly(req); return shown(accounts.setLimit(req.params.id, parseBody(C.SpendLimitBody, req.body).limit)) })
  app.post<{ Params: { id: string } }>(`${base}/:id/login`, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => { userOnly(req); return shown(accounts.login(req.params.id)) })
  /** 로그아웃만 (줄은 남는다). 예제 모드에서는 하지 않는다: 기기 기본 로그인은 이 컴퓨터의 진짜 로그인이다 */
  app.post<{ Params: { id: string } }>(`${base}/:id/logout`, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => {
    userOnly(req)
    if (sample) throw new WorkbenchError(409, t('예제 모드에서는 로그아웃하지 않습니다', 'Signing out is off in example mode'))
    return fit(await accounts.logout(req.params.id))
  })
  /** 보이는 이름만 바꾼다 (비밀번호를 묻지 않는다, appPasswordGuard.ts NOT_ASKED) */
  app.patch<{ Params: { id: string } }>(`${base}/:id`, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => { userOnly(req); return shown(accounts.rename(req.params.id, parseBody(C.RenameAccountBody, req.body).name)) })
  /** 브라우저가 코드를 보여 주면 그 코드를 넘긴다 */
  app.post<{ Params: { id: string } }>(`${base}/:id/code`, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => { userOnly(req); return shown(accounts.code(req.params.id, parseBody(C.AccountCodeBody, req.body).code)) })
  app.post(`${base}/roles`, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => {
    // 서버로 넘어온 것은 넘긴 컴퓨터가 여기서 이미 보았다
    userOnly(req, relay)
    const b = parseBody(C.AccountRolesBody, req.body)
    // 서버를 쓰는 맥: 대화 종류별 계정은 서버에 적는다 (대화가 서버에서 돈다)
    const cfg = remoteFor(req)
    if (cfg) {
      try { await askServer(cfg, `${base}/roles`, { method: 'POST', body: b }, relay?.fetch) } catch (e) { throw new WorkbenchError(e instanceof ServerRefused ? 409 : 503, e instanceof Error ? e.message : String(e)) }
      return fromServer(cfg)
    }
    return fit(accounts.setRole(b.role, b.id))
  })
  app.delete<{ Params: { id: string } }>(`${base}/:id`, replies(C.ClaudeAccounts), async (req): Promise<C.ClaudeAccounts> => { userOnly(req); return fit(relay?.remote() ? accounts.remove(req.params.id) : removeHere(accounts, req.params.id)) })
  app.addHook('onClose', async () => accounts.stopAll())
  /** 이 계정을 고르면 쓴 만큼 돈을 낼 수 있는가 (앱 비밀번호를 묻는 표가 읽는다, appPasswordGuard.ts). 서버의 계정을 확인하지 못하면 그렇다고 본다 */
  return async (req, id) => {
    const cfg = remoteFor(req)
    const list = await (cfg ? fromServer(cfg) : Promise.resolve(shown(accounts.state()))).catch(() => undefined)
    // 「기본을 따름」은 지금의 기본 계정으로 본다
    const a = list?.accounts.find((x) => x.id === (id === C.KIND_ACCOUNT ? list.base : id))
    return !a || !!a.cost || (!sample && !cfg && !!accounts.paid(a.id))
  }
}
