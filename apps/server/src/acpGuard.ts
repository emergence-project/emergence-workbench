/**
 * OpenCode · Grok 대화가 앱의 허락을 지나게 한다 (12/30). 둘 다 앱에 묻기 전에 제 설정을 먼저 본다: 사용자가 터미널용으로 모두 허용해 두었으면
 * 앱에 하나도 묻지 않고 명령과 고치기를 했다(OpenCode 1.19.6 · Grok 1.0.122에서 확인). 그래서 띄울 때마다 모든 도구를 묻게 한다. 사용자의 설정 파일은 고치지 않는다.
 * - OpenCode: 모든 도구를 묻는 앱의 에이전트(MODE)를 환경 변수로 넣고 그 모드로만 연다. 에이전트의 규칙은 사용자의 전체 규칙보다 뒤에 붙어 이긴다.
 *   저장소의 설정은 읽지 않게 하고(허용 규칙 · MCP 서버가 든다), 규칙(AGENTS.md)과 스킬(.agents/skills)만 앱이 알려 준다.
 *   그래도 저장소의 플러그인을 띄우는 길이 남아 있어, 있으면 Antigravity처럼 열기 전에 묻는다 (OPENCODE_RUNS).
 * - Grok: 모든 도구 앞에서 「묻기」라고 답하는 훅을 플러그인으로 붙인다(--plugin-dir). 훅의 묻기는 항상 허용 · 자동 모드 · 허용 규칙 · 저장된 허락을 모두 이기고 하위 에이전트에도 걸린다.
 *   훅이 꺼져 있으면(조직의 정책 등) 묻지 않게 되므로, 같은 플러그인의 시작 훅이 남기는 표시를 본 뒤에만 지시를 보낸다.
 *   저장소의 훅 · MCP 서버는 사용자가 Grok에서 믿는다고 한 폴더에서만 돈다.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { t } from './i18n.js'
import { foldersUp } from './agyGuard.js'

export const OPENCODE_ID = 'x-OpenCode'
export const GROK_ID = 'x-Grok'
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

type Json = Record<string, unknown>
const rec = (v: unknown): Json => ({ ...(v && typeof v === 'object' && !Array.isArray(v) ? v : {}) })
const str = (v: unknown) => (typeof v === 'string' ? v : '')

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
  return id === GROK_ID ? grokGuard(args, at) : undefined
}
/** 다시 붙은 에이전트: 묻는 설정은 띄울 때 이미 걸었다 */
export const keptGuard = (id: string): AcpGuard | undefined => (id === OPENCODE_ID || id === GROK_ID ? { args: [], env: {} } : undefined)
