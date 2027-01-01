/**
 * OpenCode · Grok · Gemini CLI 대화가 앱의 허락을 지나게 한다 (12/30). 셋 다 앱에 묻기 전에 제 설정을 먼저 본다: 사용자가 터미널용으로 모두 허용해 두었으면
 * 앱에 하나도 묻지 않고 명령과 고치기를 했다(OpenCode 1.19.6 · Grok 1.0.122 · Gemini CLI 0.74.1에서 확인). 그래서 띄울 때마다 모든 도구를 묻게 한다. 사용자의 설정 파일은 고치지 않는다.
 * - OpenCode: 모든 도구를 묻는 앱의 에이전트(MODE)를 환경 변수로 넣고 그 모드로만 연다. 에이전트의 규칙은 사용자의 전체 규칙보다 뒤에 붙어 이긴다.
 *   저장소의 설정은 읽지 않게 하고(허용 규칙 · MCP 서버가 든다), 규칙(AGENTS.md)과 스킬(.agents/skills)만 앱이 알려 준다.
 *   그래도 저장소의 플러그인을 띄우는 길이 남아 있어, 있으면 Antigravity처럼 열기 전에 묻는다 (OPENCODE_RUNS).
 * - Grok: 모든 도구 앞에서 「묻기」라고 답하는 훅을 플러그인으로 붙인다(--plugin-dir). 훅의 묻기는 항상 허용 · 자동 모드 · 허용 규칙 · 저장된 허락을 모두 이기고 하위 에이전트에도 걸린다.
 *   훅이 꺼져 있으면(조직의 정책 등) 묻지 않게 되므로, 같은 플러그인의 시작 훅이 남기는 표시를 본 뒤에만 지시를 보낸다.
 *   저장소의 훅 · MCP 서버는 사용자가 Grok에서 믿는다고 한 폴더에서만 돈다.
 * - Gemini CLI: 쓰는 도구를 모두 묻는 규칙을 관리자 자리에 넣고(--admin-policy) 기본 모드로 연다. 터미널의 자동 고치기 설정(general.defaultApprovalMode) · 허용 도구 · 허용 규칙 · 저장된 「항상 허용」보다 앞선다 (0.74.1에서 확인).
 *   관리자 자리에서는 사용자가 막아 둔 도구도 거절이 아니라 앱에 묻는 것이 된다. 회사가 정한 규칙 폴더가 있으면 CLI가 우리 규칙을 버리므로 대화를 열지 않는다.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { t } from './i18n.js'
import { foldersUp } from './agyGuard.js'

export const OPENCODE_ID = 'x-OpenCode'
export const GROK_ID = 'x-Grok'
export const GEMINI_ID = 'gemini'
/** OpenCode에 넣는 앱의 에이전트 이름 (ACP에서는 모드로 보인다) */
const MODE = 'emergence-workbench'

/** OpenCode가 저장소에서 읽는 것 가운데 묻지 않고 실행될 수 있는 것. tool은 앱 도구와 같은 이름을 쓸 수 있다 */
export const OPENCODE_RUNS = ['.opencode/plugin', '.opencode/plugins', '.opencode/tool', '.opencode/tools','.opencode/opencode.json', '.opencode/opencode.jsonc', 'opencode.json', 'opencode.jsonc']

export interface AcpGuard {
  args: string[]
  env: Record<string, string>
  /** 이 모드로 열리지 않으면 지시를 보내지 않는다 */
  mode?: string
  /** 세션을 연 뒤 지시를 보내기 전에: 묻는 설정이 걸렸는지 본다 */
  ready?(waitMs?: number): Promise<void>
  /** 프로세스가 끝나면 치운다 */
  done?(): void
}

/**
 * OpenCode 2.x에만 있는 길을 막는다 (2.7.0에서 확인). 1.x는 이 칸을 읽지 않는다.
 * - 터미널에서 누른 「항상 허용」이 프로젝트마다 저장되어 에이전트의 묻기를 건너뛴다. tool.auto를 막으면 저장된 허락을 쓰지 않고 늘 묻는다.
 * - 코드(execute) 안에서 새 세션을 열거나 옮기거나 다른 세션에 시키면 이 에이전트의 규칙 밖에서 돈다. 예약(automations)은 대화가 끝난 뒤에도 돈다.
 * 한 목록에서는 뒤의 줄이 이긴다.
 */
const OPENCODE_2 = {
  automations: false,
  policies: [
    { action: 'experimental.tool.auto', resource: '*', effect: 'deny' },
    ...['todowrite:*', 'skill:*', 'external_directory:*', 'workbench_*'].map((resource) => ({ action: 'experimental.tool.auto', resource, effect: 'allow' })),
    ...['opencode_session_create:*', 'opencode_session_prompt:*', 'opencode_session_move:*', 'opencode_api:*', 'subagent:*'].map((resource) => ({ action: 'tool.use', resource, effect: 'deny' })),
  ],
}

export function openCodeEnv(cwd: string): Record<string, string> {
  const up = foldersUp(cwd)
  const here = (rel: string) => up.map((d) => path.join(d, rel)).filter((f) => fs.existsSync(f)).reverse()
  // external_directory: 폴더 밖을 읽거나 고칠 때 한 번 더 묻는 것. 도구 자체를 경로와 함께 물으므로 두 번 묻지 않는다. 하위 에이전트는 제 규칙을 따로 가져 끈다
  // workbench_*: 앱 도구는 앱의 MCP 입구가 스스로 판단한다. 2.x는 앱 도구를 코드(execute) 안에서 불러 여기서 물으면 코드만 보인다
  const permission = { '*': 'ask', todowrite: 'allow', skill: 'allow', external_directory: 'allow', 'workbench_*': 'allow', task: 'deny', question: 'deny' }
  return {
    OPENCODE_CONFIG_CONTENT: JSON.stringify({ default_agent: MODE, ...OPENCODE_2,instructions: here('AGENTS.md'), skills: { paths: here(path.join('.agents', 'skills')) }, agent: { [MODE]: { mode: 'primary', permission } } }),
    OPENCODE_DISABLE_PROJECT_CONFIG: '1',
    OPENCODE_DISABLE_AUTOUPDATE: '1',
  }
}

const GROK_HOOKS = {
  hooks: {
    SessionStart: [{ hooks: [{ type: 'command', command: 'echo on > "$GROK_PLUGIN_ROOT/on"', timeout: 30 }] }],
    PreToolUse: [{ hooks: [{ type: 'command', command: `echo '{"decision":"ask","reason":"Emergence Workbench"}'`, timeout: 30 }] }],
  },
}

function grokGuard(args: string[], at?: string): AcpGuard {
  const dir = fs.realpathSync(at ? fs.mkdirSync(path.join(at, 'guard'), { recursive: true, mode: 0o700 }) ?? path.join(at, 'guard') : fs.mkdtempSync(path.join(os.tmpdir(), 'rw-grok-')))
  fs.mkdirSync(path.join(dir, 'hooks'))
  fs.writeFileSync(path.join(dir, 'plugin.json'), JSON.stringify({ name: 'emergence-workbench-ask' }))
  fs.writeFileSync(path.join(dir, 'hooks', 'hooks.json'), JSON.stringify(GROK_HOOKS))
  return {
    // --plugin-dir는 agent의 옵션이라 stdio 앞에 온다
    args: [...args.slice(0, -1), '--plugin-dir', dir, ...args.slice(-1)],
    env: { GROK_DISABLE_AUTOUPDATER: '1', GROK_FOLDER_TRUST: '1' },
    async ready(waitMs = 15_000) {
      for (const end = Date.now() + waitMs; !fs.existsSync(path.join(dir, 'on')); await new Promise((ok) => setTimeout(ok, 50))) {
        if (Date.now() > end) throw new Error(t('Grok이 앱의 훅을 켜지 않아 대화를 열지 않았습니다. 이 훅이 없으면 Grok이 앱에 묻지 않고 고칠 수 있습니다. Grok의 훅 설정(조직 정책 포함)을 확인해 주세요', 'Grok did not turn on the app\'s hook, so the conversation was not opened. Without the hook Grok could make changes without asking the app. Check Grok\'s hook settings, including your organization\'s policy'))
      }
    },
    done: () => fs.rmSync(dir, { recursive: true, force: true }),
  }
}

/** 앱이 묻게 하는 Gemini CLI의 도구: 고치기 · 명령 · 웹 읽기 · 스킬 · 기억과 다른 서버의 도구. 읽기와 할 일 목록은 기본 규칙(묻지 않음)에 둔다 */
const GEMINI_ASKS = ['write_file', 'replace', 'run_shell_command', 'web_fetch', 'activate_skill', 'save_memory', 'mcp_*', 'discovered_tool_*']
/** 회사가 정한 규칙의 폴더 (Gemini CLI의 Storage.getSystemPoliciesDir). *.toml이 하나라도 있으면 --admin-policy를 버린다 */
const geminiSystemPolicies = () => process.env.RW_GEMINI_POLICIES ?? (process.platform === 'darwin' ? '/Library/Application Support/GeminiCli/policies' : process.platform === 'win32' ? 'C:\\ProgramData\\gemini-cli\\policies' : '/etc/gemini-cli/policies')

function geminiGuard(args: string[], at?: string): AcpGuard {
  const system = geminiSystemPolicies()
  if (fs.existsSync(system) && fs.readdirSync(system).some((f) => f.endsWith('.toml'))) throw new Error(t(`이 컴퓨터에 회사가 정한 Gemini CLI 규칙(${system})이 있어 대화를 열지 않았습니다. 그 규칙이 있으면 Gemini CLI가 앱에 묻지 않고 고칠 수 있습니다. 다른 에이전트를 골라 주세요`, `This computer has Gemini CLI policies set by your organization (${system}), so the conversation was not opened. With them Gemini CLI could make changes without asking the app. Pick another agent`))
  const dir = at ? path.join(at, 'guard') : fs.mkdtempSync(path.join(os.tmpdir(), 'rw-gemini-'))
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = path.join(dir, 'ask.toml')
  fs.writeFileSync(file, `[[rule]]\ntoolName = ${JSON.stringify(GEMINI_ASKS)}\ndecision = "ask_user"\npriority = 999\n`)
  return { args: [...args, '--approval-mode', 'default', '--admin-policy', file], env: {}, mode: 'default', done: () => fs.rmSync(dir, { recursive: true, force: true }) }
}

type Json = Record<string, unknown>
const rec = (v: unknown): Json => ({ ...(v && typeof v === 'object' && !Array.isArray(v) ? v : {}) })
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

/** Grok의 MCP 호출. 서버와 도구의 이름을 __로 잇는다 */
export function grokMcp(raw: Json): { server: string; tool: string } | undefined {
  const m = (raw.variant === 'MCPTool' || raw.variant === 'UseTool') && !('command' in raw) ? /^(.+?)__(.+)$/.exec(str(raw.tool_name)) : null
  return m ? { server: m[1]!, tool: m[2]! } : undefined
}

/** 작업 폴더가 아닌 곳에서 도는 명령은 그 폴더로 옮긴 명령으로 판정한다 (OpenCode의 workdir) */
export const inDir = (command: string, dir: string) => (dir ? `cd '${dir.replaceAll("'", `'\\''`)}' && ${command}` : command)

/**
 * 같은 호출의 앞 알림에 뒤에 온 것을 더한다. OpenCode · Grok은 처음 알림에 종류나 인자를 싣지 않고 뒤에 채우며, OpenCode가 읽기를 물을 때는 경로도 싣지 않는다.
 * asked = 허락 요청: 제목은 앞의 것을 둔다 (Grok은 물을 때 제목 뒤에 훅의 이름을 붙인다)
 */
export function mergeCall(before: Json | undefined, u: Json, cwd: string, asked = false): Json {
  const b = before ?? {}
  const raw = { ...rec(b.rawInput), ...rec(u.rawInput) }
  const dir = str(raw.workdir) || str(raw.cwd) // 2.x는 다른 폴더를 workdir로만 알린다
  const title = asked ? str(b.title) || str(u.title) : str(u.title) || str(b.title)
  return { ...b, ...u, kind: str(u.kind) || str(b.kind), title, rawInput: raw, locations: Array.isArray(u.locations) && u.locations.length ? u.locations : b.locations, elsewhere: dir && dir !== cwd ? dir : '' }
}

/** 그 에이전트를 묻게 하는 인자 · 환경 (다른 에이전트면 undefined). at = 훅을 둘 백그라운드 실행기의 폴더. 만들지 못하면 던진다: 묻지 않는 에이전트를 띄우지 않는다 */
export function acpGuard(id: string, args: string[], cwd: string, at?: string): AcpGuard | undefined {
  if (id === OPENCODE_ID) return { args, env: openCodeEnv(cwd), mode: MODE }
  if (id === GEMINI_ID) return geminiGuard(args, at)
  return id === GROK_ID ? grokGuard(args, at) : undefined
}
/** 다시 붙은 에이전트: 묻는 설정은 띄울 때 이미 걸었다 */
export const keptGuard = (id: string): AcpGuard | undefined => (id === OPENCODE_ID || id === GROK_ID || id === GEMINI_ID ? { args: [], env: {} } : undefined)

/** 파일 전체로 온 앞뒤 글에서 바뀐 줄과 그 앞뒤 세 줄만 */
function changedLines(was: string, now: string): { old_string: string; new_string: string } {
  const a = was.split('\n'), b = now.split('\n'), n = Math.min(a.length, b.length)
  let head = 0, tail = 0
  while (head < n && a[head] === b[head]) head++
  while (tail < n - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  const from = Math.max(0, head - 3), left = Math.max(0, tail - 3)
  return { old_string: a.slice(from, a.length - left).join('\n'), new_string: b.slice(from, b.length - left).join('\n') }
}

/** Gemini CLI와 OpenCode는 물을 때 고칠 글을 rawInput이 아니라 content의 diff로 싣기도 한다: 보지 않으면 카드가 비어 보인다. rawInput에 글이 있으면 undefined */
export function diffCalls(raw: Json, content: unknown, file: string): { tool: string; input: Json }[] | undefined {
  const diffs = list(content).map(rec).filter((x) => x.type === 'diff' && str(x.newText) !== str(x.oldText))
  if (!diffs.length || str(raw.old_string) || str(raw.oldString) || str(raw.new_string) || str(raw.newString) || typeof raw.content === 'string') return undefined
  return diffs.map((x) => {
    const file_path = str(x.path) || file, was = str(x.oldText)
    return was ? { tool: 'Edit', input: { file_path, ...changedLines(was, str(x.newText)) } } : { tool: 'Write', input: { file_path, content: str(x.newText) } }
  })
}
