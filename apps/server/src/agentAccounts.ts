// 에이전트마다 로그인한 계정 (11/9 사용자 "로그인된 계정을 확인할 수 있게 하자", 시안 https://claude.ai/artifact/3rzyEjiuLgnmBvmWLJoER8 2절)
// 그 에이전트가 이 컴퓨터에 적어 둔 로그인 정보에서 이메일과 요금제만 읽는다. 토큰은 읽어도 밖으로 내보내지 않는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { t } from './i18n.js'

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

/** 돈이 드는지 확인하지 못했을 때의 이유 (claudePaid · codexPaid가 준다) */
const UNSURE = {
  login: () => t('API 키나 다른 로그인이 설정되어 있어 구독으로 도는지 확인할 수 없습니다', 'An API key or another sign-in is configured, so it is not certain that the subscription is used'),
  plan: () => t('구독 계정인지 확인하지 못했습니다', 'Could not confirm that this is a subscription'),
  extra: () => t('추가 사용량이 꺼져 있는지 확인하지 못했습니다. 사용량을 읽으면 다시 봅니다', 'Could not confirm that extra usage is off. It is checked again when the usage is read'),
  codexPlan: () => t('한도에 닿으면 멈추는 요금제인지 확인하지 못했습니다', 'Could not confirm that this plan stops at its limit'),
  credits: () => t('크레딧이 없는지 확인하지 못했습니다. 사용량을 읽으면 다시 봅니다', 'Could not confirm that it has no credits. It is checked again when the usage is read'),
}
/** 그 이유가 「돈이 든다」가 아니라 「확인하지 못함」인가 (명세 140 「잊었을 때」의 창이 갈라 보인다) */
export const paidUnsure = (why: string): boolean => Object.values(UNSURE).some((f) => f() === why)

/**
 * 쓴 만큼 돈을 낼 수 있는 계정인가 (명세 137, 이어서 할 계정에 넣기 앞과 저절로 잇기 앞에 본다. 지금 쓰는 계정으로 이을 때도 같다). 돌려주는 글 = 넣지 못하는 이유, undefined = 구독으로만 돈다.
 * 확인하지 못하면 이유를 준다. 토큰 · 키의 값은 읽지 않고 있는지만 본다. dir = 그 계정의 폴더 (기기 기본 로그인이면 없음)
 * - extra = Claude에 물어본 추가 사용량 (agentLimits.ts claudeExtra). 꺼짐이라고 답할 때만 넣고, 답에 그 칸이 없으면(none) 모름이다.
 *   계정 파일의 hasExtraUsageEnabled는 켜짐일 때 막는 데만 쓴다: 꺼짐은 로그인할 때 적힌 옛 값일 수 있다. 그 이름은 공개 이슈(anthropics/claude-code#47019)에서만 확인했다
 * - 작업 폴더의 .claude/settings*.json은 보지 않는다: 앱의 실행기는 그 파일을 읽지 않는다 (agentRunner.ts settingSources: [])
 */
export function claudePaid(o: { home?: string; dir?: string; env?: NodeJS.ProcessEnv; extra?: 'on' | 'off' | 'none' } = {}): string | undefined {
  const env = o.env ?? process.env, home = o.home ?? os.homedir(), dir = o.dir ?? env.CLAUDE_CONFIG_DIR
  const settings = readJson(path.join(dir || path.join(home, '.claude'), 'settings.json')), inSettings = obj(settings.env)
  if (settings.apiKeyHelper || CLAUDE_ENV_LOGIN.some((k) => !!env[k] || !!inSettings[k])) return UNSURE.login()
  const acct = obj(readJson(dir ? path.join(dir, '.claude.json') : path.join(home, '.claude.json')).oauthAccount), billing = claudeBilling(acct)
  if (billing === 'console') return t('쓴 만큼 돈을 내는 콘솔 계정입니다', 'This is a Console account billed by usage')
  if (billing !== 'subscription') return UNSURE.plan()
  if (o.extra === 'on' || acct.hasExtraUsageEnabled === true) return t('추가 사용량이 켜져 있어 한도를 넘으면 돈이 듭니다', 'Extra usage is on, so going over the limit costs money')
  if (o.extra !== 'off') return UNSURE.extra()
  return undefined
}

/** Codex 설정이 다른 제공자나 API 키를 가리키나 */
function codexElsewhere(file: string): string | undefined {
  let toml = ''
  try { toml = fs.readFileSync(file, 'utf8') } catch { /* 설정 파일이 없으면 기본값 */ }
  return /^\s*(?:model_provider|preferred_auth_method|forced_login_method|openai_base_url)\s*=(?!\s*["'](?:openai|chatgpt)["'])/m.test(toml) ? t('Codex 설정이 다른 제공자나 API 키를 가리킵니다', 'The Codex settings point to another provider or an API key') : undefined
}
/** Codex는 작업 폴더의 .codex/config.toml도 읽을 수 있다 */
export const codexFolderPaid = (cwd: string): string | undefined => codexElsewhere(path.join(cwd, '.codex', 'config.toml'))

/** ChatGPT 요금제 가운데 한도에 닿으면 멈추는 것. 회사 요금제는 크레딧으로 이어질 수 있어 넣지 않는다 */
const CODEX_PLANS = new Set(['free', 'go', 'plus', 'pro', 'team'])
/** credits = 크레딧이 있나 (agentLimits.ts codexCredits). 없음이 확인될 때만 넣는다 */
export function codexPaid(dir: string, o: { env?: NodeJS.ProcessEnv; credits?: boolean } = {}): string | undefined {
  const env = o.env ?? process.env, auth = readJson(path.join(dir, 'auth.json')), key = t('OpenAI API 키로 돌 수 있어 넣지 않습니다', 'It may run on an OpenAI API key')
  if (env.OPENAI_API_KEY || env.CODEX_API_KEY) return key
  if (auth.auth_mode === undefined ? !!auth.OPENAI_API_KEY : auth.auth_mode !== 'chatgpt') return key
  const elsewhere = codexElsewhere(path.join(dir, 'config.toml'))
  if (elsewhere) return elsewhere
  const plan = str(obj(jwtClaims(obj(auth.tokens).id_token)['https://api.openai.com/auth']).chatgpt_plan_type)
  if (!plan || !CODEX_PLANS.has(plan.toLowerCase())) return UNSURE.codexPlan()
  if (o.credits) return t('크레딧이 남아 있어 한도를 넘으면 크레딧을 씁니다', 'It has credits, which are spent after the limit')
  if (o.credits !== false) return UNSURE.credits()
  return undefined
}
