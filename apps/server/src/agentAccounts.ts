// 에이전트마다 로그인한 계정 (11/9 사용자 "로그인된 계정을 확인할 수 있게 하자", 시안 https://claude.ai/artifact/3rzyEjiuLgnmBvmWLJoER8 2절)
// 그 에이전트가 이 컴퓨터에 적어 둔 로그인 정보에서 이메일과 요금제만 읽는다. 토큰은 읽어도 밖으로 내보내지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export interface Account { email?: string; plan?: string; billing?: 'console' | 'subscription' }

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v)) : {})
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
function readJson(file: string): Record<string, unknown> {
  try { return obj(JSON.parse(fs.readFileSync(file, 'utf8'))) } catch { return {} }
}
/** 요금제 이름: max → Max, chatgpt plus → Plus */
const planName = (v: string | undefined): string | undefined => (v ? v.replace(/^chatgpt[_ ]?/i, '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : undefined)

/**
 * Claude Code: ~/.claude.json의 oauthAccount.emailAddress, 요금제는 ~/.claude/.credentials.json의 subscriptionType
 * (맥은 키체인에 두어 파일이 없을 수 있다: 그때는 이메일만). CLAUDE_CONFIG_DIR이 있으면 거기서, dir을 주면 그 폴더(더한 계정, claudeAccounts.ts)에서
 */
export function claudeAccount(home = os.homedir(), dir = process.env.CLAUDE_CONFIG_DIR): Account {
  const cfg = readJson(dir ? path.join(dir, '.claude.json') : path.join(home, '.claude.json'))
  const acct = obj(cfg.oauthAccount)
  const cred = obj(readJson(path.join(dir ?? path.join(home, '.claude'), '.credentials.json')).claudeAiOauth)
  const email = str(acct.emailAddress)
  const plan = planName(str(cred.subscriptionType))
  const billing = email ? claudeBilling(acct) : undefined
  return { ...(email && { email }), ...(plan && { plan }), ...(billing && { billing }) }
}

/** 앱의 계정 목록에 보이지 않는 Claude 인증: 토큰 환경 변수와 클라우드(Bedrock · Vertex · Foundry) */
const CLAUDE_ENV_LOGIN = ['CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN']
/**
 * 새 대화의 에이전트를 고를 때 보는 Claude의 로그인 (명세 85: Claude가 로그인하지 않았으면 로그인한 다른 에이전트로 시작한다, 화면 AgentPick readyAgent).
 * accounts = 계정 목록의 계정마다 로그인했나. 하나도 없어도 환경이나 ~/.claude/settings.json이 다른 열쇠를 정했으면 모름({}): 값은 읽지 않고 있는지만 본다
 */
export function claudeLogin(accounts: readonly boolean[], o: { home?: string; env?: NodeJS.ProcessEnv } = {}): { login?: boolean } {
  if (accounts.some(Boolean)) return { login: true }
  const env = o.env ?? process.env
  const settings = readJson(path.join(env.CLAUDE_CONFIG_DIR || path.join(o.home ?? os.homedir(), '.claude'), 'settings.json'))
  const inSettings = obj(settings.env)
  return settings.apiKeyHelper || CLAUDE_ENV_LOGIN.some((k) => !!env[k] || !!inSettings[k]) ? {} : { login: false }
}

/**
 * 로그인한 것이 무엇으로 청구되나 (11/30 맥 시험, `claude auth login --console` · `--claudeai`로 로그인한 계정 폴더의 oauthAccount):
 * 구독 로그인은 organizationType이 claude_max · claude_pro 같은 claude_… 이고 billingType이 stripe_subscription,
 * 콘솔 로그인(로그인이 만든 API 키, `claude auth status`의 authMethod api_key)은 organizationType이 없고 billingType이 prepaid 같은 API 청구였다. 모르면 undefined
 */
export function claudeBilling(acct: Record<string, unknown>): 'console' | 'subscription' | undefined {
  const org = str(acct.organizationType)
  const bill = str(acct.billingType)
  if ((org && /^claude_/.test(org)) || bill === 'stripe_subscription') return 'subscription'
  if (!org && bill) return 'console'
  return undefined
}

/** JWT 가운데 토막(payload)을 읽는다. 서명은 보지 않는다(보이기만 하므로) */
export function jwtClaims(token: unknown): Record<string, unknown> {
  const part = typeof token === 'string' ? token.split('.')[1] : undefined
  if (!part) return {}
  try { return obj(JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))) } catch { return {} }
}

/** Codex: CODEX_HOME(기본 ~/.codex)의 auth.json에 든 id_token의 email과 chatgpt_plan_type. API 키로 로그인했으면 없음. dir을 주면 그 폴더(더한 계정, claudeAccounts.ts)에서 */
export function codexAccount(home = os.homedir(), dir = process.env.CODEX_HOME || path.join(home, '.codex')): Account {
  const auth = readJson(path.join(dir, 'auth.json'))
  const claims = jwtClaims(obj(auth.tokens).id_token)
  const email = str(claims.email)
  const plan = planName(str(obj(claims['https://api.openai.com/auth']).chatgpt_plan_type))
  return { ...(email && { email }), ...(plan && { plan }) }
}
