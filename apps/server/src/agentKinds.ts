/**
 * 앱 대화를 맡는 에이전트 (10/30 사용자 결정 "둘 다, 공통 규약(ACP)으로", 시안 https://claude.ai/artifact/3NBbEmtfj3LYnw4J2ypr4u).
 * - claude-code: 지금처럼 Claude Agent SDK (agentRunner.ts).
 * - codex · gemini: 이 맥에 깐 CLI를 Agent Client Protocol(ACP, Zed가 만든 에디터 · 에이전트 공통 규약)로 띄운다 (agentAcp.ts).
 *   Gemini CLI는 `gemini --acp`로 직접, Codex는 공개 연결부 codex-acp(@agentclientprotocol/codex-acp)로. 둘 다 그 컴퓨터의 로그인을 그대로 쓴다.
 * 실행 파일은 PATH(claudeEnv)와 npm 전역 폴더에서 찾고, RW_CODEX_ACP_BIN · RW_GEMINI_BIN이 먼저다 (시험은 가짜 에이전트를 넣는다).
 * Codex는 앱의 연결부(설치 파일로 깐 앱은 앱 안 vendor/codex-acp, 저장소에서 도는 앱은 설정 폴더에 받은 것, codexAcp.ts)를
 * 앱의 node로 띄우고, 앱이 쓰는 codex(설정 › 에이전트 › 계정 Codex 「이 컴퓨터」 줄의 「ChatGPT로 연결」, codexCli.ts)를 CODEX_PATH로 넘긴다.
 * 그래서 어느 앱이든 「ChatGPT로 연결」 하나로 묻기와 대화가 같은 codex · 같은 로그인을 쓴다 (11/8 "장점만 취하자"). npm은 필요 없다.
 * Gemini는 설정 › 에이전트 › 계정의 API 키에 넣은 Gemini 키가 있으면 그 키로 띄운다 (12/12 사용자 "구독 로그인은 claude외에 대중적인 로그인으로도").
 * Gemini CLI 약관은 다른 앱이 Gemini CLI의 구글 로그인(OAuth)을 쓰는 것을 막으므로, 앱은 키를 권한다 (geminiKeyEnv).
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AgentKind, ChatAgents } from '@rw/core/contract/agentChats'
import { claudeEnv, claudeExecutable, claudeInstalled, pathDirs, withPath } from './ask.js'
import { claudeAccount, codexAccount } from './agentAccounts.js'
import { codexAcpJs } from './codexAcp.js'
import { codexBin, codexLoggedIn } from './codexCli.js'
import { readAiKeys } from './aiKey.js'
import { customAcp, isBuiltinAcp, isCustomId, readCustomAcp, type CustomAcp } from './acpCustom.js'
import { writeAtomic } from './fsutil.js'
import { homeBins } from './homeBins.js'
import { WorkbenchError } from './workbench.js'
import { t } from './i18n.js'

export interface AcpSpec {
  id: Exclude<AgentKind, 'claude-code'>
  name: string
  /** 실행 파일 이름 (PATH에서 찾는다, 사용자가 더한 것은 전체 경로도)과 덮어쓰는 환경 변수 (시험, 기본 제공만) */
  bin: string
  envBin?: string
  args: string[]
  /** 깔 때 쓸 명령 (설정 › 에이전트에 보인다, 사용자가 더한 것은 없음) */
  install?: string
  /** 사용자가 더한 에이전트 (acpCustom.ts) */
  custom?: true
  /** 로그인한 흔적 (홈 기준 파일 · 환경 변수) */
  loginFiles: string[]
  loginEnv: string[]
  /**
   * 대화를 열 때 고를 에이전트 쪽 모드 id 후보 (앞에서부터 있는 것 하나로 바꾼다). Codex: 연구 대화는 읽기 전용 샌드박스(쓰기 · 네트워크는
   * 허락을 묻고, 노트는 앱 MCP 도구로 고친다), 앱 고치기 대화는 작업 폴더 안 쓰기(새 연결부 workspace-write, 옛 연결부 auto).
   * Gemini는 여기서 정하지 않는다: 늘 묻는 기본 모드로 연다 (acpGuard.ts)
   */
  modeFor(o: { app: boolean; write: 'read' | 'notes' }): string[]
}

export const ACP_AGENTS: Record<'codex' | 'gemini', AcpSpec> = {
  codex: {
    id: 'codex', name: 'Codex', bin: 'codex-acp', envBin: 'RW_CODEX_ACP_BIN', args: [],
    install: 'npm i -g @agentclientprotocol/codex-acp',
    loginFiles: ['.codex/auth.json'], loginEnv: ['OPENAI_API_KEY', 'CODEX_API_KEY'],
    modeFor: ({ app, write }) => (app && write !== 'read' ? ['workspace-write', 'auto'] : ['read-only']),
  },
  gemini: {
    id: 'gemini', name: 'Gemini CLI', bin: 'gemini', envBin: 'RW_GEMINI_BIN', args: ['--acp'],
    install: 'npm i -g @google/gemini-cli',
    loginFiles: ['.gemini/oauth_creds.json'], loginEnv: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    modeFor: () => [],
  },
}

export const AGENT_NAME: Record<AgentKind, string> = { 'claude-code': 'Claude', codex: 'Codex', gemini: 'Gemini CLI' }

export const isAcp = (a: string | undefined): a is AcpSpec['id'] => a === 'codex' || a === 'gemini' || isCustomId(a)

/** 사용자가 더한 에이전트의 띄우는 방법: 로그인 흔적은 모르므로 「연결 확인」(agentAcp.ts acpProbe)으로 본다. 모드는 default(묻기)가 있으면 그것으로: Antigravity는 자동 모드로 시작할 수 있다 */
export const customSpec = (c: CustomAcp): AcpSpec => ({ id: c.id, name: c.name, bin: c.command, args: c.args, custom: true, ...(isBuiltinAcp(c.id) && { install: AGY_INSTALL }), loginFiles: [], loginEnv: [], modeFor: () => ['default'] })

/** 그 id의 ACP 에이전트 (기본 제공 · 사용자가 더한 것, 없으면 undefined) */
export function acpSpecOf(id: string | undefined, configDir?: string): AcpSpec | undefined {
  if (id === 'codex' || id === 'gemini') return ACP_AGENTS[id]
  const c = customAcp(configDir, id ?? '')
  return c && customSpec(c)
}

/** 실행 파일을 찾을 폴더: claudeEnv의 PATH와 흔한 npm 전역 폴더 */
function binDirs(home = os.homedir()): string[] {
  const extra = process.platform === 'win32'
    ? [...(process.env.APPDATA ? [path.join(process.env.APPDATA, 'npm')] : []), ...(process.env.LOCALAPPDATA ? [path.join(process.env.LOCALAPPDATA, 'pnpm')] : [])]
    : homeBins(home)
  return [...new Set([...pathDirs(claudeEnv()), ...extra])]
}

const executable = (p: string) => { try { fs.accessSync(p, fs.constants.X_OK); return fs.statSync(p).isFile() } catch { return false } }

/** 그 에이전트의 실행 파일 (없으면 undefined) */
export function acpBin(spec: AcpSpec): string | undefined {
  const own = spec.envBin && process.env[spec.envBin]
  if (own) return executable(own) ? own : undefined
  // 사용자가 더한 에이전트는 전체 경로(~/로 시작해도)를 그대로 쓴다
  if (spec.custom && /[\\/]/.test(spec.bin)) { const p = spec.bin.replace(/^~(?=[\\/])/, os.homedir()); return executable(p) ? p : undefined }
  const names = process.platform === 'win32' ? [`${spec.bin}.exe`, `${spec.bin}.cmd`] : [spec.bin]
  return binDirs().flatMap((d) => names.map((n) => path.join(d, n))).find(executable)
}

/** 이름으로 찾은 실행 파일 (에이전트를 까는 폴더까지 본다) */
export const foundBin = (bin: string): string | undefined =>
  binDirs().flatMap((d) => (process.platform === 'win32' ? [`${bin}.exe`, `${bin}.cmd`] : [bin]).map((n) => path.join(d, n))).find(executable)

/** 띄우는 방법: 윈도우의 npm 실행 파일(.cmd)은 셸을 거쳐야 뜬다. 인자는 정해 둔 것(--acp 등)뿐이고 경로는 따옴표로 감싼다 */
export function spawnTarget(bin: string): { file: string; shell: boolean } {
  return /\.cmd$/i.test(bin) ? { file: `"${bin}"`, shell: true } : { file: bin, shell: false }
}

/** Gemini CLI가 앱이 띄울 때만 읽는 시스템 설정 (사용자의 ~/.gemini/settings.json은 그대로 둔다) */
const GEMINI_SETTINGS = 'gemini-system-settings.json'

/**
 * 앱에 넣은 Gemini 키로 gemini를 띄우는 환경 (키가 없으면 undefined).
 * 시스템 설정 파일(GEMINI_CLI_SYSTEM_SETTINGS_PATH)이 사용자 설정보다 앞서므로, 터미널의 로그인 방식(구글 로그인 등)을 바꾸지 않고 이 프로세스만 키로 돈다.
 * ACP의 authenticate를 부르지 않는 까닭: Gemini CLI가 고른 방식을 사용자 설정에 적고, 방식이 바뀌면 터미널의 구글 로그인 파일을 지운다.
 * 키가 gemini가 돌리는 명령으로 새지 않게 환경 변수 가리기를 켜고 GEMINI_API_KEY를 막는다.
 */
export function geminiKeyEnv(configDir: string | undefined): Record<string, string> | undefined {
  const key = configDir ? readAiKeys(configDir).keys.gemini : undefined
  if (!configDir || !key) return undefined
  const file = path.join(configDir, GEMINI_SETTINGS)
  const settings = { security: { auth: { selectedType: 'gemini-api-key' }, environmentVariableRedaction: { enabled: true, blocked: ['GEMINI_API_KEY'] } } }
  const text = JSON.stringify(settings, null, 2) + '\n'
  try { if (fs.readFileSync(file, 'utf8') !== text) throw new Error('changed') } catch { fs.mkdirSync(configDir, { recursive: true }); writeAtomic(file, text) }
  return { GEMINI_API_KEY: key, GEMINI_CLI_SYSTEM_SETTINGS_PATH: file }
}

/**
 * Gemini CLI로 새 일을 시작할 수 있는가: Gemini API 키가 앱이나 환경 변수에 있을 때만 (12/30 사용자 결정, Google이 개인 계정의 Gemini CLI 로그인을 닫았다).
 * 키가 없어도 이미 있는 대화와 방 참가자는 그대로 잇는다
 */
export const geminiForNew = (configDir: string | undefined): boolean =>
  (!!configDir && !!readAiKeys(configDir).keys.gemini) || ACP_AGENTS.gemini.loginEnv.some((k) => !!process.env[k])

/** 키 없는 Gemini CLI의 새 대화는 열지 않는다 (12/30 검토): 전에 고른 것을 기억한 화면이나 옛 화면이 보내도. 클라우드 대화와 가짜 실행기(sample)는 이 컴퓨터의 키를 쓰지 않아 보지 않는다 */
export function keyForNew<T extends { agent?: string | undefined; cloud?: unknown }>(b: T, configDir: string | undefined, sample = false): T {
  if (b.agent === 'gemini' && !b.cloud && !sample && !geminiForNew(configDir)) throw new WorkbenchError(409, t('Gemini CLI로 새 대화를 열려면 Gemini API 키가 필요합니다. 설정 › 에이전트의 「API 키」에 넣거나 다른 에이전트를 고르세요.', 'A new Gemini CLI conversation needs a Gemini API key. Add it under Settings › Agents › API keys, or pick another agent.'))
  return b
}

/** Google의 Antigravity CLI를 까는 명령 (github.com/google-antigravity/antigravity-cli README) */
const AGY_INSTALL = process.platform === 'win32' ? 'irm https://antigravity.google/cli/install.ps1 | iex' : 'curl -fsSL https://antigravity.google/cli/install.sh | bash'

/** 에이전트를 띄우는 명령: 실행 파일 · 인자 · 셸 여부 · 더할 환경 */
export interface AcpCommand { file: string; args: string[]; shell: boolean; env?: Record<string, string>; bundled?: true }

/**
 * 그 에이전트를 띄우는 명령 (없으면 undefined). 차례: 환경 변수(시험) → 앱의 Codex 연결부 + 앱이 쓰는 codex → PATH의 실행 파일.
 * 연결부는 있는데 codex가 아직 없으면 undefined (설정 › 에이전트 › 계정에서 「ChatGPT로 연결」을 누르면 생긴다)
 */
export function acpCommand(spec: AcpSpec, configDir?: string): AcpCommand | undefined {
  if (spec.envBin && !process.env[spec.envBin] && spec.id === 'codex' && configDir) {
    const js = codexAcpJs(configDir)
    const codex = js && codexBin(configDir)
    if (js && codex) return { file: process.execPath, args: [js], shell: false, env: { CODEX_PATH: codex }, bundled: true }
  }
  const bin = acpBin(spec)
  const env = spec.id === 'gemini' ? geminiKeyEnv(configDir) : undefined
  return bin ? { ...spawnTarget(bin), args: spec.args, ...(env && { env }) } : undefined
}

/** 에이전트 프로세스의 환경: PATH에 npm 전역 폴더까지 (codex-acp · gemini가 node를 찾게). 값이 undefined면 그 변수를 뺀다 */
export function acpEnv(extra?: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return { ...withPath(claudeEnv(), binDirs()), ...extra }
}

function versionOf(cmd: { file: string; args?: string[]; shell: boolean }): string | undefined {
  const r = spawnSync(cmd.file, [...(cmd.args ?? []), '--version'], { env: acpEnv(), encoding: 'utf8', timeout: 5_000, shell: cmd.shell, windowsHide: true })
  const line = r.status === 0 ? (r.stdout || '').trim().split('\n')[0] : undefined
  return line ? line.slice(0, 60) : undefined
}

/**
 * 설정 › 에이전트와 모델 메뉴: 이 컴퓨터에서 맡길 수 있는 에이전트 (버전은 5초 안에 답할 때만).
 * Claude는 Agent SDK에 든 것(저장소에서 돌 때)이나 이 컴퓨터에 깐 claude가 있을 때만 installed (설치 파일로 깐 앱에는 없을 수 있다).
 * bundled = Codex를 앱이 맡는다(설정 폴더를 알 때): 깔 명령 대신 「ChatGPT로 연결」이 그 자리이고, 로그인은 묻기와 같은 codex로 본다
 * builtin = 더하지 않아도 있는 ACP 에이전트 (Antigravity). existingOnly = 새 일에는 권하지 않고 이미 있는 대화만 잇는다 (geminiForNew)
 * key = Gemini가 앱에 넣은 API 키로 돈다 (geminiKeyEnv). 키가 있으면 로그인한 것으로 본다
 */
export function agentsHere(home = os.homedir(), configDir?: string): ChatAgents['agents'] {
  const claude = claudeExecutable()
  const { email, plan } = claudeAccount(home)
  const out: ChatAgents['agents'] = [{ id: 'claude-code', name: AGENT_NAME['claude-code'], installed: claudeInstalled(), ...(claude && { version: versionOf(spawnTarget(claude)) }), ...(email && { email }), ...(plan && { plan }) }]
  for (const spec of Object.values(ACP_AGENTS)) {
    const cmd = acpCommand(spec, configDir)
    const own = spec.id === 'codex' && !!spec.envBin && !process.env[spec.envBin] && !!configDir
    const key = spec.id === 'gemini' && !!configDir && !!readAiKeys(configDir).keys.gemini
    const login = key || (own
      ? codexLoggedIn(configDir ? codexBin(configDir) : undefined)
      : spec.loginFiles.some((f) => fs.existsSync(path.join(home, f))) || spec.loginEnv.some((k) => !!process.env[k]))
    const version = cmd ? versionOf(cmd.bundled ? cmd : { ...cmd, args: [] }) : undefined
    // 앱이 맡는 Codex는 codex만 있으면 깔린 것: 연결부는 대화를 열 때 받는다 (codexAcp.ts의 ensureCodexAcp)
    out.push({ id: spec.id, name: spec.name, installed: !!cmd || (own && !!configDir && !!codexBin(configDir)), ...(version && { version }), login, ...(own ? { bundled: true } : !cmd && { install: spec.install }), ...(key && { key: true }), ...(spec.id === 'gemini' && !geminiForNew(configDir) && { existingOnly: true as const }), ...(spec.id === 'codex' && login && codexAccount(home)) })
  }
  // 사용자가 더한 에이전트 (12/14): 설치 = 실행 파일을 찾음, 로그인 = 마지막 「연결 확인」이 세션을 열었는가 (확인 전과, 로그인 말고 다른 까닭으로 실패했을 때는 모름)
  for (const c of readCustomAcp(configDir)) {
    const cmd = acpCommand(customSpec(c), configDir)
    const version = cmd ? versionOf({ ...cmd, args: [] }) : undefined
    out.push({ id: c.id, name: c.name, installed: !!cmd, ...(version && { version }), ...(c.checked && { ...(c.checked.state !== 'error' && { login: c.checked.state === 'ok' }), checked: c.checked }), custom: true, ...(isBuiltinAcp(c.id) && { builtin: true as const, ...(!cmd && { install: AGY_INSTALL }) }), command: [c.command, ...c.args].join(' ') })
  }
  // 기본 제공을 먼저, Gemini CLI는 선택이라 그 뒤에
  const rank = (a: (typeof out)[number]) => (a.id === 'gemini' ? 1 : a.custom && !a.builtin ? 2 : 0)
  return out.sort((a, b) => rank(a) - rank(b))
}
