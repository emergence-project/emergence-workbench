/**
 * Codex · Gemini 대화의 실행기 (10/30 사용자 결정 "둘 다, 공통 규약(ACP)으로"): 맥의 CLI를 Agent Client Protocol로 띄운다.
 * ACP = 표준 입출력의 JSON-RPC 한 줄씩 (https://agentclientprotocol.com). 앱이 클라이언트, CLI가 에이전트다.
 * - 허락: 에이전트가 묻는 session/request_permission을 Claude 도구 이름(Bash · Edit · Read · WebFetch …)으로 바꿔
 *   대화의 canUseTool(agentPolicy.ts judge)에 넘긴다. 그래서 범위 · 잡은 파일 · 맡기는 정도가 Claude 대화와 같다.
 * - 앱 MCP: 대화마다 앱 서버의 HTTP 입구(agentMcpHttp.ts)를 열어 붙인다. 그 입구가 도구 부르기마다 같은 판단을 거치므로
 *   에이전트가 MCP 도구를 묻지 않고 불러도 노트 고치기는 수정 검토 · 범위를 지난다.
 * - 이어 하기: 에이전트가 session/load를 받으면 같은 세션을 다시 연다(앞 기록을 다시 보내는 알림은 버린다).
 * - 멈추기: session/cancel. 끄기(abort)는 프로세스를 닫는다. 도는 차례에 끼어들기는 acpSteer.ts.
 * - Claude만 되는 것: 되돌리기 · 탐색 하위 에이전트 · 계획 · 뒤에서 도는 명령 (대화 줄의 mark를 보내지 않으므로 되돌릴 자리가 생기지 않는다).
 */
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { currentCode } from '@rw/core'
import type { ModelChoice } from '@rw/core/contract/agentChats'
import { AcpCompaction } from './acpCompaction.js'
import { Inbox, MCP_NAME, type AgentRunner, type RunEvent, type RunInput, type ToolDecision, type Turn } from './agentChats.js'
import { acpCommand, acpEnv, type AcpSpec } from './agentKinds.js'
import { AGY_ID, agyArgs, agyRepoOk, agyToolDoc } from './agyGuard.js'
import { AcpConnection, AcpQuiet, QUIET_MS } from './acpConnection.js'
import { acpGuard, diffCalls, grokMcp, inDir, keptGuard, mergeCall, OPENCODE_ID, OPENCODE_RUNS, type AcpGuard } from './acpGuard.js'
import { AcpKept, type AcpKeep, type AcpTurn } from './acpKeeper.js'
import { blocksOf, steerFor, steerWay, type Steer } from './acpSteer.js'
import { acpShape, type LineEnd, numbered } from './agentKeep.js'
import { attachKeeper, type Keeper, openKeeper } from './agentKeeper.js'
import { agentGitEnv } from './git.js'
import { noteUnboxed } from './appHistory.js'
import { codexAcpJs, ensureCodexAcp } from './codexAcp.js'
import { ownChild, stopChildSurely } from './childStop.js'
import { yieldCpu } from './threadShare.js'
import { codexAppGuideConfig, codexBin } from './codexCli.js'
import type { Unboxed } from '@rw/core/contract/agentChats'
import { codexBoxFor, unboxedWhy, type CodexBox } from './codexBox.js'
import { HERE, t } from './i18n.js'
import { mcpToolKinds } from './mcpToolKinds.js'

type Json = Record<string, unknown>
const isRec = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v)
const rec = (v: unknown): Json => (isRec(v) ? v : {})
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

// ---------- ACP 도구 → 앱의 도구 이름 ----------

/** 도구 호출이 끝난 상태 (ACP tool_call_update의 status) */
const DONE = new Set(['completed', 'failed'])

/** 도구 부르기 하나: 앱 MCP면 mcp, 그 에이전트가 제 설정에서 띄운 다른 MCP면 foreign, 판단 없이 둘 것(생각 · 모드 바꾸기)이면 free */
export type AcpCall = { tool: string; input: Json; mcp?: boolean; foreign?: boolean; free?: boolean }

/** 셸로 감싼 명령(["bash", "-lc", "…"])은 안의 명령만 */
export function commandOf(v: unknown): string {
  if (typeof v === 'string') return v
  const a = list(v).map(str)
  if (a.length >= 3 && /(^|\/)(ba|z)?sh$/.test(a[0]!) && /^-l?c$/.test(a[1]!)) return a.slice(2).join(' ')
  return a.join(' ')
}

/**
 * 앱 MCP 도구의 이름. 앱 서버(workbench)라고 적힌 호출만, 등록된 도구 표에서 찾는다 (12/5: 손으로 적은 목록은 낡았고, about 같은 낱말은 경로에도 나온다).
 * 여기서 찾은 호출은 허락을 다시 묻지 않으므로(HTTP 입구가 판단한다) 다른 서버(emergence-workbench 등)의 같은 이름은 앱 도구로 보지 않는다.
 * - Codex: rawInput { server, tool, arguments } (kind는 execute)
 * - Antigravity: rawInput { ServerName, ToolName, Arguments } (kind는 execute, 제목은 "MCP Tool note_read")
 * - Gemini: 허락 요청의 _meta, 제목 "note_read (workbench MCP Server)", 호출 id "mcp_workbench_note_read-…"
 * - Grok: rawInput { variant: MCPTool · UseTool, tool_name: "workbench__note_read", tool_input }
 * - OpenCode: 제목 "workbench_note_read" (kind는 other)
 */
function mcpName(tc: Json): string | undefined {
  const raw = rec(tc.rawInput)
  const gemini = rec(rec(rec(tc._meta)['gemini-cli']).mcp)
  const known = (called: string | undefined) => { const name = called && currentCode(called); return name && mcpToolKinds().has(name) ? name : undefined }
  if (str(gemini.server_name)) return gemini.server_name === MCP_NAME ? known(str(gemini.tool_name)) : undefined
  if (str(raw.server)) return raw.server === MCP_NAME ? known(str(raw.tool)) : undefined
  const agy = agyMcp(raw)
  if (agy) return agy.server === MCP_NAME ? known(agy.tool) : undefined
  // 명령 · 고치기는 글(명령 줄, 경로)로 앱 도구인 척할 수 있다: 위의 서버 칸으로만 본다
  if (tc.kind === 'execute' || tc.kind === 'edit') return undefined
  const grok = grokMcp(raw)
  if (grok) return grok.server === MCP_NAME ? known(grok.tool) : undefined
  const title = str(tc.title)
  return known((tc.kind === 'other' ? /^workbench_([a-z_]+)$/.exec(title)?.[1] : undefined)
    ?? /^(?:mcp[.:]\s*)?workbench\.([a-z_]+)$/.exec(title)?.[1]
    ?? /^([a-z_]+) \(workbench MCP Server\)$/.exec(title)?.[1]
    ?? /^mcp_workbench_([a-z_]+)(?:-|$)/.exec(str(tc.toolCallId))?.[1])
}

/** Antigravity의 MCP 호출. 셸 명령의 인자(CommandLine)와 함께 온 것은 명령으로 본다 */
function agyMcp(raw: Json): { server: string; tool: string } | undefined {
  return str(raw.ServerName) && str(raw.ToolName) && !('CommandLine' in raw) && !('command' in raw) ? { server: str(raw.ServerName), tool: str(raw.ToolName) } : undefined
}

const otherMcp = (server: string, tool: string, input: unknown): AcpCall => ({ tool: `MCP ${server} · ${tool}`.slice(0, 80), input: rec(input), foreign: true })

/** ACP의 toolCall 하나를 앱의 도구 부르기로 (고치기가 여러 파일이면 파일마다) */
export function callsOf(tc: Json): AcpCall[] {
  const raw = rec(tc.rawInput)
  const kind = str(tc.kind)
  const paths = list(tc.locations).map((l) => str(rec(l).path)).filter(Boolean)
  const p = paths[0] || str(raw.file_path) || str(raw.path) || str(raw.absolute_path) || str(raw.filePath) || str(raw.target_file)
  const name = mcpName(tc)
  if (name) return [{ tool: `mcp__${MCP_NAME}__${name}`, input: [raw.arguments, raw.Arguments, raw.tool_input].find(isRec) ?? raw, mcp: true }]
  const grok = grokMcp(raw)
  if (grok) return [otherMcp(grok.server, grok.tool, raw.tool_input)]
  const agy = agyMcp(raw)
  // 앱 도구가 아닌 커넥터: 이름을 보이고 묻는다
  if (agy) return [otherMcp(agy.server, agy.tool, raw.Arguments)]
  if (str(raw.server) && str(raw.tool) && !('command' in raw)) return [otherMcp(str(raw.server), str(raw.tool), raw.arguments)]
  if (kind === 'execute') return [{ tool: 'Bash', input: { command: inDir(commandOf(raw.command ?? raw.cmd) || str(tc.title), str(tc.elsewhere)) } }]
  if (kind === 'delete') return (paths.length ? paths : [p]).map((f) => ({ tool: 'Bash', input: { command: `rm ${JSON.stringify(f)}` } }))
  if (kind === 'edit' || kind === 'move') {
    const files = paths.length ? paths : [p]
    const diffs = diffCalls(raw, tc.content, p); if (diffs) return diffs
    if (typeof raw.content === 'string' && !('old_string' in raw)) return files.map((f) => ({ tool: 'Write', input: { file_path: f, content: raw.content } }))
    return files.map((f) => ({ tool: 'Edit', input: { file_path: f, old_string: str(raw.old_string) || str(raw.oldString), new_string: str(raw.new_string) || str(raw.newString) || str(raw.patchText) || str(raw.diff) } }))
  }
  if (kind === 'read' || kind === 'search') return [{ tool: kind === 'search' ? 'Grep' : 'Read', input: { file_path: p, ...(kind === 'search' && { pattern: str(raw.pattern) || str(tc.title) }) } }]
  if (kind === 'fetch') return [{ tool: str(raw.query) ? 'WebSearch' : 'WebFetch', input: { url: str(raw.url) || str(raw.prompt) || str(tc.title), query: str(raw.query) } }]
  if (kind === 'think' || kind === 'switch_mode') return [{ tool: 'TodoWrite', input: {}, free: true }]
  if (raw.variant === 'Task') return [{ tool: 'Subagent', input: raw }] // Grok: 하위 에이전트의 도구도 저마다 다시 묻는다
  return [{ tool: str(tc.title).slice(0, 80) || 'tool', input: raw }]
}

/** 허락 카드의 답을 에이전트가 준 선택지 하나로 */
export function optionFor(options: unknown, allow: boolean): Json {
  const opts = list(options).map(rec)
  // 거절은 "그것만 빼고 계속"을 먼저: Codex는 거절이 둘(decline 계속 · cancel 차례 취소)이고 둘 다 reject_once다 (11/9 피드백)
  const want = allow ? ['allow_once', 'allow_always'] : ['reject_once', 'reject_always']
  const pool = opts.filter((x) => want.includes(str(x.kind)))
  const o = allow ? want.map((k) => pool.find((x) => x.kind === k)).find(Boolean)
    : pool.find((x) => x.optionId === 'decline') ?? pool.find((x) => x.optionId !== 'cancel') ?? pool[0]
  return o ? { outcome: { outcome: 'selected', optionId: o.optionId } } : { outcome: { outcome: 'cancelled' } }
}
/** 거절로 고른 것이 차례를 끝내는 것인가 (계속할 거절이 없을 때) */
export const endsTurn = (picked: Json): boolean => { const o = rec(picked.outcome); return o.outcome === 'cancelled' || o.optionId === 'cancel' }

/** 격리 안에서 이미 되는 도구: 격리된 대화가 이것을 물으면 격리 밖으로 나가겠다는 것이다 */
const BOXED_IN = new Set(['Bash', 'Write', 'Edit', 'Read', 'Grep'])

/** 격리된 대화에서 거절한 까닭. 다른 MCP 서버의 도구는 격리 밖에서 돌아 이음쇠가 꺼 두었다: 셸의 거절과 다른 말로 알린다 */
const boxedNo = (tc: Json): string => {
  const server = str(rec(tc.rawInput).server)
  return server ? `The MCP server "${server.slice(0, 60)}" is not available: this conversation is isolated, and only the workbench MCP server is on. Do not retry; use the workbench tools, or tell the user what you need.` : 'This conversation is isolated: nothing runs or writes outside its sandbox.'
}
/** 오류의 글: 연결부는 codex의 오류를 자세히(cause)에만 싣는다 */
const acpError = (e: unknown): string => (e instanceof Error ? JSON.stringify([e.message, e.cause]) : '')

/** 격리되었던 대화를 격리 없이 이을 때의 안내 */
const UNBOXED_NOW = '[From the app, not the user] This conversation is no longer isolated: what was said about the OS sandbox does not hold now. The app checks commands and edits again and may ask the user. file_commit is not available; commit with git.'

// ---------- 실행기 ----------

/** 대화마다 여는 앱 MCP 입구 (HTTP). 앱 서버가 듣는 중이 아니면(시험) 없음 */
export type ChatMcp = (o: { appChat?: string; central?: boolean; chat?: string; gate: RunInput['canUseTool']; key?: string }) => { url: string; close(): void; /** 다시 붙을 때 쓰는 열쇠 · 견줄 주소와 도구 */ key: string; origin: string; tools(): string[] } | undefined

interface Launch { file: string; args: string[]; env: NodeJS.ProcessEnv; shell: boolean; guard: AcpGuard | undefined }
/** 띄울 명령. at = 백그라운드 실행기의 폴더 */
function toLaunch(spec: AcpSpec, cwd: string, env?: Record<string, string>, configDir?: string, appChat = false, box?: CodexBox, at?: string): Launch {
  const cmd = acpCommand(spec, configDir)
  if (!cmd) {
    if (spec.id === 'codex' && configDir && codexBin(configDir)) throw new Error(t('Codex 연결부를 받지 못했습니다. 인터넷 연결을 확인하고 다시 보내 주세요', 'Could not download the Codex connector. Check the internet connection and send again'))
    if (spec.id === 'codex' && configDir) throw new Error(t(`${HERE.ko}에 Codex가 아직 없습니다. 설정 › 에이전트 › 계정의 Codex 「이 컴퓨터」 줄에서 ChatGPT로 연결해 주세요`, `Codex is not on ${HERE.en} yet. Connect ChatGPT in the Codex "This computer" row in Settings › Agents › Agent accounts`))
    if (!spec.install) throw new Error(t(`${HERE.ko}에서 ${spec.name}의 실행 명령 ${spec.bin}을 찾지 못했습니다. 설정 › 에이전트 › 에이전트 계정의 에이전트 표에서 설치를 확인해 주세요`, `The command ${spec.bin} for ${spec.name} was not found on ${HERE.en}. Check its install in the agents table under Settings › Agents › Agent accounts`))
    throw new Error(t(`${HERE.ko}에서 ${spec.name}를 찾지 못했습니다. 깔고 한 번 로그인해 주세요: ${spec.install}`, `${spec.name} was not found on ${HERE.en}. Install it and sign in once: ${spec.install}`))
  }
  // 앱을 고치는 Codex는 앱 밖과 같이 작업 폴더의 AGENTS.md · .agents/를 스스로 읽는다. 앱 저장소에서 도는 다른 대화(중앙 등)는 개발 지침을 읽지 않는다 (명세 133, codexCli.ts)
  const guide = spec.id === 'codex' && !appChat ? codexAppGuideConfig(cwd) : undefined
  const guard = acpGuard(spec.id, cmd.args, cwd, at)
  const args = spec.id === AGY_ID ? [...cmd.args, ...agyArgs()] : guard?.args ?? cmd.args
  return { file: cmd.file, args, shell: cmd.shell, guard, env: acpEnv({ ...agentGitEnv('parameters'), ...cmd.env, ...env, ...(guide && { CODEX_CONFIG: JSON.stringify(guide) }), ...box?.env, ...guard?.env }) }
}

function launch(o: Launch, cwd: string, appChat = false): ChildProcess {
  const { guard } = o
  const proc = ownChild(spawn(o.file, o.args, { cwd, env: o.env, stdio: ['pipe', 'pipe', 'pipe'], shell: o.shell, windowsHide: true }))
  if (guard?.done) { proc.once('exit', guard.done); proc.once('error', guard.done) }
  if (appChat) yieldCpu(proc.pid)
  return proc
}

/** Codex: codex는 있는데 연결부를 아직 받지 않았으면 받고 띄운다. 전의 판이 있으면 새 판을 기다리지 않는다 (codexAcp.ts, 시험의 가짜 에이전트는 건너뜀) */
async function ready(spec: AcpSpec, configDir?: string): Promise<void> {
  if (spec.id !== 'codex' || !configDir || !spec.envBin || process.env[spec.envBin]) return
  const got = ensureCodexAcp(configDir)
  if (!codexAcpJs(configDir)) await got
}

const INIT = { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: 'emergence-workbench', version: '1' } }
/** 대화를 여는 Codex에게만: 알림(session/update의 notice)을 받을 수 있다고 알린다. 알리지 않으면 연결부가 경고를 답변 글(agent_message_chunk)로 보낸다 (12/28 피드백) */
const CODEX_INIT = { ...INIT, clientCapabilities: { ...INIT.clientCapabilities, session: { notices: {}, compaction: {} } } }
/** 세션을 다시 열 때 Codex가 내는 「X로 기록한 세션을 Y로 이어 간다」. Y는 그 컴퓨터의 Codex 기본 모델이고, 앱이 고른 모델은 그 뒤에 정한다 */
const RESUME_MODEL = /\bresuming with\b/i

/** 세션 설정 칸 하나 (ACP의 configOptions). values = 고를 수 있는 값 (묶음으로 와도 편다) */
interface ConfigSelect { id: string; now: string; values: { value: string; name: string; desc: string }[] }
/**
 * 세션 응답에서 그 갈래의 고르기 칸. ACP는 모델과 모드를 이것으로 정하게 하고 session/set_model은 규약에서 뺐다 (12/29 옮김).
 * 칸이 없는 에이전트(전의 규약)면 undefined: 부르는 곳이 전의 방식으로 한다
 */
function configSelect(r: unknown, category: 'model' | 'mode' | 'thought_level'): ConfigSelect | undefined {
  const o = list(rec(r).configOptions).map(rec).find((x) => x.type === 'select' && x.category === category)
  if (!o || !str(o.id)) return undefined
  const values = list(o.options).map(rec).flatMap((x) => (Array.isArray(x.options) ? x.options.map(rec) : [x])).map((x) => ({ value: str(x.value), name: str(x.name), desc: str(x.description) })).filter((x) => x.value)
  return { id: str(o.id), now: str(o.currentValue), values }
}
const DEPTH = 'minimal|low|medium|high|xhigh|max|ultra'
/** 고른 모델 값을 모델 칸의 값과 깊이로: 앱의 값은 「이름[깊이]」 · 「이름/깊이」 · 「이름-깊이」로 깊이를 함께 적는다. 모델 칸에 없으면 undefined */
export function modelPick(r: unknown, model: string): { base: string; depth?: string } | undefined {
  const has = (v: string) => configSelect(r, 'model')?.values.some((x) => x.value === v)
  if (has(model)) return { base: model }
  const [, base, a, b] = new RegExp(`^(.+?)(?:\\[(${DEPTH})\\]|[/-](${DEPTH}))$`).exec(model) ?? []
  const depth = a ?? b
  return base && depth && has(base) ? { base, depth } : undefined
}
/** 세션이 지금 쓰는 모델 */
function modelNow(r: unknown): string | undefined {
  const m = configSelect(r, 'model'), depth = configSelect(r, 'thought_level')?.now
  return m?.now ? `${m.now}${depth ? `[${depth}]` : ''}` : modelsOf(r)[0]?.resolved
}

/** session/new · load 응답의 모델 목록. models(전의 규약)는 모델마다 되는 깊이까지 알려 먼저 보고, 없으면 모델 칸에서 */
export function modelsOf(r: unknown): ModelChoice[] {
  const m = rec(rec(r).models), option = list(m.availableModels).length ? undefined : configSelect(r, 'model')
  const cur = option ? option.now : str(m.currentModelId)
  // Codex 연결부는 gpt-6-astra를 "6 Astra"로 줄여 보낸다: 앞의 GPT를 되살린다 (11/9 피드백 "6 Astra (ultra)")
  const named = (id: string, name: string) => (name && /^gpt-/i.test(id) && !/gpt/i.test(name) ? `GPT-${name}` : name || id)
  const got = (option?.values ?? list(m.availableModels).map(rec).map((x) => ({ value: str(x.modelId), name: str(x.name), desc: str(x.description) })))
    .map((x) => ({ ...x, name: named(x.value, x.name) }))
    .filter((x) => /^[a-z][a-z0-9._:/\-[\]]{0,79}$/i.test(x.value) && x.value !== 'default')
  return got.length ? [{ value: 'default', name: t('기본 모델', 'Default model'), desc: '', ...(cur && { resolved: cur }) }, ...got.map((x) => ({ ...x, ...(x.value === cur && { resolved: cur }) }))] : []
}

/**
 * session/prompt 응답에 적힌, 그 차례에 실제로 토큰을 쓴 모델 (12/26). Gemini CLI가 _meta.quota.model_usage로 알린다(한도에 걸려 다른 모델로 바뀐 것까지).
 * 세션의 currentModelId는 설정일 뿐이라 쓰지 않는다. 여럿이면 모두, 적혀 있지 않으면 undefined (화면은 「모델 확인 불가」)
 */
export function usedModel(r: unknown): string | undefined {
  const names = list(rec(rec(rec(r)._meta).quota).model_usage).map((x) => str(rec(x).model)).filter(Boolean)
  return names.length ? [...new Set(names)].join(', ').slice(0, 200) : undefined
}

/** 고를 수 있는 모델: 에이전트를 띄워 세션 하나를 열어 보고 닫는다 (지시를 보내지 않으니 토큰을 쓰지 않는다). 30분 기억 */
function modelLister(spec: AcpSpec, configDir?: string): () => Promise<ModelChoice[]> {
  let got: { at: number; list: Promise<ModelChoice[]> } | undefined
  return () => {
    if (got && Date.now() - got.at < 30 * 60_000) return got.list
    const cwd = os.homedir()
    const p = (async () => {
      await ready(spec, configDir)
      const proc = launch(toLaunch(spec, cwd, undefined, configDir), cwd)
      const timer = setTimeout(() => stopChildSurely(proc), 20_000)
      try {
        const conn = new AcpConnection(proc, () => undefined, async () => { throw new Error('not supported') })
        await conn.request('initialize', INIT)
        return modelsOf(await conn.request('session/new', { cwd, mcpServers: [] }))
      } finally { clearTimeout(timer); stopChildSurely(proc) }
    })()
    got = { at: Date.now(), list: p }
    // 빈 목록은 기억하지 않는다: 로그인하거나 이은 뒤에도 30분 동안 모델이 보이지 않았다
    p.catch(() => []).then((l) => { if (!l.length && got?.list === p) got = undefined })
    return p
  }
}

/**
 * 「연결 확인」 (12/14, 설정 › 에이전트 › 에이전트 계정): 에이전트를 띄워 initialize와 session/new를 해 보고 닫는다 (지시는 보내지 않는다).
 * session/new가 인증을 요구하면(ACP auth_required, 코드 -32000) login, 그 밖의 실패는 error. 부르기 전에 「찾지 못함」 · 「로그인 필요」를 미리 보이려고 쓴다
 */
export async function acpProbe(spec: AcpSpec, configDir?: string, timeoutMs = 20_000): Promise<{ state: 'ok' | 'login' | 'error'; error?: string }> {
  const cwd = os.homedir()
  let proc: ChildProcess | undefined
  let timer: NodeJS.Timeout | undefined
  try {
    await ready(spec, configDir)
    proc = launch(toLaunch(spec, cwd, undefined, configDir), cwd)
    const p = proc
    const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(t(`${Math.round(timeoutMs / 1000)}초 안에 답하지 않았습니다`, `No answer within ${Math.round(timeoutMs / 1000)} s`))), timeoutMs) })
    const conn = new AcpConnection(p, () => undefined, async () => { throw new Error('not supported') })
    await Promise.race([conn.request('initialize', INIT), late])
    try { await Promise.race([conn.request('session/new', { cwd, mcpServers: [] }), late]) } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      return /auth|login|sign.?in|credential|-32000/i.test(msg) ? { state: 'login', error: msg.slice(0, 300) } : { state: 'error', error: msg.slice(0, 300) }
    }
    return { state: 'ok' }
  } catch (e) {
    return { state: 'error', error: (e instanceof Error ? e.message : String(e)).slice(0, 300) }
  } finally { if (timer) clearTimeout(timer); if (proc) stopChildSurely(proc) }
}

/** configDir: 설치 파일로 깐 앱의 Codex가 앱이 받은 codex를 찾는 곳 (agentKinds.ts의 acpCommand) */
export function acpAgentRunner(spec: AcpSpec, mcp: ChatMcp, configDir?: string, limits: { quietMs?: number; killMs?: number } = {}): AgentRunner {
  const quietMs = limits.quietMs ?? QUIET_MS
  return Object.assign(numbered(async function* run(input: RunInput): AsyncIterable<RunEvent | LineEnd> {
    const again = input.keeper?.attach
    if (again) { yield* rejoin(input, again); return }
    await ready(spec, configDir)
    if (spec.id === AGY_ID) await agyRepoOk(input, configDir)
    if (spec.id === OPENCODE_ID) await agyRepoOk(input, configDir, { name: spec.name, spots: OPENCODE_RUNS, trust: 'opencode-trust.json' })
    const got = await boxFor(input)
    const box = got?.box
    let why = got?.why
    if (box) {
      input.onSandbox?.(true, true, box.wall)
      let opened = false
      /** 열리지 않은 대화의 알림: 오류로 끝날 때만 보인다. 다시 열면 Codex가 다시 알리므로 버린다 (두 번 보이지 않게) */
      const unopened: RunEvent[] = []
      try { for await (const e of open(input, box)) { opened ||= e.type === 'session'; if (!opened && e.type === 'notice') unopened.push(e); else yield e } return } catch (e) { if (opened || input.signal.aborted || e instanceof AcpQuiet) { yield* unopened; throw e } why = unboxedWhy(acpError(e)) ?? 'check'; if (why === 'check') noteUnboxed('open', acpError(e) || e, input.chat ?? input.appChat) }
      // 대화가 열리지 않았다(묶음이 걸리지 않음 등). 지시는 아직 보내지 않았다: 격리가 없다고 알리고 전의 길로 한 번 다시 연다. 묻는 정도는 격리 없는 대화와 같다
      input.onSandbox?.(false, false)
    }
    yield* open(input, undefined, why)
  }), { models: modelLister(spec, configDir) })

  /** Codex: 환경의 범위로 격리한다 (명세 138, codexBox.ts). 앱이 고정한 연결부일 때만. 확인하지 못하면 전의 길로 열고 격리되었다고 알리지 않는다 */
  async function boxFor(input: RunInput) {
    const cmd = spec.id === 'codex' && configDir ? acpCommand(spec, configDir) : undefined
    return cmd?.bundled && cmd.env?.CODEX_PATH && configDir ? codexBoxFor(input, configDir, cmd.env.CODEX_PATH, acpEnv({ ...agentGitEnv('parameters'), ...input.env })) : undefined
  }

  /** 백그라운드 실행기 아래에서 도는 에이전트에 다시 붙는다 (명세 162). 새로 열면 걸 격리는 견주기만 한다: 다르면 대화 쪽이 닫고 새로 연다 */
  async function* rejoin(input: RunInput, again: NonNullable<NonNullable<RunInput['keeper']>['attach']>): AsyncIterable<RunEvent | LineEnd> {
    const was = again.state?.acp
    const keeper = await attachKeeper(input.keeper!.root, again.id, was?.turn ? was.from : again.from, { signal: input.signal, onWait: input.keeper!.waiting })
    if (!was) { keeper.close(); throw new Error('nothing to rejoin') }
    let next: CodexBox | undefined
    try { next = (await boxFor(input))?.box } catch (e) { keeper.close(); throw e }
    const box = was.boxed ? next : undefined
    if (box) input.onSandbox?.(true, true, box.wall)
    yield* open(input, box, undefined, { keeper, was, next })
  }

  async function* open(input: RunInput, box?: CodexBox, why?: Unboxed, held?: { keeper: Keeper; was: AcpKeep; next: CodexBox | undefined }): AsyncIterable<RunEvent | LineEnd> {
    const queue = new Inbox<RunEvent | LineEnd>()
    let guard = held && keptGuard(spec.id)
    const command = (at?: string) => { const c = toLaunch(spec, input.cwd, input.env, configDir, !!input.appChat, box, at); guard = c.guard; return c }
    const use = input.keeper, was = held?.was
    const keeper = held?.keeper ?? (use && await openKeeper(use.root, (at) => { const c = command(at); return { command: c.file, args: c.args, cwd: input.cwd, env: c.env } }))
    if (keeper && input.signal.aborted) { keeper.close(); return }
    const proc = keeper ? undefined : launch(command(), input.cwd, !!input.appChat)
    if (keeper && !held && input.appChat) yieldCpu(keeper.hello.pid)
    const kept: AcpKept | undefined = keeper && use && new AcpKept(keeper, use, {
      push: (e) => queue.push(e),
      base: () => ({ session: sessionId, images, steering, ...(held ? was?.boxed && { boxed: true as const } : box && { boxed: true as const }), ...(applied && { applied }), ...(changed && { changed }), seq: conn.seq, unread: steer?.unread() ?? [], waiting: input.inbox?.peek() ?? [] }),
      refused: (r) => { if (r.ends) blocked = r.why; mute = r.why; later.clear() },
      steer: (s) => steer?.again(s),
      caught: () => { if (text) kept!.push({ type: 'delta', text }) }, // 쓰던 글을 다시 보인다
    })
    const out = { push: (e: RunEvent) => { if (kept) kept.push(e); else queue.push(e) } }
    /** OpenCode · Grok: 호출마다 모은 알림(mergeCall)과, 아직 보이지 않은 호출 */
    const merged = new Map<string, Json>()
    const unseen = new Set<string>()
    const cwd = (() => { try { return fs.realpathSync(input.cwd) } catch { return input.cwd } })()
    const kill = () => { if (kept) kept.close(); else if (proc) stopChildSurely(proc, limits.killMs) }
    input.signal.addEventListener('abort', kill, { once: true })
    // 종류 표시가 없는 물음(토론방의 자리 · 검토자)은 글로만 답한다: 앱 도구를 붙이지 않는다 (12/5)
    // 다시 붙었는데 열쇠를 잃었으면 붙이지 않는다: 그 에이전트가 부를 주소가 없다. 앱 도구가 달라진 것이 되어 차례를 마치고 새로 연다
    const key = held?.keeper.got('mcp') || undefined
    const server = (!input.appChat && !input.central && !input.chat) || (held && !key) ? undefined : mcp({ ...(input.appChat && { appChat: input.appChat }), ...(input.central && { central: true }), ...(input.chat && { chat: input.chat }), gate: input.canUseTool, ...(key && { key }) })
    if (keeper && !held && server) keeper.put('mcp', server.key)
    let text = ''
    let thought = ''
    let loading = false
    let context: { used: number; window: number } | undefined
    const flush = () => {
      if (thought.trim()) out.push({ type: 'think', text: thought })
      if (text.trim()) out.push({ type: 'text', text })
      thought = ''
      text = ''
    }
    /** 고른 모델을 정하기 전에 온 알림: 어느 모델로 답하는지 안 뒤에 보인다. 정한 뒤에는 undefined */
    let early: Json[] | undefined = held ? undefined : []
    /** 에이전트가 받아들인 고른 모델 (기본 모델이거나 실패했으면 없음) */
    let applied: string | undefined = was?.applied
    /** 세션을 열며 정해지는 것. changed = 다음 지시 앞에 붙일 안내 */
    let sessionId = was?.session ?? '', images = !!was?.images, steering = !!was?.steering, changed = was?.changed
    const notice = (u: Json) => {
      if (early) { early.push(u); return }
      const said = [str(u.title), str(u.description)].map((x) => x.trim()).filter(Boolean).join('\n')
      if (!said) return
      const now = applied && RESUME_MODEL.test(said) ? `\n${t(`그 뒤 고른 모델을 적용했습니다. 답하는 모델: ${applied}`, `The selected model was applied after that. Answering model: ${applied}`)}` : ''
      out.push({ type: 'notice', text: said + now, ...(u.severity !== 'info' && !now && { warn: true }) })
    }
    /** 보류한 알림을 내보낸다 (한 번만): 모델을 정한 뒤, 또는 여는 과정이 실패해 오류로 끝나기 앞에 */
    const release = () => { const held = early; early = undefined; held?.forEach(notice) }
    let steer: Steer | undefined
    const compactions = new AcpCompaction(out.push, flush)
    const onNotify = (method: string, params: Json) => {
      steer?.note(method, params)
      const u = rec(params.update)
      const kind = str(u.sessionUpdate)
      if (method === 'session/update' && kind === 'notice') { notice(u); return }
      if (method !== 'session/update' || loading) return
      if (kind === 'compaction_update' && spec.id === 'codex' && sessionId && params.sessionId === sessionId) return compactions.update(str(u.compactionId), u.status)
      const chunk = str(rec(u.content).text)
      // 글을 쓰거나, 거절 뒤에 부른 도구를 해냈으면 스스로 이어 간 것이다. 함께 청한 다른 도구의 사건은 늦게 와도 이어 간 것이 아니다
      if ((kind === 'agent_message_chunk' && chunk) || (str(u.status) === 'completed' && (kind === 'tool_call' || later.has(str(u.toolCallId))))) mute = undefined
      if (kind === 'tool_call' && mute !== undefined) later.add(str(u.toolCallId))
      if (kind === 'agent_message_chunk' && chunk) {
        if (thought) { out.push({ type: 'think', text: thought }); thought = '' }
        text += chunk
        if (!kept?.replay) out.push({ type: 'delta', text: chunk })
      } else if (kind === 'agent_thought_chunk' && chunk) thought += chunk
      else if (kind === 'tool_call' && guard && str(u.toolCallId)) {
        const id = str(u.toolCallId), done = DONE.has(str(u.status))
        flush(); merged.set(id, mergeCall(undefined, u, cwd)); unseen.add(id)
        if (done || (spec.id === 'gemini' && u.status === 'in_progress')) show(id) // Gemini는 묻지 않는 도구를 끝날 때까지 더 알리지 않는다
        if (done) out.push({ type: 'toolDone', id })
      } else if (kind === 'tool_call') {
        flush()
        const c = callsOf(u)[0]!
        const id = str(u.toolCallId)
        if ((c.mcp || c.foreign) && id) mcpCalls.set(id, c)
        if (!c.free) out.push({ type: 'tool', tool: c.tool, input: c.input, ...(id && { id }) })
        if (box && c.tool === 'Edit') for (const x of callsOf(u).slice(1)) out.push({ type: 'tool', tool: x.tool, input: x.input }) // 격리된 대화는 허락을 거치지 않아 고친 파일을 여기서만 안다
        if (id && DONE.has(str(u.status))) out.push({ type: 'toolDone', id })
      } else if (kind === 'tool_call_update' && unseen.has(str(u.toolCallId))) {
        const id = str(u.toolCallId), done = DONE.has(str(u.status))
        merged.set(id, mergeCall(merged.get(id), u, cwd))
        if (done || Object.keys(rec(u.rawInput)).length) show(id)
        if (done) out.push({ type: 'toolDone', id })
      } else if (kind === 'tool_call_update' && str(u.toolCallId) && DONE.has(str(u.status))) {
        out.push({ type: 'toolDone', id: str(u.toolCallId) }) // 결과가 돌아옴: 다시 켜질 때 끊긴 명령을 가린다 (agentInterrupted.ts)
      } else if (kind === 'plan') {
        out.push({ type: 'tool', tool: 'TodoWrite', input: { todos: list(u.entries).map(rec).map((e) => ({ content: str(e.content), status: str(e.status) })) } })
      } else if (kind === 'usage_update' && typeof u.used === 'number' && typeof u.size === 'number') context = { used: u.used, window: u.size }
    }
    /** 모은 알림으로 단계 한 줄을 보인다 (호출마다 한 번, 종류와 인자가 온 뒤) */
    const show = (id: string) => {
      if (!unseen.delete(id)) return
      const c = callsOf(merged.get(id)!)[0]!
      if (!c.free) out.push({ type: 'tool', tool: c.tool, input: c.input, id })
    }
    /** MCP 도구로 알린 호출 (id마다): Codex의 허락 요청은 이름 없이 이 id만 싣는다 */
    const mcpCalls = new Map<string, AcpCall>()
    /** 앱이 막은 까닭: 에이전트가 계속할 거절을 주지 않아 차례가 취소되면 이 까닭을 알리고 이어 간다 */
    let blocked: string | undefined
    /** 거절한 뒤 에이전트가 아무것도 하지 않았다: Antigravity는 거절되면 취소가 아니라 정상으로, 글 없이 차례를 끝낸다 (12/29) */
    let mute: string | undefined
    /** 거절한 뒤에 부른 도구의 id */
    const later = new Set<string>()
    const permission = async (params: Json): Promise<Json> => {
      const call = str(rec(params.toolCall).toolCallId) // tool 사건의 id와 같다: 카드가 어느 단계 줄의 것인지 (agentInterrupted.ts)
      const asked = guard ? mergeCall(merged.get(call), rec(params.toolCall), cwd, true) : rec(params.toolCall)
      if (guard && call) { merged.set(call, asked); show(call) }
      // 경로를 알 수 없는 읽기 · 고치기는 작업 폴더의 것으로 보지 않고 모르는 도구로 묻는다
      const calls = callsOf(asked).map((c) => (guard && ['Read', 'Edit', 'Write'].includes(c.tool) && !c.input.file_path ? { tool: `Unknown file (${c.tool})`, input: rec(asked.rawInput) } : c))
      let ok: ToolDecision = { allow: true }
      for (const said of calls) {
        // 빈 명령은 판정이 읽기로 보고 지나간다: 먼저 알린 MCP 호출로 바꾸고, 그것도 없으면 모르는 도구로 묻는다 (12/29)
        const c = said.tool === 'Bash' && !said.input.command ? mcpCalls.get(call) ?? { tool: 'Unnamed command', input: {} } : said
        if (c.mcp || c.free) continue
        if (spec.id === AGY_ID && c.tool === 'Read' && list(rec(params.toolCall).locations).length === 1 && agyToolDoc(str(c.input.file_path), MCP_NAME)) continue // 앱 도구의 설명
        // 격리된 Codex가 묻는 명령 · 고치기는 격리 밖에서 하겠다는 것이다: 판정에 넘기지 않고 거절한다 (이음쇠가 먼저 거절한다)
        if (box && (BOXED_IN.has(c.tool) || c.foreign || c.tool === 'Unnamed command' || str(rec(rec(params.toolCall).rawInput).server))) { ok = { allow: false, message: boxedNo(rec(params.toolCall)) }; break }
        ok = await input.canUseTool(c.tool, c.input, call ? { call } : undefined)
        if (!ok.allow) break
      }
      const picked = optionFor(params.options, ok.allow)
      if (!ok.allow && endsTurn(picked)) blocked = ok.message
      if (!ok.allow) kept?.refuse(ok.message, endsTurn(picked))
      if (!ok.allow) { mute = ok.message; later.clear() } // 여럿을 함께 청하면 하나만 거절해도 모두 멈춘다: 뒤의 허락이 지우지 않는다
      return picked
    }
    const onRequest = async (method: string, params: Json): Promise<unknown> => {
      if (method === 'session/request_permission') return permission(params)
      throw new Error(`Method not supported: ${method}`)
    }
    const conn = new AcpConnection(kept?.wire ?? proc!, onNotify, onRequest)
    // 앞의 앱이 이미 답한 허락 물음: 다시 묻지 않고, 그때 채운 호출의 정보만 되살린다
    conn.onAnswered = (method, params) => {
      const call = str(rec(params.toolCall).toolCallId)
      if (method === 'session/request_permission' && guard && call) { merged.set(call, mergeCall(merged.get(call), rec(params.toolCall), cwd, true)); show(call) }
    }
    /** 실패해도 이어 가는 요청: 거절은 넘기고, 답이 없으면 멈춘다 (읽기 전용으로 바꾸는 요청을 건너뛴 채 지시를 보내지 않게) */
    const optional = (e: unknown) => { if (e instanceof AcpQuiet) throw e }
    let failure: Error | undefined
    const begin = async () => {
      const init = rec(await conn.request('initialize', spec.id === 'codex' ? CODEX_INIT : INIT, quietMs))
      const caps = rec(init.agentCapabilities)
      images = rec(caps.promptCapabilities).image === true
      steering = rec(rec(init._meta).steering).supported === true
      const mcpServers = server && rec(caps.mcpCapabilities).http === true ? [{ type: 'http', name: MCP_NAME, url: server.url, headers: [] }] : []
      let opened: unknown
      if (input.sessionId && caps.loadSession === true) {
        loading = true
        try { opened = await conn.request('session/load', { sessionId: input.sessionId, cwd: input.cwd, mcpServers }, quietMs); sessionId = input.sessionId } catch (e) { if (e instanceof AcpQuiet || (box && unboxedWhy(acpError(e)))) throw e /* 그 밖에는 새 세션으로 */ } finally { loading = false }
      }
      const fresh = !sessionId
      if (fresh) {
        opened = await conn.request('session/new', { cwd: input.cwd, mcpServers }, quietMs)
        sessionId = str(rec(opened).sessionId)
        if (!sessionId) throw new Error(t('에이전트가 세션을 열지 못했습니다', 'The agent did not open a session'))
      }
      out.push({ type: 'session', id: sessionId, ...(box && { box: box.brief }), ...(why && { unboxed: why }) })
      // 이은 대화의 격리가 앞과 달라졌으면 다음 지시 앞에 알린다. / 명령 앞에는 붙이지 않고 그다음 지시로 미룬다
      changed = fresh || (box?.brief ?? '') === (input.lastBox ?? '') ? undefined : box ? `[From the app, not the user] ${box.brief}` : UNBOXED_NOW
      /** 마지막으로 받은 세션 설정: 칸 하나를 바꾸면 에이전트가 모든 칸을 다시 준다 */
      let state = opened
      const setOption = async (o: ConfigSelect, value: string) => {
        const r = await conn.request('session/set_config_option', { sessionId, configId: o.id, value }, quietMs)
        if (list(rec(r).configOptions).length) state = r
      }
      // 모드: 모드 칸에서, 거기 없으면 전의 방식(modes)에서 찾는다
      const wants = guard?.mode ? [guard.mode] : spec.modeFor({ app: !!input.appChat, write: input.write }), modeOption = configSelect(opened, 'mode')
      const mode = wants.find((m) => modeOption?.values.some((x) => x.value === m))
      if (modeOption && mode) await setOption(modeOption, mode).catch(guard?.mode ? (e: Error) => { throw e } : optional)
      else {
        const modes = list(rec(rec(opened).modes).availableModes).map((m) => str(rec(m).id)), want = wants.find((m) => modes.includes(m))
        if (want) await conn.request('session/set_mode', { sessionId, modeId: want }, quietMs).catch(guard?.mode ? (e: Error) => { throw e } : optional)
        else if (guard?.mode) throw new Error(t(`${spec.name}가 앱에 묻는 설정으로 열리지 않아 대화를 열지 않았습니다`, `${spec.name} did not open with the settings that make it ask the app, so the conversation was not opened`))
      }
      await guard?.ready?.()
      /** 고른 모델을 정한다: 모델 칸과 깊이 칸으로, 칸이 없거나 그 값을 모르면 전의 방식으로 */
      const setModel = async () => {
        const option = configSelect(state, 'model'), pick = modelPick(state, input.model)
        if (!option || !pick) { await conn.request('session/set_model', { sessionId, modelId: input.model }, quietMs); return }
        await setOption(option, pick.base)
        const depth = pick.depth ? configSelect(state, 'thought_level') : undefined
        if (!pick.depth || depth?.now === pick.depth) return
        if (!depth?.values.some((x) => x.value === pick.depth)) throw new Error(`${pick.base}: no ${pick.depth}`)
        await setOption(depth, pick.depth)
      }
      if (input.model !== 'default') {
        try { await setModel(); applied = input.model } catch (e) {
          optional(e)
          // 고른 모델이 아닌 모델로 답하게 된다: 조용히 넘기지 않는다
          const cur = modelNow(state)
          const cause = e instanceof Error ? str(rec(rec(e.cause).data).details) || e.message : '' // 연결부는 까닭을 data.details에 싣고 message는 「Internal error」다
          out.push({ type: 'notice', warn: true, model: true, text: `${t('고른 모델을 적용하지 못했습니다', 'Could not apply the selected model')}: ${input.model}${cause ? ` (${cause.slice(0, 200)})` : ''}${cur ? `\n${t('답하는 모델', 'Answering model')}: ${cur}` : ''}` })
        }
      }
      release()
      return fresh
    }
    /** 새 버전으로 같은 대화를 열면 무엇이 다른지 견줄 모양 */
    const shape = () => {
      const cmd = acpCommand(spec, configDir), b = held ? held.next : box
      return acpShape({ ...(b && { box: b.env }), soon: [use?.guide, cmd && [cmd.file, cmd.args, cmd.env], server?.origin, server?.tools()] })
    }
    const work = (async () => {
      const fresh = held ? false : (kept?.start(), await begin())
      let stopping = false
      steer = steerFor(input.inbox, steerWay(spec.id, { _meta: { steering: { supported: steering } } }, (method, params, id) => conn.request(method, params, quietMs, id), sessionId, images), conn.gone, kept)
      input.control?.({ interrupt: async () => { stopping = true; steer?.halt(); conn.notify('session/cancel', { sessionId }); return !steer?.unread().length }, unread: () => steer?.unread() ?? [], later: (x) => !stopping && !steer?.fits(x) })
      // 새 세션이면 첫 지시 앞에 안내를 붙인다 (Claude는 시스템 프롬프트에 붙이는 것)
      const turn = async (x: Turn, first: boolean, old?: AcpTurn) => {
        const started = old?.started ?? Date.now()
        stopping = false
        context = undefined
        const prompt = old ? old.prompt : first && fresh ? `${input.brief}${box ? `\n${box.brief}` : ''}\n\n---\n\n${x.prompt}` : changed && !x.prompt.startsWith('/') ? `${changed}\n\n---\n\n${x.prompt}` : x.prompt
        if (!old && prompt !== x.prompt) changed = undefined
        if (first) await kept?.ready()
        if (!old) kept?.begin({ x, prompt, id: conn.seq, started })
        if (first) kept?.tell(shape())
        blocked = mute = undefined
        steer?.start()
        let r = rec(await conn.request('session/prompt', { sessionId, prompt: blocksOf(prompt, x, images) }))
        // 앱이 명령 하나를 막았는데 에이전트가 차례를 통째로 취소했으면, 까닭을 알리고 그 명령 없이 이어 가게 한다 (두 번까지)
        const stuck = () => (str(r.stopReason) === 'cancelled' ? blocked ?? (guard ? mute : undefined) : str(r.stopReason) === 'end_turn' ? mute : undefined)
        for (let again = 0; again < 2 && !stopping && stuck() !== undefined; again++) {
          const why = stuck()
          blocked = mute = undefined
          if (kept) flush()
          await steer?.end(str(r.stopReason) === 'end_turn', () => stopping)
          flush()
          steer?.start()
          r = rec(await conn.request('session/prompt', { sessionId, prompt: [{ type: 'text', text: `The app did not run that command: ${why}\nContinue the task without it.` }] }))
        }
        if (kept) flush()
        await steer?.end(str(r.stopReason) === 'end_turn', () => stopping)
        flush()
        if (!stopping && str(r.stopReason) === 'end_turn' && mute !== undefined) out.push({ type: 'notice', warn: true, text: t('앱이 요청을 허락하지 않자 에이전트가 답 없이 끝냈습니다. 이어서 지시할 수 있습니다', 'The agent ended without an answer after the app refused its request. You can send another message') })
        compactions.end()
        const used = usedModel(r)
        if (used) input.onModel?.({ model: used })
        const reason = str(r.stopReason)
        const usage = rec(r.usage)
        const tokens = typeof usage.inputTokens === 'number' ? { in: usage.inputTokens, out: typeof usage.outputTokens === 'number' ? usage.outputTokens : 0 } : undefined
        const ok = reason === 'end_turn' || reason === 'max_tokens' || reason === 'max_turn_requests'
        const error = ok ? undefined : stopping || reason === 'cancelled' ? 'cancelled' : reason === 'refusal' ? t('에이전트가 이 지시를 거절했습니다', 'The agent refused this request') : reason || 'failed'
        out.push({ type: 'result', ok, seconds: Math.round((Date.now() - started) / 1000), ...(tokens && { tokens }), ...(context ? { context } : {}), ...(error !== undefined && { error }) })
        await kept?.end()
      }
      if (was) {
        conn.took = new Set(held!.keeper.hello.took)
        conn.seq = was.turn?.id ?? was.seq
        if (was.waiting.length) input.inbox?.unshift(was.waiting)
        kept!.tell(shape())
        const rest = was.turn && turn(was.turn.x, false, was.turn)
        kept!.start()
        await rest
      } else await turn(input, true)
      // 멈췄는데 읽지 않은 말이 남았으면 앱이 이 에이전트를 닫고 그 말을 되돌린다: 뒤의 말을 가져가지 않는다
      const left = () => stopping && !!steer?.unread().length
      if (input.inbox && !left()) for await (const x of input.inbox) { await turn(x, false); if (left()) break }
    })().catch((e: Error) => { if (!input.signal.aborted) { failure = e; release() } }).finally(() => queue.close())
    try {
      for await (const e of queue) { yield e; kept?.took() }
      await work
      if (failure) throw failure
    } finally {
      steer?.close()
      server?.close()
      kill()
    }
  }
}
