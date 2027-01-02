/**
 * 에이전트 대화의 실제 실행기: 맥의 Claude Code를 Claude Agent SDK로 띄운다 (agentChats.ts의 AgentRunner).
 * - 저장소 · 사용자 설정(훅 · 허락 규칙)은 읽지 않는다(settingSources: []). 허락은 모두 앱의 canUseTool이 정한다.
 *   저장소 규칙(AGENTS.md · 공통 규칙)은 앱 MCP의 rules 도구로 읽는다.
 * - 앱 MCP를 같은 프로세스에서 붙인다(mcpFor). 그래서 에이전트는 화면과 같은 API · hash · 수정 검토를 거친다.
 * - 모드 · 모델 · 생각 깊이는 차례마다 대화의 값으로 (화면에서 바꾸면 다음 차례부터). 붙여 넣은 그림은 지시와 함께 보낸다.
 * - 앱 고치기 대화(appChat)는 작업 폴더의 파일 고치기 도구와 명령을 연다(허락은 judge). 앱 MCP에 app_submit · app_checks · app_merge가 붙는다.
 * - 고를 수 있는 모델은 맥의 Claude Code에게 묻는다(models, GET /agent-chats/models). 기본 모델 = 그 계정의 Claude Code 기본값(사용자 설정은 읽지 않으므로).
 * - SDK는 처음 쓸 때 불러온다(dynamic import): 대화를 쓰지 않으면 앱 시작에 들지 않는다.
 * - Claude Code처럼 차례가 끝나도 닫지 않는다(input.inbox): 다음 지시를 같은 프로세스에 넘기고, 일하는 중에 보낸 말은 SDK가 그 차례에 섞어 읽는다.
 *   그래서 뒤에서 돌린 명령(run_in_background)도 살아 있다가, 끝나면 에이전트가 스스로 이어서 일한다. 앱이 inbox를 닫으면 끝난다.
 * - 글은 쓰는 대로 조각(delta)으로 넘기고(includePartialMessages), 생각은 요약을 받아(summarized) 대화에 접어 보인다.
 * - 곁 질문(side)은 따로 작은 모델(SIDE_MODEL)을 도구 없이 한 번 띄워 답한다. 하던 대화의 세션 · 맥락에 들지 않는다.
 * - 맥락이 AUTO_COMPACT_WINDOW에 가까워지면 Claude Code가 앞 내용을 요약해 이어 간다(자동 맥락 줄이기). /compact · /context 같은 명령도 그대로 넘긴다.
 *   요약이 끝나면 대화의 첫 지시와 그 뒤의 지시 · 결정을 원문으로 다시 붙인다(input.anchor, agentAnchor.ts, 중앙 대화는 빼고).
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { EXPLORE_AGENT, FILE_WRITE_TOOLS, MCP_NAME, PLAN_TOOL, type AgentRunner, type OneShot, type RunEvent, type RunInput, type Turn } from './agentChats.js'
import { CHAT_EFFORTS, CLAUDE_START_MODEL, type ChatEffort, type ModelChoice } from '@rw/core/contract/agentChats'
import { COMPACT_DEFAULTS, compactAtOf, compactWindowFor } from '@rw/core'
import { defaultConfigDir } from './appKey.js'
import { readRules, sandboxForRun } from './agentSandbox.js'
import { cacheEnv, leanDirFor } from './agentCache.js'
import { gitBoxEnv } from './gitBox.js'
import { wallForRun } from './envFolders.js'
import { wallHooks, wallLine } from './agentWallNotice.js'
import { claudeSettings } from './planNotice.js'
import { ownOutputs } from './agentOwnOutput.js'
import { defaultClaudeDir } from './claudeAccounts.js'
import { shellRefused } from './envBlocked.js'
import { bundledClaudeVersion, claudeEnv, claudeExecutable, claudeRevision } from './ask.js'
import { skillsPluginDir, userConnectors } from './agentExtras.js'
import type { HookCallback, McpServerConfig } from '@anthropic-ai/claude-agent-sdk'
import { aboutNotifier } from './aboutGuide.js'
import { agentGitEnv } from './git.js'
import crypto from 'node:crypto'
import { Unread } from './agentInbox.js'
import { noteClaudeLimit, usageLimits, type Limits } from './agentLimits.js'
import { noteClaudeSpend } from './agentSpend.js'
import { t } from './i18n.js'
import { apiLimitNotice } from './agentApiLimit.js'
import { isLoginExpired, loginNotice, loginWorks } from './claudeLogin.js'
import { JobTracker } from './agentJobs.js'
import { yieldCpu } from './threadShare.js'
import { attachKeeper } from './agentKeeper.js'
import { claudeLink } from './agentKeeperClaude.js'
import { type KeepState, type LineEnd, numbered, RENEW, shapeOf, toolsOf } from './agentKeep.js'
import { breakdownOf, contextUsageOf } from './agentContextUsage.js'
import { renewedToolsHook, toolDefs } from './agentToolsRenewed.js'
import { renewedGuideHooks } from './agentGuideRenewed.js'
import type { ContextBreakdown } from '@rw/core/contract/agentChats'

/** 묶은 앱이면 이 컴퓨터의 claude를 쓴다 (ask.ts의 claudeExecutable) */
const executable = (): { pathToClaudeCodeExecutable?: string } => { const p = claudeExecutable(); return p ? { pathToClaudeCodeExecutable: p } : {} }

type Block = { type: string; text?: string; thinking?: string; name?: string; input?: unknown; id?: string; tool_use_id?: string; content?: unknown; is_error?: boolean }
type Usage = { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }

/** 넣은 토큰 (캐시에서 읽은 것 · 캐시에 쓴 것 포함) */
const inputOf = (u: Usage) => (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0)

/**
 * 맥락이 이만큼 되면 앞 내용을 요약한다 (토큰, Claude Code의 CLAUDE_CODE_AUTO_COMPACT_WINDOW, 10만부터).
 * 긴 대화 하나가 차례마다 앞 내용 전체(29만 토큰까지)를 다시 읽어 값이 커져서 (10/22) 1M 모델도 이쯤에서 줄인다.
 * 12만이면 Claude Code가 응답 몫을 남겨 9만 남짓에서 줄여, 그림 몇 장 본 대화도 금방 요약돼 20만으로 올린다 (11/23 사용자 결정).
 * 앞 내용은 캐시 읽기(기본 값의 0.05배)라 20만을 다 채워도 한 요청에 약 $0.04 (Opus 5.5).
 * 12/2부터 설정 › 에이전트 › 권한과 자동화 범위 › 앱이 정하는 값에서 대화 종류별(중앙 · 그 밖) 모델 창의 %로 고른다 (RunInput.compactWindow, agentCompact.ts).
 * 대화가 값을 넘기지 않으면 그 밖의 대화의 처음 값(40%, 100만 창이면 43.3만)
 */
export const AUTO_COMPACT_WINDOW: number = compactWindowFor(COMPACT_DEFAULTS.other)

type Sdk = {
  type: string; uuid?: string; user_message_uuid?: string; user_message_uuids?: string[]; subtype?: string; session_id?: string; message?: { content?: unknown; model?: string }; parent_tool_use_id?: string | null; is_error?: boolean
  total_cost_usd?: number; duration_ms?: number; errors?: string[]; result?: string; usage?: Usage; modelUsage?: Record<string, { contextWindow?: number }>
  event?: { type?: string; delta?: { type?: string; text?: string } }
  rate_limit_info?: unknown; status?: string | null; compact_metadata?: { trigger?: string; pre_tokens?: number; post_tokens?: number }; tasks?: { ambient?: boolean }[]
  num_turns?: number; origin?: { kind?: string }
  /**
   * content에서 도구 사이에 쓴 글인 thinking 블록의 번호 (2027-01-02 피드백). Opus 5.5부터 도구 사이의 한두 문장보다 긴 글은 text가 아니라 thinking 블록으로 오고,
   * 그 글은 원문이 아니라 서버가 줄인 요약이다. SDK의 타입에는 없다(@internal, 0.3.358). Claude Code가 적지 않으면 전처럼 생각으로 남는다
   */
  narration_block_indexes?: number[]
}

/**
 * 백그라운드 일의 알림만 적고 모델을 부르지 않은 빈 결과: 차례의 끝이 아니다 (12/28 피드백).
 * 뒤에서 명령이 돌던 중에 앱이 다시 켜지면, 이어 연 Claude Code가 그 명령이 끊겼다는 알림으로 이 결과를 먼저 내고 그 뒤에 넘긴 지시를 읽는다.
 * 이것을 차례 끝으로 세면 지시를 읽기도 전에 쉬는 것으로 보여 앱이 보고를 부탁했다. queued_turn_count는 이때도 0이라 믿지 못한다
 */
export const noticeOnly = (m: Sdk): boolean => m.type === 'result' && m.subtype === 'success' && !m.is_error && m.num_turns === 0 && m.origin?.kind === 'task-notification'

/** 도구 결과의 글(글 조각만 잇는다)과 실패 */
function resultOf(b: Block): { text?: string; failed?: boolean } {
  const text = typeof b.content === 'string' ? b.content : Array.isArray(b.content) ? b.content.flatMap((x: unknown) => (x && typeof x === 'object' && 'text' in x && typeof x.text === 'string' ? [x.text] : [])).join('\n') : ''
  return { ...(text && { text }), ...(b.is_error === true && { failed: true }) }
}

/** SDK 메시지 하나를 대화 사건으로 (모르는 것은 버린다) */
/** context = 이 차례 마지막 요청의 맥락 크기 (주 에이전트의 마지막 응답에서, 실행기가 세어 넘긴다) */
export function eventsOf(m: Sdk, context?: number, compactWindow = AUTO_COMPACT_WINDOW): RunEvent[] {
  if (m.type === 'system' && m.subtype === 'init' && m.session_id) return [{ type: 'session', id: m.session_id }]
  if (m.type === 'system' && m.subtype === 'status') return [{ type: 'status', compacting: m.status === 'compacting' }]
  if (m.type === 'system' && m.subtype === 'compact_boundary' && m.compact_metadata) {
    const x = m.compact_metadata
    return [{ type: 'compact', auto: x.trigger === 'auto', before: x.pre_tokens ?? 0, ...(typeof x.post_tokens === 'number' && { after: x.post_tokens }) }]
  }
  // 뒤에서 도는 명령 · 하위 에이전트 (ambient = 사용자가 볼 일이 아닌 것은 세지 않는다)
  if (m.type === 'system' && m.subtype === 'background_tasks_changed' && Array.isArray(m.tasks)) return [{ type: 'tasks', count: m.tasks.filter((x) => !x.ambient).length }]
  if (m.type === 'assistant') {
    const sub = m.parent_tool_use_id ? { sub: true, by: { call: m.parent_tool_use_id, ...(m.message?.model && !m.message.model.startsWith('<') && { model: m.message.model }) } } : undefined
    const blocks = Array.isArray(m.message?.content) ? (m.message!.content as Block[]) : []
    const out: RunEvent[] = []
    for (const [i, b] of blocks.entries()) {
      if (b.type === 'text' && b.text) out.push({ type: 'text', text: b.text, ...sub })
      else if (b.type === 'thinking' && b.thinking?.trim() && m.narration_block_indexes?.includes(i)) out.push({ type: 'text', text: b.thinking, ...sub })
      else if (b.type === 'thinking' && b.thinking?.trim() && !sub) out.push({ type: 'think', text: b.thinking })
      else if (b.type === 'tool_use' && b.name) out.push({ type: 'tool', tool: b.name, input: (b.input && typeof b.input === 'object' ? b.input : {}) as Record<string, unknown>, ...sub, ...(b.id && { id: b.id }) })
    }
    return out
  }
  // 도구 결과 (주 에이전트 · 하위 에이전트): 그 호출이 끝났다. 앱이 다시 켜질 때 끊긴 명령을 가리는 데만 쓴다 (agentInterrupted.ts)
  if (m.type === 'user' && Array.isArray(m.message?.content)) {
    return (m.message!.content as Block[]).flatMap((b): RunEvent[] => (b.type === 'tool_result' && b.tool_use_id ? [{ type: 'toolDone', id: b.tool_use_id, ...resultOf(b) }] : []))
  }
  // 쓰는 중인 글 (주 에이전트만)
  if (m.type === 'stream_event' && !m.parent_tool_use_id && m.event?.type === 'content_block_delta' && m.event.delta?.type === 'text_delta' && m.event.delta.text) return [{ type: 'delta', text: m.event.delta.text }]
  if (m.type === 'result') {
    const ok = m.subtype === 'success' && !m.is_error
    const raw = ok ? undefined : (m.errors?.join('\n') || (m.is_error ? m.result : undefined) || m.subtype)
    // 콘솔 한도 · 크레딧이 다 됐으면 무엇을 할지 알 수 있는 말로 (11/30 API 키 1단계). 실패한 차례는 에이전트를 닫는다 (agentChatsRun.ts)
    const error = raw && (apiLimitNotice(raw) ?? raw)
    const window = Math.max(0, ...Object.values(m.modelUsage ?? {}).map((x) => x.contextWindow ?? 0))
    return [{
      type: 'result', ok,
      ...(typeof m.total_cost_usd === 'number' && { cost: m.total_cost_usd }),
      ...(typeof m.duration_ms === 'number' && { seconds: Math.round(m.duration_ms / 1000) }),
      ...(m.usage && { tokens: { in: inputOf(m.usage), out: m.usage.output_tokens ?? 0 } }),
      ...(context && window && { context: { used: context, window, compactAt: compactAtOf(compactWindow, window) } }),
      ...(error && { error }),
    }]
  }
  return []
}

const EFFORTS = new Set<string>(CHAT_EFFORTS)
const MODEL_ID = /^[a-z][a-z0-9.\-[\]]{0,79}$/

/** SDK의 모델 목록을 화면에 보낼 모양으로 (계약에 맞지 않는 id · 생각 깊이는 뺀다) */
export function choicesOf(list: { value: string; displayName: string; description: string; resolvedModel?: string; supportedEffortLevels?: string[] }[]): ModelChoice[] {
  return list.filter((m) => MODEL_ID.test(m.value)).map((m) => {
    const efforts = (m.supportedEffortLevels ?? []).filter((e): e is ChatEffort => EFFORTS.has(e))
    return { value: m.value, name: m.displayName, desc: m.description, ...(m.resolvedModel && { resolved: m.resolvedModel }), ...(efforts.length && { efforts }) }
  })
}

/** 「기본 모델」은 고르지 않는다 (11/20): 계정마다 다른 모델로 풀려 화면과 실제가 달랐다. 대화는 정한 모델로 시작해 대화 안에서 바꾼다 */
export const withoutDefault = (list: ModelChoice[]): ModelChoice[] => list.filter((m) => m.value !== 'default')

/**
 * 가장 새 Fable은 별칭 fable로 (12/23 피드백 「새 버전으로 저절로」): Claude Code는 opus · sonnet · haiku는 최신을 따르는 별칭으로, Fable은 버전 id(claude-fable-5-2)로 알려 준다.
 * 그대로 두면 Fable을 고른 대화만 새 버전이 나와도 옛 버전에 남는다. 목록은 새 것이 앞이다
 */
export function followLatest(list: ModelChoice[]): ModelChoice[] {
  if (list.some((m) => m.value === 'fable')) return list
  const i = list.findIndex((m) => /^claude-fable-\d+(-\d+)?$/.test(m.value))
  return list.map((m, n) => (n === i ? { ...m, value: 'fable', resolved: m.resolved ?? m.value } : m))
}

/** 고를 수 있는 모델: 지시 없이 Claude Code를 띄워 묻고 닫는다(토큰을 쓰지 않음). 30분 동안, Claude Code를 업데이트하기 전까지 기억한다 */
function modelLister(): () => Promise<ModelChoice[]> {
  let got: { at: number; rev: number; list: Promise<ModelChoice[]> } | undefined
  return () => {
    if (got && got.rev === claudeRevision() && Date.now() - got.at < 30 * 60_000) return got.list
    const list = (async () => {
      const { query } = await import('@anthropic-ai/claude-agent-sdk')
      let done!: () => void
      const finished = new Promise<void>((r) => { done = r })
      async function* prompt() { await finished }
      const q = query({ prompt: prompt(), options: { settingSources: [], env: claudeEnv(), ...executable() } })
      try { return followLatest(withoutDefault(choicesOf(await q.supportedModels()))) } finally { done(); q.close() }
    })()
    got = { at: Date.now(), rev: claudeRevision(), list }
    // 실패하면 다음에 다시 묻는다
    list.catch(() => { got = undefined })
    return list
  }
}

/** 곁 질문에 쓰는 작은 모델 */
export const SIDE_MODEL = 'haiku'

/** 곁 질문: 도구 · 저장소 설정 없이 한 번 묻고 답을 받는다 (세션을 남기지 않는다) */
/** 곁 질문 · 토론 정리: model · effort가 오면(토론 자리) 그 모델로(default면 Claude Code의 기본 모델), 아니면 작은 모델로 */
async function sideAnswer(o: OneShot): Promise<string> {
  const { query } = await import('@anthropic-ai/claude-agent-sdk')
  const ac = new AbortController(), stop = () => ac.abort()
  if (o.signal?.aborted) stop()
  o.signal?.addEventListener('abort', stop, { once: true })
  const q = query({ prompt: o.prompt, options: { cwd: o.cwd, abortController: ac, settingSources: [], strictMcpConfig: true, tools: [], maxTurns: 1, ...(o.model !== 'default' && { model: o.model ?? SIDE_MODEL }), ...(o.effort && { effort: o.effort }), persistSession: false, env: { ...envFor(claudeEnv(), o.env ?? {}), ...gitBoxEnv(o.cwd, claudeEnv()), CLAUDE_CODE_DISABLE_ATTACHMENTS: '1' }, // 글 속의 @경로를 읽어 넣지 않는다 (agentSandbox.ts readRules)
    ...executable() } })
  let answer = ''
  try {
    for await (const m of q) {
      if (m.type === 'assistant' && !m.message.model.startsWith('<')) o.onModel?.({ model: m.message.model })
      const r = m as { type: string; subtype?: string; result?: string; is_error?: boolean; errors?: string[]; stop_reason?: string | null }
      if (r.type !== 'result') continue
      if (r.stop_reason === 'refusal') throw new Error(t('에이전트가 이 지시를 거절했습니다', 'The agent refused this request'))
      if (r.subtype !== 'success' || r.is_error) throw new Error(r.errors?.join('\n') || r.result || r.subtype || 'failed')
      answer = r.result ?? ''
    }
  } catch (e) {
    const expired = loginNotice(e instanceof Error ? e.message : String(e), claudeEnv().CLAUDE_CONFIG_DIR)
    throw expired ? new Error(expired) : e
  } finally { o.signal?.removeEventListener('abort', stop); q.close() }
  return answer
}

/** 계정 환경을 얹는다. 빈 CLAUDE_CONFIG_DIR = 「이 컴퓨터」: 폴더를 못 박지 않고 그 변수를 뺀다 (claudeAccounts.ts usageEnv) */
export function envFor(base: NodeJS.ProcessEnv, account: Record<string, string>): NodeJS.ProcessEnv {
  const { CLAUDE_CONFIG_DIR: dir, ...rest } = { ...base, ...account }
  return dir ? { ...rest, CLAUDE_CONFIG_DIR: dir } : rest
}

/**
 * /usage (11/30): 지시 없이 Claude Code를 그 계정 폴더(env)로 띄워 /usage가 쓰는 자료를 묻고 닫는다(토큰을 쓰지 않음).
 * SDK는 이 물음을 실험판이라 적어 두었다: 이름이 바뀌거나 없거나, 묻다가 던지거나, 20초 안에 답이 없으면 undefined (던지지 않는다).
 * 그러면 앱은 적어 둔 한도를 그대로 보이고, 뒤에서 채우기(claudeAccounts.ts refreshLimits)는 그 계정을 점점 오래 쉬었다 다시 묻는다
 */
export async function usageOf(env: Record<string, string>): Promise<Limits | undefined> {
  try {
    const { query } = await import('@anthropic-ai/claude-agent-sdk')
    let done!: () => void
    const finished = new Promise<void>((r) => { done = r })
    async function* prompt() { await finished }
    const q = query({ prompt: prompt(), options: { settingSources: [], env: envFor(claudeEnv(), env), ...executable() } })
    let timer: NodeJS.Timeout | undefined
    try {
      if (typeof q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET !== 'function') return undefined
      const answer: unknown = await Promise.race([
        q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true }),
        new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), 20_000) }),
      ])
      return usageLimits(answer)
    } finally { clearTimeout(timer); done(); q.close() }
  } catch { return undefined }
}

/**
 * Grep · Glob 켜기 (12/2 피드백 19:17): 이 판(SDK 0.3.291, Claude Code 2.1.291)의 기본 도구에는 Grep · Glob이 없고 Bash의 grep · find로 찾게 한다.
 * SDK 안내대로 allowedTools에 적어야 생기는데, 이름만 적으면 어디서든 묻지 않고 허락된다. 그래서 있을 수 없는 자리 하나로 좁힌 규칙만 적어 도구만 켠다:
 * 허락은 Read와 같다(작업 폴더 안은 Claude Code가, 밖은 앱의 canUseTool이 정한다)
 */
export const SEARCH_TOOLS_ON = ['Grep(//rw-tool-switch-no-such-dir/**)', 'Glob(//rw-tool-switch-no-such-dir/**)']

/** 탐색을 맡는 하위 에이전트의 모델 (작고 빠른 것) */
export const EXPLORE_MODEL = 'haiku'
/** 읽기만 하는 앱 MCP 도구 (하위 에이전트도 같은 허락 규칙을 거친다) */
const READ_MCP = ['about', 'rules', 'project_list', 'overview', 'project_status', 'note_list', 'edit_review_list', 'note_read', 'record_read', 'record_list', 'problems', 'problem_read', 'problem_brief', 'task_list', 'task_read', 'library_search', 'concept_read', 'paper_read', 'note_search', 'library_check', 'study_chapter']
const exploreAgent = {
  description: 'Fast read-only explorer on a small model. Use it to search across many files or read several large files; it returns only the findings (paths, line numbers, short quotes), so the main conversation stays short.',
  tools: ['Read', 'Glob', 'Grep', ...READ_MCP.map((t) => `mcp__${MCP_NAME}__${t}`)],
  model: EXPLORE_MODEL,
  prompt: 'You search and read for another agent. Do not change anything. Answer with only what was asked: the relevant file paths with line numbers, short quotes, and a few lines of conclusion. Do not paste whole files.',
}

export function claudeAgentRunner(mcpFor: (appChat?: string, central?: boolean, chat?: string) => McpServer): AgentRunner {
  return Object.assign(numbered(async function* run(input: RunInput): AsyncIterable<RunEvent | LineEnd> {
    // 백그라운드 실행기 아래에서 도는 에이전트에 다시 붙는다 (명세 162). 실행기가 꺼졌으면 여기서 던진다: 앱이 같은 세션을 새로 연다
    const again = input.keeper?.attach, held = again && await attachKeeper(input.keeper!.root, again.id, again.from, { signal: input.signal, onWait: input.keeper!.waiting })
    const { query } = await import('@anthropic-ai/claude-agent-sdk')
    let done!: () => void
    const finished = new Promise<void>((r) => { done = r })
    // 넘긴 지시마다 uuid: 주 에이전트의 답이 읽었다고 알리기 전에 닫히면 앱이 되돌린다(input.control의 unread)
    const unread = new Unread<Turn, crypto.UUID>()
    if (again?.state) unread.restore(again.state)
    const userMsg = (x: Turn) => {
      const content = x.images?.length
        ? [{ type: 'text' as const, text: x.prompt }, ...x.images.map((i) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: i.type, data: i.data } }))]
        : x.prompt
      const uuid = x.uuid ?? crypto.randomUUID()
      unread.add(x, uuid)
      return { type: 'user' as const, message: { role: 'user' as const, content }, parent_tool_use_id: null, uuid }
    }
    // 입력 흐름 방식 (앱 MCP를 같은 프로세스에 붙이려면): 첫 지시 뒤 inbox의 지시를 넘기고, inbox가 닫히면 입력을 끝낸다.
    // inbox가 없으면 지시 하나의 차례가 끝날 때까지만 연다
    // 백그라운드 실행기가 뜨기 전에 적는 상태에도 첫 지시가 들게 미리 번호를 붙인다
    const first: Turn & { uuid: crypto.UUID } = { prompt: input.prompt, ...(input.images && { images: input.images }), uuid: crypto.randomUUID() }
    if (!held) unread.add(first, first.uuid)
    async function* prompt() {
      if (!held) yield userMsg(first)
      // 앞의 앱이 넘기려다 꺼진 지시: 에이전트에 닿지 않은 것만 보낸다
      else for (const x of unread.kept.sent) if (!held.hello.took.includes(x.uuid)) yield userMsg({ ...x.turn, uuid: x.uuid })
      if (!input.inbox) { await finished; return }
      for await (const x of input.inbox) yield userMsg(x)
    }
    const abortController = new AbortController()
    const jobs = new JobTracker()
    if (again) jobs.seed(again.jobs)
    // 허락한 호출(tool_use_id)마다 끝난 뒤 건넬 말 (allowedHook)
    const allowed = new Map<string, string>(again?.state?.notes)
    input.signal.addEventListener('abort', () => { abortController.abort(); done() }, { once: true })
    // 새 세션 · 되돌려 가른 세션의 id 는 앱이 정해 넘긴다 (12/2): 격리가 이 대화의 기록 폴더만 읽기를 열려면 시작 전에 알아야 한다. 이어 열면 그 세션 그대로
    const session = input.sessionId && !input.resumeAt ? input.sessionId : crypto.randomUUID()
    // 지금 세션: /clear 뒤에는 같은 프로세스에서 새 세션이 된다 (init이 알린다)
    let live: string = session
    // 쓰는 연구 대화의 Lean 꾸러미 폴더 (12/23 명세 125, agentCache.ts)
    const leanDir = input.appChat || input.central || input.write === 'read' ? undefined : leanDirFor(input.cwd, defaultConfigDir())
    const planned = await wallForRun(input, defaultConfigDir(), session, leanDir)
    const sandbox = await sandboxForRun(input, defaultConfigDir(), session, leanDir, planned)
    // 환경의 벽 (명세 138): 격리가 실제로 걸릴 때만. 셸은 sandbox가, 파일 도구는 아래의 읽기 벽과 앱의 판정이 같은 폴더로 막는다
    const wall = sandbox?.failIfUnavailable ? planned : undefined
    // 넷째 값: 이 격리가 쓰기를 막는 자리. 쓰기 도구의 판정이 같은 목록으로 막는다 (agentResearchWrite.ts)
    input.onSandbox?.(!!sandbox, !!sandbox?.failIfUnavailable, wall, sandbox?.filesystem.denyWrite)
    const notice = wall && wallHooks(input.cwd, wall.open, { kind: input.appChat ? 'app' : input.central ? 'central' : 'project', own: ownOutputs(() => ({ configDir: input.env?.CLAUDE_CONFIG_DIR || defaultClaudeDir(), session: live })),...(input.onBlocked && { onBlocked: input.onBlocked }) })
    // 파일 쓰기 도구: 앱 고치기 대화와, 격리가 실제로 걸린 쓰는 프로젝트 대화에만 준다 (명세 136). 고칠 자리는 앱의 판정이 정한다 (agentResearchWrite.ts)
    const disallowedTools = [...(input.appChat || (input.fileWrites && !input.central && input.write !== 'read' && sandbox?.failIfUnavailable) ? [] : FILE_WRITE_TOOLS), ...readRules(defaultConfigDir(), input.appChat ? sandbox : undefined, undefined, { cwd: input.cwd, session, account: input.env?.CLAUDE_CONFIG_DIR }), ...(wall?.rules ?? [])]
    const mcp = mcpFor(input.appChat, input.central, input.chat)
    const tools = await toolDefs(mcp)
    // 이어 연 세션: 첫 결과의 비용만 그 세션의 앞 값에서 잇는다. 그 뒤에 줄면 /clear다 (agentSpend.ts)
    let resumed = again ? again.state?.resumed : input.sessionId
    const use = input.keeper
    const link = use && claudeLink({
      root: use.root, ...(held && again && { attach: { keeper: held, from: again.from } }), ...(input.appChat && { onSpawned: yieldCpu }),
      onOpen: (k) => use.opened(held ? { id: k.id, old: k.old, ack: (n) => k.ack(n), restBase: () => k.restBase(), detach: (quit) => k.detach(quit), caught: link!.caught } : k, shapeOf({ sandbox, disallowed: disallowedTools, soon: [use.guide, toolsOf(mcp), tools.map((x) => x.schema), claudeExecutable() ?? bundledClaudeVersion()] }), (): KeepState => ({ ...unread.kept, notes: [...allowed], ...(resumed && { resumed }) })),
    })
    if (link) input.signal.addEventListener('abort', () => { if (input.signal.reason === RENEW) link.cut() }, { once: true })
    const q = query({
      prompt: prompt(),
      options: {
        cwd: input.cwd,
        additionalDirectories: wall?.dirs ?? input.extraDirs,
        // 연구 프로젝트의 검증 코드를 고치는 대화(lent)에는 넣지 않는다: 그 자리는 차례 중에도 꺼질 수 있어 앱의 판정이 부를 때마다 본다
        // 격리에 든 앱 고치기 대화는 계획 파일을 작업 폴더에 둔다 (12/27, planNotice.ts PLANS_DIR)
        ...claudeSettings(!!wall && !input.lent, !!input.appChat && !!sandbox),
        // 연구 대화의 명령은 OS 격리 안에서 돈다 (11/27, agentSandbox.ts): 판정이 놓친 명령도 작업 폴더 밖을 쓰거나 비밀을 읽지 못한다
        ...(sandbox && { sandbox }),
        ...(input.sessionId ? { resume: input.sessionId } : { sessionId: session }),
        // 되돌린 뒤: 그 메시지까지만 이어 새 세션으로 가른다 (원래 세션은 그대로)
        ...(input.sessionId && input.resumeAt && { resumeSessionAt: input.resumeAt, forkSession: true, sessionId: session }),
        agents: { [EXPLORE_AGENT]: exploreAgent },
        settingSources: [],
        strictMcpConfig: true,
        // 맥의 Claude Code 커넥터(사용자 범위 MCP 서버)와 스킬 (10/21 22:40). 사용자 설정 파일은 여전히 읽지 않는다
        mcpServers: { ...Object.fromEntries(Object.entries(userConnectors(MCP_NAME)).filter(([n]) => input.connectors?.(n) ?? true)) as Record<string, McpServerConfig>, [MCP_NAME]: { type: 'sdk', name: MCP_NAME, instance: mcp } },
        ...(() => { const dir = skillsPluginDir(undefined, input.skillsRepo); return dir ? { plugins: [{ type: 'local' as const, path: dir }], skills: 'all' as const } : {} })(),
        disallowedTools,
        allowedTools: SEARCH_TOOLS_ON,
        systemPrompt: { type: 'preset', preset: 'claude_code', append: input.brief },
        // 계획 먼저: SDK의 계획 모드로 시작하고, ExitPlanMode(계획 카드)를 허락하면 SDK가 보통 모드로 돌아온다. 고치기 허락은 늘 앱이 정한다
        permissionMode: input.mode === 'plan' && input.write !== 'read' ? 'plan' : 'default',
        // 옛 「기본 모델」 값도 Opus로 넘긴다: 넘기지 않으면 계정마다 기본값이 달라 크레딧이 드는 모델로 풀린 적이 있다 (11/20)
        model: input.model === 'default' ? CLAUDE_START_MODEL : input.model,
        effort: input.effort,
        includePartialMessages: true,
        // 앱 고치기 대화 (11/27 실험 about-hook): 읽거나 고친 파일을 구현으로 적은 소개 절의 요약 · 지킬 것을 한 번씩 건넨다
        // 요약 뒤 (12/1): 첫 지시와 그 뒤의 지시 · 결정을 원문으로 다시 붙인다 (agentAnchor.ts)
        // 환경의 폴더 밖이라 막힌 답 (12/25 명세 138): 사용자가 어디에서 폴더를 더하는지 한 줄 덧붙인다 (agentWallNotice.ts)
        // 카드 없이 지나간 계획 (12/25): 「계획」 권한이 아닌 대화의 ExitPlanMode 뒤에 사용자가 본 계획이 아니라고 덧붙인다 (planNotice.ts PLAN_NOT_SHOWN)
        hooks: {
          PostToolUse: [
            ...(input.appChat ? [{ matcher: 'Read|Edit|Write|MultiEdit', hooks: [aboutHook(input.cwd)] }] : []),
            { matcher: input.appChat ? [...FILE_WRITE_TOOLS, PLAN_TOOL].join('|') : PLAN_TOOL, hooks: [allowedHook(allowed)] },
          ],
          ...(notice && { PreToolUse: [notice.before], PostToolUseFailure: [notice.after] }),
          // 이어 연 세션은 앱 도구의 옛 설명과 옛 지침을 그대로 쓴다: 그 뒤 바뀐 것을 알린다 (1/2, agentToolsRenewed.ts · agentGuideRenewed.ts)
          ...(input.sessionId && { UserPromptSubmit: [{ hooks: [renewedToolsHook(MCP_NAME, tools, { sessionId: input.sessionId, resumeAt: input.resumeAt }), ...renewedGuideHooks(input.brief, { sessionId: input.sessionId, resumeAt: input.resumeAt })] }] }),
          ...(input.anchor && { SessionStart: [{ matcher: 'compact', hooks: [anchorHook(input.anchor)] }] }),
        },
        // 하위 에이전트 안에서 물은 허락은 그 백그라운드 일에 잇는다 (agentJobs.ts)
        canUseTool: async (tool, toolInput, o) => {
          // 일 찾기는 보여 주기만을 위한 것: 여기서 오류가 나도 허락 판정은 그대로 간다
          let job: string | undefined
          try { job = jobs.jobFor(o?.agentID, o?.toolUseID) } catch { job = undefined }
          const from = { ...(job && { job }), ...(o?.toolUseID && { call: o.toolUseID }) }
          const d = await input.canUseTool(tool, toolInput, Object.keys(from).length ? from : undefined)
          if (d.allow && d.note && o?.toolUseID) allowed.set(o.toolUseID, d.note)
          return d.allow ? { behavior: 'allow', updatedInput: d.input ?? toolInput } : { behavior: 'deny', message: d.message }
        },
        abortController,
        env: envFor({ CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(input.compactWindow ?? AUTO_COMPACT_WINDOW), ...claudeEnv(), ...agentGitEnv('count'), ...(sandbox && leanDir && cacheEnv(leanDir)) }, { ...input.env, ...gitBoxEnv(input.cwd, { ...claudeEnv(), ...input.env }), ...(wall?.temp && { CLAUDE_CODE_TMPDIR: wall.temp }) }),
        ...executable(),
        // SDK의 타입에 없는 옵션이다(0.3.291). 공개된 spawnClaudeCodeProcess로 직접 띄우면 SDK가 오류에 붙이는 stderr 끝을 잃는다. SDK가 이것을 빼면 agentPriority.test.ts가 떨어진다
        ...(link ? { spawnClaudeCodeProcess: link.spawn } : input.appChat && { onProcessSpawned: yieldCpu }),
      },
    })
    // 생각은 요약으로 받는다 (모델마다 기본이 '보이지 않음'일 수 있다). 못 바꾸면 그대로 둔다
    void q.setMaxThinkingTokens(null, 'summarized').catch(() => undefined)
    // 멈춤: 하던 차례만 끊는다. 이미 넘긴 지시가 남아 이어 돌면(still_queued) false라 앱이 에이전트를 닫는다.
    // 그 지시는 아직 읽히지 않았으니 unread로 「다음에 보냄」에 되돌아간다
    input.control?.({ interrupt: async () => {
      const r = await q.interrupt()
      const ok = !(r && 'still_queued' in r && Array.isArray(r.still_queued) && r.still_queued.length)
      // 남은 지시 없이 끊겼으면 끊긴 차례의 지시는 사용자가 멈춘 것이다 (다시 보내지 않는다)
      if (ok) unread.clear()
      return ok
    }, unread: () => unread.left(), stopTask: (id) => q.stopTask(id) })
    let context = 0
    // 로그인 만료를 이 에이전트의 결과로 이미 알렸다
    let told = false
    const loginDir = input.env?.CLAUDE_CONFIG_DIR ?? claudeEnv().CLAUDE_CONFIG_DIR
    // 사용자가 보낸 /context의 구조 값 (12/2): 차례 끝 물음이 안 되면 이것을 남긴다
    let slashContext: ContextBreakdown | undefined
    try {
      for await (const m of q) {
        if (m.type === 'system' && m.subtype === 'init' && m.session_id) live = m.session_id
        const line = link && m.uuid ? link.numberOf(m.uuid) : undefined
        const msg = m as Parameters<typeof eventsOf>[0] & { message?: { usage?: Usage }; context_usage?: unknown; error?: unknown }
        if (noticeOnly(msg)) { link?.took(line); continue }
        // 계정마다 한도 (11/20 시안 4절): 이 계정 폴더의 값으로 적어 둔다 (설정 › 에이전트 › 에이전트 계정과 기기관리)
        if (msg.type === 'rate_limit_event') noteClaudeLimit(input.env?.CLAUDE_CONFIG_DIR, msg.rate_limit_info)
        // 콘솔 계정의 이번 달 추정 지출 (11/30): 이 계정 폴더의 값에 이 세션이 늘린 만큼 더한다 (agentSpend.ts)
        // 더한 몫은 차례 끝 기록에 spent로 남는다 (화면의 대화 비용 합 · 차례 툴팁). 이어 연 · 되돌려 가른 세션은 이어 연 세션의 값에서 센다
        // 비정상 종료 · 시작 오류의 결과는 비용이 0으로 비어 올 수 있다(sdk.d.ts): 누적값으로 적으면 다음 결과가 전체를 다시 더한다
        const zeroed = msg.type === 'result' && msg.total_cost_usd === 0 && (msg.is_error || msg.subtype !== 'success')
        const spent = zeroed ? 0 : msg.type === 'result' ? noteClaudeSpend(input.env?.CLAUDE_CONFIG_DIR, msg.session_id, msg.total_cost_usd, new Date(), resumed) : undefined
        if (spent !== undefined && !zeroed) resumed = undefined
        // 일하는 중에 넘긴 지시는 답이 아니라 잘 끝난 차례의 결과만 읽었다고 알린다 (agentInbox.ts Unread)
        if (msg.type === 'result' ? msg.subtype === 'success' && !msg.is_error : msg.type === 'assistant' && !msg.parent_tool_use_id) unread.read(msg.user_message_uuids ?? (msg.user_message_uuid ? [msg.user_message_uuid] : []))
        if (msg.type === 'assistant' && !msg.parent_tool_use_id && msg.message?.usage) context = inputOf(msg.message.usage) + (msg.message.usage.output_tokens ?? 0)
        // 일 목록 읽기에서 오류가 나도 차례는 이어 간다 (보여 주기만을 위한 것)
        let seen: ReturnType<typeof jobs.see> = []
        try { seen = jobs.see(m) } catch { seen = [] }
        for (const j of seen) yield { type: 'job', ...j }
        if (msg.type === 'assistant' && msg.context_usage) slashContext = breakdownOf(msg.context_usage, new Date().toISOString()) ?? slashContext
        if (msg.type === 'assistant' && !msg.parent_tool_use_id && msg.uuid) yield { type: 'mark', uuid: msg.uuid }
        for (const e of eventsOf(msg, context, input.compactWindow)) {
          // 로그인 만료를 Claude Code가 답 글로도 넘긴 것: 바로 뒤의 실패 결과가 안내로 보이므로 원문은 보이지 않는다
          if (e.type === 'text' && msg.error === 'authentication_failed' && isLoginExpired(e.text)) continue
          if (wall && e.type === 'toolDone' && e.failed && e.text && shellRefused(e.text)) { yield { ...e, text: `${e.text}\n${wallLine()}` }; continue }
          if (e.type !== 'result') { yield e; continue }
          const expired = e.error && loginNotice(e.error, loginDir, true)
          if (expired) { told = true; e.error = expired }
          else if (e.ok) loginWorks(loginDir)
          // 항목별 몫 (12/2 「이 대화」 › 모델 · 컨텍스트): 입력이 닫히기 전에 한 번 묻는다. 안 되면 /context 값, 그것도 없으면 없이 (차례는 그대로 끝난다)
          const breakdown = e.ok ? (await contextUsageOf(q, new Date().toISOString())) ?? slashContext : undefined
          slashContext = undefined
          yield { ...e, ...(spent !== undefined && { spent }), ...(breakdown && { breakdown }) }
          if (!input.inbox) done()
        }
        if (line !== undefined) yield { type: 'line', n: line }
        link?.took(line)
      }
    } catch (e) {
      // 로그인 만료: 실패 결과 뒤에 SDK가 같은 글을 다시 던진다. 이미 알렸으면 그대로 끝내고(앱의 비정상 종료가 아니다), 결과 없이 끝났으면 안내로 바꾼다
      const tail = link?.keeper()?.tail.trim(), said = e instanceof Error ? e.message : String(e)
      const raw = tail && !input.signal.aborted ? `${said}\n${tail.slice(-2000)}` : said // 직접 띄우는 길에서는 SDK가 붙이지 않는다
      if (told && !input.signal.aborted) return
      const expired = loginNotice(raw, loginDir, true)
      throw expired ? new Error(expired) : tail ? new Error(raw) : e
    } finally {
      done()
      q.close()
      link?.close() // 앱이 닫히며 떨어진 백그라운드 실행기(detach)에는 닿지 않는다
    }
  }), { models: modelLister(), side: sideAnswer, usage: usageOf })
}

/** 요약 뒤 훅: 요약이 끝나 새로 시작할 때(source compact) 과제 · 결정을 맥락에 덧붙인다. 만들다 오류가 나도 대화는 그대로 */
export function anchorHook(anchor: () => string | undefined): HookCallback {
  return async (h) => {
    if (h.hook_event_name !== 'SessionStart' || h.source !== 'compact') return {}
    let context: string | undefined
    try { context = anchor() } catch { context = undefined }
    return context ? { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context } } : {}
  }
}

/** 허락한 호출의 말(ToolDecision note)을 그 호출이 끝난 뒤 한 번 덧붙인다: 카드는 사용자에게만 보여 에이전트가 허락받은 줄 모른다 (12/5) */
export function allowedHook(allowed: Map<string, string>): HookCallback {
  return async (h) => {
    if (h.hook_event_name !== 'PostToolUse') return {}
    const note = allowed.get(h.tool_use_id)
    allowed.delete(h.tool_use_id)
    return note ? { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: note } } : {}
  }
}

/** 소개 훅: 파일 경로를 받는 도구 뒤에 관련 절을 덧붙인다. 소개를 못 읽어도 대화는 그대로 */
function aboutHook(cwd: string): HookCallback {
  const note = aboutNotifier(cwd)
  return async (h) => {
    if (h.hook_event_name !== 'PostToolUse') return {}
    const ti = h.tool_input
    const file = ti && typeof ti === 'object' && 'file_path' in ti && typeof ti.file_path === 'string' ? ti.file_path : undefined
    let context: string | undefined
    try { context = file ? note(file) : undefined } catch { context = undefined }
    return context ? { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: context } } : {}
  }
}

