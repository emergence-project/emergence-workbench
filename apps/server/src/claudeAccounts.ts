/**
 * Claude 계정 여럿 (11/16 사용자 "pro 계정을 주로 답변용으로" · "로그인 정보를 담아두고 쉽게 로그인 · 계정 전환").
 *
 * - 「이 컴퓨터」 = 이 컴퓨터의 Claude Code에 로그인한 계정 (터미널의 claude와 같다). 건드리지 않는다.
 * - 기본 계정(base, 11/16 사용자 "기본으로 설정하는 계정은 별도 설정"): 고르지 않은 대화 종류와 그 밖의 Claude 일(claudeEnv)이 쓴다. 처음엔 이 컴퓨터.
 * - 더한 계정은 설정 폴더의 claude-accounts/<id>/를 CLAUDE_CONFIG_DIR로 쓴다. Claude Code가 그 폴더(맥은 키체인, 폴더마다 따로)에
 *   로그인 정보를 두고 스스로 갱신하므로, 계정마다 한 번만 로그인한다. 앱은 비밀번호 · 토큰을 읽거나 저장하지 않는다.
 * - 로그인: `claude auth login`을 그 폴더로 띄운다. 브라우저가 열리고, 맥에서 저절로 끝나지 않으면 브라우저가 준 코드를 화면에 붙여 넣는다(그대로 넘긴다).
 * - 모든 대화가 기본 계정 하나를 쓴다(12/26, 명세 138). 중앙만 따로 고를 수 있다(명세 137 「중앙이 쓸 계정」). 대화마다 바꿀 수도 있다(agentChats settings).
 *   12/1에 종류마다 고른 옛 계정은 settleKinds가 한 번 합친다. 기본 계정이 돈이 들 수 있으면 사용자가 고를 때까지 옛 계정을 그대로 쓴다.
 *   대화가 돌 계정은 한 규칙(accountOf, 12/1): 그 대화에서 직접 고른 계정 → 기본 계정(중앙은 고른 계정) → 이 컴퓨터. 고르지 않은 열린 대화는 기본 계정을 바꾸면
 *   다음 차례부터 따라간다(만들 때 복사해 굳히지 않는다). 계정이 바뀌면 그 대화의 세션 파일을 새 계정 폴더로 옮겨 적어 앞 내용을 이어 간다(moveSession).
 * - 한도가 차면 「이어서 할 계정」(nextAccounts.ts, 사용자가 정한 차례)의 다음 계정이 잇고, 없으면 풀릴 때 이어 간다 (명세 137, agentNextChats.ts).
 * - Codex도 같은 방식 (11/20 시안 4절): codex-accounts/<id>/를 CODEX_HOME으로, 로그인은 `codex login`(브라우저에서 끝남, 코드 없음).
 *   대화를 다른 계정으로 옮기면 그 세션의 rollout 파일을 새 폴더로 복사한다. 처음 더할 때 이 컴퓨터의 config.toml(모델 등 설정)을 복사해 둔다.
 * - 계정 줄마다 5시간 · 이번 주 한도 (agentLimits.ts): 그 에이전트가 남긴 마지막 사용 정보. 못 읽으면 없음.
 * - 콘솔 계정 (11/30 API 키 1단계, 사용자 선택 (라)): 더할 때 「콘솔 (API 사용량 청구)」을 고르면 `claude auth login --console`로 로그인한다.
 *   키는 로그인이 만들고 Claude Code가 그 폴더(맥은 키체인)에 두므로 앱은 키를 받거나 저장하지 않는다. 5시간 · 주간 한도가 없어서
 *   대신 이번 달 추정 지출(agentSpend.ts)과 사용자가 적은 월 한도(달러)를 보인다. 구독 조직으로 로그인됐는지는 billing으로 알린다.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { accountKindOf, convKindOf, kindVia, type KindChat } from '@rw/core'
import { ACCOUNT_ROLES, DEFAULT_ACCOUNT, KIND_ACCOUNT, type AccountRole, type ClaudeAccountRow, type ClaudeAccounts as State } from '@rw/core/contract/claudeAccounts'
import { runLogout } from './accountLogout.js'
import { moveCodexSession, moveSession } from './accountSessions.js'
import { claudeAccount, claudePaid, codexAccount, codexPaid, type Account } from './agentAccounts.js'
import type { UsageRow } from '@rw/core/contract/agentChats'
import { claudeExtra, claudeExtraAt, claudeLimits, codexCredits, codexLimits, GO_FRESH_MS, saveClaudeLimits, type Limits } from './agentLimits.js'
import { claudeSpend } from './agentSpend.js'
import { claudeEnv, claudeExecutable, setClaudeBaseDir } from './ask.js'
import { stopChild } from './childStop.js'
import { setLoginBook } from './claudeLogin.js'
import { codexBin, forgetCodexLogin } from './codexCli.js'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { deviceAuthOf, loginUrl, plain } from './loginOutput.js'
import { WorkbenchError } from './workbench.js'

/** type console = 콘솔 계정(API 사용량 청구), limit = 사용자가 적은 월 한도(달러, 콘솔 계정만), expired = Claude 로그인이 만료됨 (12/22: 계정 폴더에 이메일이 남아 로그인된 것처럼 보인다) */
interface SavedAccount { id: string; name: string; type?: 'console'; limit?: number; expired?: true }
/** own = 기기 기본 로그인에 붙인 이름 (12/26). 그 이메일로 로그인한 동안만 쓴다: 다른 계정으로 바꾸면 옛 이름이 새 계정에 붙지 않게 */
interface Saved { accounts: SavedAccount[]; roles: Partial<Record<AccountRole, string>>; base?: string; kinds?: (typeof MERGES)[number]; own?: { name: string; email: string } }
/** 옛 계정(roles, 중앙 빼고)을 합친 상태. held = 기본 계정에 돈이 들 수 있어 옛 계정 그대로, moved = 앱이 합침, chosen = 사용자가 고름. 없으면 합칠 것 없음 */
const MERGES = ['held', 'moved', 'chosen'] as const

/** 로그인 명령에 쓸 claude: 이 컴퓨터에 깐 것, 없으면 Agent SDK에 든 것 */
export function claudeCli(resolve: (id: string) => string = createRequire(import.meta.url).resolve): string | undefined {
  const own = claudeExecutable(resolve)
  if (own) return own
  try {
    const pkg = resolve(`@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/package.json`)
    const bin = path.join(path.dirname(pkg), process.platform === 'win32' ? 'claude.exe' : 'claude')
    return fs.existsSync(bin) ? bin : undefined
  } catch { return undefined }
}

/** 기본 계정의 설정 폴더 (세션 파일이 있는 곳) */
export const defaultClaudeDir = (home = os.homedir()) => process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude')

/** 에이전트마다 다른 것: 저장 파일 · 계정 폴더 · 환경 변수 · 계정 읽기 · 로그인 명령 · 세션 옮기기 · 한도 */
export type AccountKind = 'claude' | 'codex'
interface KindSpec {
  name: string; file: string; folder: string; envVar: 'CLAUDE_CONFIG_DIR' | 'CODEX_HOME'
  defaultDir(home?: string): string
  read(home: string, dir: string | undefined): Account
  /** 로그인 명령. console = 콘솔 계정 */
  login(isConsole: boolean): string[]; logout: string[]
  move(from: string, to: string, sessionId: string): boolean
  limits(dir: string): Limits | undefined
}
const codexDefaultDir = (home = os.homedir()) => process.env.CODEX_HOME || path.join(home, '.codex')
const KINDS: Record<AccountKind, KindSpec> = {
  claude: { name: 'Claude Code', file: 'claude-accounts.json', folder: 'claude-accounts', envVar: 'CLAUDE_CONFIG_DIR', defaultDir: (h) => defaultClaudeDir(h), read: (h, d) => claudeAccount(h, d), login: (isConsole) => ['auth', 'login', isConsole ? '--console' : '--claudeai'], logout: ['auth', 'logout'], move: moveSession, limits: claudeLimits },
  codex: { name: 'Codex', file: 'codex-accounts.json', folder: 'codex-accounts', envVar: 'CODEX_HOME', defaultDir: codexDefaultDir, read: (h, d) => codexAccount(h, d ?? codexDefaultDir(h)), login: () => ['login'], logout: ['logout'], move: moveCodexSession, limits: codexLimits },
}

export class ClaudeAccounts {
  private signing = new Map<string, { proc: ChildProcess; url?: string; userCode?: string; error?: string }>()
  readonly kind: AccountKind
  private spec: KindSpec
  constructor(private configDir: string, private opts: { cli?: () => string | undefined; home?: string; global?: boolean; kind?: AccountKind } = {}) {
    this.kind = opts.kind ?? 'claude'
    this.spec = KINDS[this.kind]
    // 그 밖의 Claude 일(제목 짓기 · 묻기 등)도 기본 계정으로 (claudeEnv)
    if (opts.global && this.kind === 'claude') { setClaudeBaseDir(() => this.dirOf(this.read().base)); setLoginBook(this) }
  }

  private get file() { return path.join(this.configDir, this.spec.file) }
  private read(): Saved {
    let v: unknown
    try { v = JSON.parse(fs.readFileSync(this.file, 'utf8')) } catch { return { accounts: [], roles: {} } }
    const o = v && typeof v === 'object' ? Object.fromEntries(Object.entries(v)) : {}
    const accounts = (Array.isArray(o.accounts) ? o.accounts : []).flatMap((a: unknown) => {
      const x = a && typeof a === 'object' ? Object.fromEntries(Object.entries(a)) : {}
      if (typeof x.id !== 'string' || !/^a[0-9a-f]{6}$/.test(x.id) || typeof x.name !== 'string') return []
      const isConsole = x.type === 'console'
      const limit = isConsole && typeof x.limit === 'number' && Number.isFinite(x.limit) && x.limit > 0 ? x.limit : undefined
      return [{ id: x.id, name: x.name, ...(isConsole && { type: 'console' as const }), ...(limit !== undefined && { limit }), ...(x.expired === true && { expired: true as const }) }]
    })
    const r = o.roles && typeof o.roles === 'object' ? Object.fromEntries(Object.entries(o.roles)) : {}
    const roles: Saved['roles'] = {}
    for (const k of ACCOUNT_ROLES) if (typeof r[k] === 'string') roles[k] = r[k]
    const kinds = MERGES.find((x) => x === o.kinds)
    const w = o.own && typeof o.own === 'object' ? Object.fromEntries(Object.entries(o.own)) : {}
    const own = typeof w.name === 'string' && w.name && typeof w.email === 'string' ? { name: w.name, email: w.email } : undefined
    return { accounts, roles, ...(typeof o.base === 'string' && { base: o.base }), ...(kinds && { kinds }), ...(own && { own }) }
  }
  private save(v: Saved) {
    fs.mkdirSync(this.configDir, { recursive: true })
    writeAtomic(this.file, `${JSON.stringify(v, null, 2)}\n`)
  }
  private cli() { return this.opts.cli ? this.opts.cli() : this.kind === 'codex' ? codexBin(this.configDir) : claudeCli() }
  private get home() { return this.opts.home ?? os.homedir() }

  /** 더한 계정의 폴더 (기본 계정 · 모르는 id면 undefined) */
  dirOf(id: string | undefined): string | undefined {
    if (!id || id === DEFAULT_ACCOUNT || !this.read().accounts.some((a) => a.id === id)) return undefined
    return path.join(this.configDir, this.spec.folder, id)
  }

  /** 쓴 만큼 돈을 낼 수 있어 일을 저절로 넘기지 않는 계정이면 그 이유 (명세 137). 모르는 계정이면 확인하지 못한 것으로. within = 추가 사용량 · 크레딧의 답을 믿는 시간 (agentAccounts.ts claudePaid · codexPaid). extra = 추가 사용량이 이렇다면 (Claude) */
  paid(id: string, within?: number, extra?: 'off'): string | undefined {
    const dir = this.dirOf(id)
    if (id !== DEFAULT_ACCOUNT && !dir) return t('없는 계정입니다', 'No such account')
    const home = dir ?? this.spec.defaultDir(this.opts.home)
    if (this.kind === 'claude') return this.read().accounts.find((a) => a.id === id)?.type === 'console' ? t('쓴 만큼 돈을 내는 콘솔 계정입니다', 'This is a Console account billed by usage') : claudePaid({ home: this.home, ...(dir && { dir }), extra: extra ?? claudeExtra(home, within) })
    return codexPaid(home, { credits: codexCredits(home, within) })
  }
  private homeOf(id: string): string { return this.dirOf(id) ?? this.spec.defaultDir(this.opts.home) }
  /** 앞에 읽지 못해 미뤄 두었어도 다음 refreshLimits에서 바로 읽는다 */
  askSoon(id: string): void { this.nextTry.delete(id) }
  /** 추가 사용량(Codex는 크레딧)의 답이 within보다 오래됐거나 묻지 않았나 */
  extraStale(id: string, within?: number): boolean { const home = this.homeOf(id); return (this.kind === 'claude' ? claudeExtra(home, within) : codexCredits(home, within)) === undefined }
  /** 두 창을 다 본 사용량을 마지막으로 읽은 때 (ms). 대화 중의 rate_limit_event는 한 창씩만 오므로 Claude는 물어본 때로 본다 */
  readAt(id: string): number { const home = this.homeOf(id); return (this.kind === 'claude' ? claudeExtraAt(home) : Date.parse(codexLimits(home)?.at ?? '')) || 0 }

  /** 더한 계정의 만료 표시를 적거나 지운다. 바뀔 때만 파일을 쓴다. 기기 기본 로그인 · 모르는 폴더면 undefined */
  private mark(dir: string | undefined, expired: boolean): string | undefined {
    if (!dir) return undefined
    const v = this.read()
    const a = v.accounts.find((x) => path.resolve(this.configDir, this.spec.folder, x.id) === path.resolve(dir))
    if (a && !!a.expired !== expired) {
      if (expired) a.expired = true
      else delete a.expired
      this.save(v)
    }
    return a?.name
  }
  /** Claude가 로그인 만료로 답하지 못했다 (claudeLogin.ts): 그 줄에 「로그인」이 보이게 적고 계정 이름을 준다 */
  expired(dir: string | undefined): string | undefined { return this.mark(dir, true) }
  /** 그 계정으로 Claude가 답했다: 만료 표시를 지운다 */
  works(dir: string | undefined): void { this.mark(dir, false) }

  /**
   * 에이전트 프로세스에 더할 환경. 이 컴퓨터 계정인데 기본 계정이 다른 계정이면 claudeEnv가 넣은 그 계정의 폴더를 되돌린다:
   * Claude는 폴더를 못 박지 않고 빈 값으로 알리고(usageEnv, 받는 쪽 envFor가 변수를 뺀다), Codex는 이 컴퓨터 폴더로 못 박는다
   */
  env(id: string | undefined): Record<string, string> {
    const dir = this.dirOf(id)
    if (dir) return { [this.spec.envVar]: dir }
    if (!this.base()) return {}
    return this.kind === 'claude' ? this.usageEnv(DEFAULT_ACCOUNT) : { [this.spec.envVar]: this.spec.defaultDir(this.opts.home) }
  }

  /** 기본 계정 (이 컴퓨터면 undefined). 고른 계정이 지워졌으면 이 컴퓨터 */
  base(): string | undefined {
    const id = this.read().base
    return this.dirOf(id) ? id : undefined
  }

  /**
   * 그 대화 종류가 쓸 계정 id (이 컴퓨터면 undefined): 기본 계정. 중앙은 고른 계정이 있으면 그것.
   * 아직 합치지 않았으면(held, 표시 없음) 12/1의 규칙: 종류의 계정 → via(하위는 맡은 일, 기록은 프로젝트 대화)의 계정 → 기본 계정. 지워진 계정이면 이 컴퓨터
   */
  forRole(role: AccountRole, via?: AccountRole): string | undefined {
    const v = this.read(), merged = role !== 'central' && this.merged(v)
    const id = merged ? v.base : v.roles[role] ?? (via && v.roles[via]) ?? v.base
    return this.dirOf(id) ? id : undefined
  }

  /** 모든 종류가 기본 계정을 쓰나. 저절로 합친 것(moved)은 기본 계정에 돈이 들 수 있게 되면 전에 고른 계정으로 돌아간다 (답이 오래된 것만으로는 아니다) */
  private merged(v: Saved): boolean { return v.kinds === 'chosen' || (v.kinds === 'moved' && !this.paid(this.base() ?? DEFAULT_ACCOUNT, Infinity)) }
  /** 종류마다 고른 옛 계정 가운데 기본 계정과 다른 것 (중앙은 빼고) */
  private oldPicks(v: Saved): Partial<Record<AccountRole, string>> {
    const at = (id: string | undefined) => (this.dirOf(id) ? id : undefined) ?? DEFAULT_ACCOUNT, base = at(v.base)
    return Object.fromEntries(ACCOUNT_ROLES.flatMap((r) => r !== 'central' && v.roles[r] !== undefined && at(v.roles[r]) !== base ? [[r, at(v.roles[r])]] : []))
  }
  /** 종류마다 고른 옛 계정을 기본 하나로 합친다 (12/26 사용자 결정). 서버를 켤 때 한 번. 기본 계정에 돈이 들 수 있거나 확인하지 못했으면 사용자가 고를 때까지 그대로 둔다. 옛 값은 파일에 남긴다 */
  settleKinds(): void {
    const v = this.read()
    if (v.kinds || !Object.keys(this.oldPicks(v)).length) return
    v.kinds = this.paid(this.base() ?? DEFAULT_ACCOUNT) ? 'held' : 'moved'
    this.save(v)
  }

  /** 대화의 계정을 바꿀 때: 세션 파일을 새 계정 폴더로 복사한다. false면 앞 세션을 잇지 못함 */
  carry(from: string | undefined, to: string | undefined, sessionId: string): boolean {
    const dir = (id: string | undefined) => this.dirOf(id) ?? this.spec.defaultDir(this.opts.home)
    return this.spec.move(dir(from), dir(to), sessionId)
  }

  state(): State {
    const v = this.read(), merged = this.merged(v), picks = v.kinds === 'held' || v.kinds === 'moved' ? this.oldPicks(v) : {}
    const row = (id: string, name: string, dir: string | undefined, saved?: SavedAccount): ClaudeAccountRow => {
      const a = this.spec.read(this.home, dir)
      const s = this.signing.get(id)
      const home = dir ?? this.spec.defaultDir(this.opts.home)
      // 콘솔 계정은 5시간 · 주간 한도가 없다: 대신 이번 달 추정 지출과 적은 월 한도
      // 로그인이 콘솔이면 콘솔. 콘솔로 더했어도 구독으로 로그인됐으면 구독으로 본다(줄은 어긋남을 알리고, 대화는 「API로 청구됨」이 아님)
      const isConsole = this.kind === 'claude' && (a.billing === 'console' || (saved?.type === 'console' && a.billing !== 'subscription'))
      const limits = a.email && !isConsole ? this.spec.limits(home) : undefined
      const spend = isConsole ? { ...claudeSpend(home), ...(saved?.limit !== undefined && { limit: saved.limit }) } : undefined
      const cost = a.email || isConsole ? this.paid(id) : undefined
      const own = id === DEFAULT_ACCOUNT && a.email && v.own?.email === a.email ? v.own.name : undefined
      return { id, name: own ?? name, ...(own && { named: true as const }), ...a, ...(cost && { cost }), login: !!a.email && !saved?.expired, ...(saved?.type && { type: saved.type }), ...(limits && { limits }), ...(spend && { spend }), ...(s && { signing: { ...(s.url && { url: s.url }), ...(s.userCode && { userCode: s.userCode }), ...(s.error && { error: s.error }) } }) }
    }
    return {
      kind: this.kind,
      accounts: [row(DEFAULT_ACCOUNT, t('이 컴퓨터', 'This computer'), undefined), ...v.accounts.map((a) => row(a.id, a.name, this.dirOf(a.id), a))],
      base: this.base() ?? DEFAULT_ACCOUNT,
      roles: Object.fromEntries(ACCOUNT_ROLES.map((r) => [r, this.forRole(r, r === 'record' ? 'project' : undefined) ?? DEFAULT_ACCOUNT])),
      unset: ACCOUNT_ROLES.filter((r) => v.roles[r] === undefined || (merged && r !== 'central')),
      ...(Object.keys(picks).length && { old: { held: !merged, roles: picks } }),
      cli: !!this.cli(),
    }
  }

  /**
   * 사용량을 물을 때와 「이 컴퓨터」 Claude 대화를 띄울 때(env) 넘길 환경. 더한 계정은 그 폴더를 CLAUDE_CONFIG_DIR로 못 박는다.
   * 「이 컴퓨터」는 못 박지 않는다 (12/1 맥에서 확인: 이 컴퓨터 줄의 한도만 채워지지 않았다). CLAUDE_CONFIG_DIR을 기본 폴더(~/.claude)로 적어 주면
   * Claude Code는 설정 파일을 ~/.claude.json이 아니라 ~/.claude/.claude.json에서, 로그인을 다른 키체인 항목에서 찾아 「로그인 안 함」이 되고 한도가 오지 않는다.
   * 빈 값 = 이 서버가 받은 환경 그대로 (기본 계정을 다른 계정으로 골라 claudeEnv가 그 폴더를 넣었어도 뺀다, agentRunner.ts envFor)
   */
  private usageEnv(id: string): Record<string, string> {
    return { [this.spec.envVar]: this.dirOf(id) ?? process.env[this.spec.envVar] ?? '' }
  }

  /**
   * /usage (11/30): 로그인한 계정마다 Claude Code나 Codex(12/28)에 사용량을 물어(read, 계정 폴더를 못 박은 환경) 적어 두고, 계정 줄을 돌려준다.
   * read가 없거나 못 읽은 계정은 적어 둔 값 그대로. here = 이 대화의 계정 id
   */
  async usage(read: ((env: Record<string, string>) => Promise<Limits | undefined>) | undefined, here: string): Promise<UsageRow[]> {
    if (read) {
      await Promise.all(this.state().accounts.filter((a) => a.login).map(async (a) => {
        const dir = this.dirOf(a.id) ?? this.spec.defaultDir(this.opts.home)
        const got = await read(this.usageEnv(a.id)).catch(() => undefined)
        if (got) saveClaudeLimits(dir, got)
      }))
    }
    const s = this.state()
    return s.accounts.map((a) => ({ name: a.name, ...(a.plan && { plan: a.plan }), roles: ACCOUNT_ROLES.filter((r) => s.roles[r] === a.id), ...(a.id === here && { here: true }), ...(a.limits && { limits: a.limits }) }))
  }

  private refreshing?: Promise<void>
  /** 앱을 닫는 중: 뒤에서 채우기를 새로 시작하지 않고, 도는 차례는 다음 계정으로 넘어가지 않는다 (stopAll) */
  private closing = false
  /** 계정마다 다음에 물어도 되는 때와 그때의 기다림 (못 받으면 기다림을 두 배로, 6시간까지) */
  private nextTry = new Map<string, { at: number; wait: number; /** 잇달아 못 받은 수 */ fails: number }>()
  /**
   * 한도가 비었거나 every보다 오래된 로그인한 계정만 뒤에서 채운다: Claude는 /usage 자료로, Codex는 app-server에 물어(codexUsage.ts, 명세 137) (11/30 피드백 「계정」: 계정 목록이 비어 있었다).
   * 대화 중의 rate_limit_event는 값이 바뀔 때 한 창씩, 비율(utilization)은 한도 가까이에서만 실어 와서, 한도에서 먼 계정은 /usage를 치기 전까지 늘 비었다.
   * 기다리지 않는다. 묻기마다 Claude Code를 잠깐 띄우므로(토큰은 쓰지 않음) 한 차례 안에서도 계정을 하나씩 차례로 묻고, 두 차례가 겹치지 않는다(검토 「한 번에 하나」).
   * read가 던지거나(SDK의 실험판 물음이 없어지거나 이름이 바뀜) 아무것도 돌려주지 않으면 한도는 그대로 두고, 그 계정은 every부터 두 배씩 6시간까지 쉬었다 다시 묻는다.
   * 하나라도 채우면 filled를 부른다 (화면에 알림). true = 물음을 시작함
   * only = 지금 필요한 계정만 (맡긴 명세, agentEntrust.ts): 다른 곳에서 미뤄 둔 때를 기다리지 않는다. 잇달아 두 번 못 받은 계정은 그대로 쉰다
   */
  refreshLimits(read: ((env: Record<string, string>) => Promise<Limits | undefined>) | undefined, filled?: () => void, every = 30 * 60_000, now = () => Date.now(), only?: readonly string[]): boolean {
    if (!read || this.refreshing || this.closing) return false
    const t0 = now()
    // 대화 중의 rate_limit_event는 사용량만 새로 적는다: 추가 사용량의 답도 every보다 오래됐으면 묻는다 (명세 137)
    const old = (at: number | undefined) => at === undefined || t0 - at > every
    const due = this.state().accounts.filter((a) => a.login && !a.spend && (!a.limits || old(Date.parse(a.limits.at)) || old(claudeExtraAt(this.homeOf(a.id)))) && (!only || only.includes(a.id)) && (((x) => !x || x.at <= t0 || !!only && x.fails < 2)(this.nextTry.get(a.id))))
    if (!due.length) return false
    const one = async (id: string): Promise<boolean> => {
      const dir = this.homeOf(id)
      let got: Limits | undefined
      try { got = await read(this.usageEnv(id)) } catch { got = undefined }
      if (this.closing) return false
      const prev = this.nextTry.get(id)
      if (got) {
        try { saveClaudeLimits(dir, got) } catch { got = undefined }
      }
      if (got) { this.nextTry.set(id, { at: now() + every, wait: every, fails: 0 }); return true }
      const wait = prev?.fails ? Math.min(prev.wait * 2, 6 * 60 * 60_000) : every
      this.nextTry.set(id, { at: now() + wait, wait, fails: (prev?.fails ?? 0) + 1 })
      return false
    }
    this.refreshing = (async () => {
      let any = false
      for (const a of due) {
        if (this.closing) break
        if (await one(a.id)) any = true
      }
      if (any && !this.closing) filled?.()
    })().catch(() => undefined).finally(() => { this.refreshing = undefined })
    return true
  }

  /**
   * 계정을 더하고 로그인을 시작한다. 쓸 곳은 저절로 정하지 않는다 (12/25 사용자 「돈 드는 계정은 사용자만 바꾸게하자」): 로그인하기 전에는 구독인지, 추가 사용량이 꺼져 있는지 알 수 없다.
   * type console = 콘솔 계정(Claude만, `claude auth login --console`), limit = 월 한도(달러)
   */
  add(name: string, type: 'subscription' | 'console' = 'subscription', limit?: number, remote = false): State {
    if (!this.cli()) throw new WorkbenchError(409, t(`이 컴퓨터에 ${this.spec.name}가 없어 계정을 더하지 못합니다`, `${this.spec.name} is not on this computer, so an account cannot be added`))
    const v = this.read()
    const id = `a${crypto.randomBytes(3).toString('hex')}`
    const isConsole = type === 'console' && this.kind === 'claude'
    v.accounts.push({ id, name: name.trim(), ...(isConsole && { type: 'console' as const }), ...(isConsole && limit !== undefined && { limit }) })
    this.save(v)
    // Codex: 이 컴퓨터의 설정(모델 · 생각 깊이 등)을 새 계정 폴더에도 (로그인 정보 auth.json은 복사하지 않는다)
    const toml = path.join(this.spec.defaultDir(this.opts.home), 'config.toml')
    if (this.kind === 'codex' && fs.existsSync(toml)) { fs.mkdirSync(this.dirOf(id)!, { recursive: true }); fs.copyFileSync(toml, path.join(this.dirOf(id)!, 'config.toml')) }
    return this.login(id, remote)
  }

  /**
   * 그 계정 폴더로 `claude auth login`을 띄운다 (브라우저가 열린다). 기본 계정은 터미널에서.
   * remote = 다른 기기 화면에서 건 로그인 (12/2): Codex는 이 컴퓨터의 주소(localhost)로 돌아오는 브라우저 로그인 대신
   * 어디서든 되는 기기 코드 로그인(--device-auth)을 쓴다. Claude는 같은 명령이고, 그 화면이 주소로 로그인한 뒤 코드를 넘긴다
   */
  login(id: string, remote = false): State {
    const dir = this.dirOf(id)
    if (!dir) throw new WorkbenchError(400, this.kind === 'codex' ? t('기본 계정은 「이 컴퓨터」 줄의 「다른 계정으로」에서 바꿉니다', 'Switch the default account with "Switch account" in the "This computer" row') : t('기본 계정은 터미널에서 claude → /login으로 바꿉니다', 'Switch the default account with claude → /login in the terminal'))
    const cli = this.cli()
    if (!cli) throw new WorkbenchError(409, t(`이 컴퓨터에 ${this.spec.name}가 없습니다`, `${this.spec.name} is not on this computer`))
    const prev = this.signing.get(id)
    if (prev) stopChild(prev.proc)
    fs.mkdirSync(dir, { recursive: true })
    const isConsole = this.read().accounts.find((a) => a.id === id)?.type === 'console'
    const args = remote && this.kind === 'codex' ? ['login', '--device-auth'] : this.spec.login(isConsole)
    const proc = spawn(cli, args, { env: { ...claudeEnv(), [this.spec.envVar]: dir }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    const s: { proc: ChildProcess; url?: string; userCode?: string; error?: string } = { proc }
    this.signing.set(id, s)
    let out = ''
    const take = (b: Buffer) => {
      out += b.toString()
      if (args.includes('--device-auth')) { const d = deviceAuthOf(out); s.url = d.url ?? s.url; s.userCode = d.userCode ?? s.userCode } else s.url ??= loginUrl(out)
    }
    proc.stdout?.on('data', take)
    proc.stderr?.on('data', take)
    proc.on('error', (e) => { s.error = e.message })
    proc.on('close', (code) => {
      if (this.signing.get(id) !== s) return
      if (code === 0) this.works(dir)
      // 만료된 계정은 이메일이 남아 있어 그것으로는 로그인됐는지 모른다
      if (code === 0 || (this.spec.read(this.home, dir).email && !this.read().accounts.find((a) => a.id === id)?.expired)) this.signing.delete(id)
      // 앱이 먼저 적은 까닭(10분 지남 · 실행 실패)은 CLI의 마지막 줄로 덮지 않는다
      else s.error ??= plain(out).trim().split('\n').at(-1)?.slice(0, 300) || t('로그인하지 못했습니다', 'Sign-in failed')
    })
    // 10분 안에 끝나지 않으면 닫는다
    setTimeout(() => { if (this.signing.get(id) === s && proc.exitCode === null) { stopChild(proc); s.error = t('10분 안에 로그인하지 않아 닫았습니다', 'Closed after 10 minutes without sign-in') } }, 10 * 60_000).unref()
    return this.state()
  }

  /** 로그인 중인 계정이 있나 (다른 기기 화면에서 건 로그인이면 서버에 더 자주 알린다) */
  signingNow(): boolean { return [...this.signing.values()].some((s) => s.proc.exitCode === null && !s.error) }

  /** 브라우저가 준 코드를 로그인 중인 claude에 넘긴다 */
  code(id: string, code: string): State {
    const s = this.signing.get(id)
    if (!s || s.proc.exitCode !== null || !s.proc.stdin) throw new WorkbenchError(409, t('로그인 중이 아닙니다. 「로그인」을 다시 누르세요', 'Not signing in. Press Sign in again'))
    s.proc.stdin.write(`${code.trim()}\n`)
    return this.state()
  }

  /** 계정 이름을 바꾼다 (12/26 피드백). 로그인 · 폴더 · 번호는 그대로. 기기 기본 로그인은 빈 이름이면 붙인 이름을 지운다 */
  rename(id: string, name: string): State {
    const v = this.read(), to = name.trim()
    if (id === DEFAULT_ACCOUNT) {
      const email = this.spec.read(this.home, undefined).email
      if (to && !email) throw new WorkbenchError(409, t('로그인한 뒤 이름을 붙일 수 있습니다', 'Sign in first, then name the account'))
      if (to && email) v.own = { name: to, email }
      else delete v.own
    } else {
      const a = v.accounts.find((x) => x.id === id)
      if (!a) throw new WorkbenchError(404, t('없는 계정입니다', 'No such account'))
      if (!to) throw new WorkbenchError(400, t('계정 이름을 적으세요', 'Enter an account name'))
      a.name = to
    }
    this.save(v)
    return this.state()
  }

  /**
   * 로그아웃만 한다 (12/26 피드백): 더한 계정은 줄 · 폴더 · 세션이 남아 다시 로그인할 수 있다. 기기 기본 로그인이면 터미널의 claude · codex도 로그아웃된다
   */
  async logout(id: string): Promise<State> {
    const dir = this.dirOf(id)
    if (id !== DEFAULT_ACCOUNT && !dir) throw new WorkbenchError(404, t('없는 계정입니다', 'No such account'))
    const cli = this.cli()
    if (!cli) throw new WorkbenchError(409, t(`이 컴퓨터에 ${this.spec.name}가 없습니다`, `${this.spec.name} is not on this computer`))
    const prev = this.signing.get(id)
    if (prev) stopChild(prev.proc)
    this.signing.delete(id)
    const failed = await runLogout(cli, this.spec.logout, this.spec.envVar, dir)
    if (this.kind === 'codex') forgetCodexLogin()
    // 명령이 끝났다고 믿지 않고 로그인이 정말 빠졌는지 본다
    if (failed || this.spec.read(this.home, dir).email) throw new WorkbenchError(502, t(`로그아웃하지 못했습니다${failed ? `: ${failed}` : ''}`, `Could not sign out${failed ? `: ${failed}` : ''}`))
    this.mark(dir, false)
    return this.state()
  }

  /** 콘솔 계정의 월 한도(달러)를 적는다. null = 지움 */
  setLimit(id: string, limit: number | null): State {
    const v = this.read()
    const a = v.accounts.find((x) => x.id === id)
    if (!a) throw new WorkbenchError(404, t('없는 계정입니다', 'No such account'))
    if (a.type !== 'console') throw new WorkbenchError(400, t('월 한도는 콘솔 계정에만 적습니다', 'Only Console accounts have a monthly limit'))
    if (limit === null) delete a.limit
    else a.limit = limit
    this.save(v)
    return this.state()
  }

  /**
   * 기본 계정(base) · 중앙이 쓸 계정을 고른다 (사용자만, routes/claudeAccounts.ts userOnly). 중앙은 고른 값을 그대로 적는다(이 컴퓨터도: 기본 계정을 따르지 않게).
   * 기본 계정을 고르면 중앙 밖의 모든 대화가 그 계정을 쓴다(돈이 들 수 있는 계정이어도 사용자의 선택). id kind = 중앙의 고른 것을 지워 기본 계정을 따름
   */
  setRole(role: 'central' | 'base', id: string): State {
    const v = this.read()
    if (id === KIND_ACCOUNT && role !== 'base') { delete v.roles[role]; this.save(v); return this.state() }
    if (id !== DEFAULT_ACCOUNT && !v.accounts.some((a) => a.id === id)) throw new WorkbenchError(404, t('없는 계정입니다', 'No such account'))
    if (role === 'base') {
      if (id === DEFAULT_ACCOUNT) delete v.base
      else v.base = id
      v.kinds = 'chosen'
    } else v.roles[role] = id
    this.save(v)
    return this.state()
  }

  /** 계정을 뺀다(화면에서는 accountRemove.ts를 거친다): 로그아웃하고 그 폴더를 지운다. 그 계정을 쓰던 대화 종류는 기본 계정으로, 기본 계정이었으면 이 컴퓨터로 */
  remove(id: string): State {
    const dir = this.dirOf(id)
    if (!dir) throw new WorkbenchError(400, t('기본 계정은 빼지 않습니다', 'The default account cannot be removed'))
    const prev = this.signing.get(id)
    if (prev) stopChild(prev.proc)
    this.signing.delete(id)
    const cli = this.cli()
    if (cli) spawnSync(cli, this.spec.logout, { env: { ...claudeEnv(), [this.spec.envVar]: dir }, timeout: 15_000, windowsHide: true })
    fs.rmSync(dir, { recursive: true, force: true })
    const v = this.read()
    v.accounts = v.accounts.filter((a) => a.id !== id)
    for (const r of ACCOUNT_ROLES) if (v.roles[r] === id) delete v.roles[r]
    if (v.base === id) delete v.base
    this.save(v)
    return this.state()
  }

  stopAll(): void {
    this.closing = true
    for (const s of this.signing.values()) stopChild(s.proc)
  }
}

/** 에이전트마다 계정 목록 (Claude · Codex). 대화의 에이전트로 고른다 */
export interface AccountBook { claude?: ClaudeAccounts; codex?: ClaudeAccounts }
const bookFor = (book: AccountBook | undefined, agent: string) => (agent === 'claude-code' ? book?.claude : agent === 'codex' ? book?.codex : undefined)
/**
 * 새 대화에서 고른 계정이 이 컴퓨터에 있나 (12/1): 없으면 전에는 조용히 대화 종류의 계정으로 돌았다(서버를 쓰는 맥에서 그 맥에만 있는 계정을 고른 때).
 * 계정이 없는 에이전트 · 이 컴퓨터(default) · 고르지 않음은 늘 있다
 */
export function knownAccount(book: AccountBook | undefined, agent: string, id: string | undefined): boolean {
  const accounts = bookFor(book, agent)
  return !accounts || !id || id === DEFAULT_ACCOUNT || !!accounts.dirOf(id)
}

/** 에이전트가 대화의 계정으로 지정했는데 쓴 만큼 돈을 낼 수 있거나 확인하지 못한 계정이면 그 이유 (12/25 사용자 「돈 드는 계정은 사용자만 바꾸게하자」). 「따름」은 따를 계정으로 본다 */
export function costlyPick(book: AccountBook | undefined, c: KindChat & { agent: string }, id: string | undefined): string | undefined {
  const accounts = bookFor(book, c.agent)
  return accounts && id ? accounts.paid((id === KIND_ACCOUNT ? kindAccount(accounts, c) : id) ?? DEFAULT_ACCOUNT, GO_FRESH_MS) : undefined
}

/** 대화의 에이전트 프로세스에 더할 환경 (계정 폴더) */
export const accountEnv = (book: AccountBook | undefined, c: { agent: string; account?: string }): Record<string, string> => bookFor(book, c.agent)?.env(c.account) ?? {}

/** 대화가 쓰는 계정의 이름 (설정 › 에이전트의 이름, 고르지 않았으면 「이 컴퓨터」). Claude · Codex 대화가 아니면 undefined */
export function accountNameOf(book: AccountBook | undefined, c: { agent: string; account?: string }): string | undefined {
  return bookFor(book, c.agent)?.state().accounts.find((a) => a.id === (c.account ?? DEFAULT_ACCOUNT))?.name
}

/** 대화의 종류 (대화 종류별 설정의 줄, 12/1부터 시작 권한 · 모델과 같은 판별 convKindOf): 중앙 > 피드백 처리 > 기록 > 하위 > 앱 고치기 > 프로젝트 */
export const roleOf = (c: KindChat): AccountRole => accountKindOf(convKindOf(c))
/** 그 대화의 종류 계정 (고르지 않은 하위 · 기록은 맡은 일 · 프로젝트 대화의 계정) */
const kindAccount = (accounts: ClaudeAccounts, c: KindChat): string | undefined => { const role = roleOf(c); return accounts.forRole(role, kindVia(role, c)) }

/** 계정 규칙이 보는 대화의 칸. account = 지금 도는(세션 파일이 있는) 계정, accountBy = 직접 골랐나 · 종류를 따르나 */
interface Runs extends KindChat { agent: string; account?: string; accountBy?: 'pick' | 'kind'; sessionId?: string; movedFrom?: MovedFrom }
/** 앱이 저절로 옮긴 것 (명세 137, moveAccount): id = 옮기기 전의 계정, to = 옮긴 계정, kind = 옮길 때 그 종류의 계정 */
export interface MovedFrom { id: string; to: string; kind: string }
/** 앱이 옮긴 계정에 그대로 있나: 옮긴 뒤로 종류의 계정도 이 대화의 계정도 바뀌지 않았고, 옮긴 계정이 남아 있다 */
const staysMoved = (accounts: ClaudeAccounts, c: Runs, kind: string | undefined): boolean =>
  !!c.movedFrom && c.movedFrom.to === (c.account ?? DEFAULT_ACCOUNT) && c.movedFrom.kind === (kind ?? DEFAULT_ACCOUNT) && (c.movedFrom.to === DEFAULT_ACCOUNT || !!accounts.dirOf(c.movedFrom.to))

/**
 * 대화가 돌 계정 — 한 규칙 (12/1 피드백 「대화 종류별 계정이 열린 대화에 적용되지 않음」):
 * 그 대화에서 직접 고른 계정 → 대화 종류별 계정(고르지 않은 종류는 기본 계정) → 이 컴퓨터. 직접 고른 계정이 지워졌으면 다음 단계로 내려간다.
 * 12/1 전에 만든 대화(accountBy 없음)는 계정이 비었거나 지금 그 종류의 계정과 같으면 종류를 따르는 것으로, 다르면 직접 고른 것으로 본다
 * (그때는 만들 때 종류의 계정을 복사해 굳혔다: 다른 계정을 저절로 바꾸지 않는다).
 * 종류를 따르는 대화를 앱이 한도 때문에 옮겼으면(movedFrom), 종류의 계정을 바꾸기 전까지 옮긴 계정에 둔다. Claude · Codex 대화가 아니면 undefined. id 없음 = 이 컴퓨터
 */
export function accountOf(book: AccountBook | undefined, c: Runs): { id?: string; by: 'pick' | 'kind' } | undefined {
  const accounts = bookFor(book, c.agent)
  if (!accounts) return undefined
  const kind = kindAccount(accounts, c)
  const now = c.account === DEFAULT_ACCOUNT ? undefined : c.account
  const by = c.accountBy ?? (now && now !== kind ? 'pick' : 'kind')
  if (by === 'pick' && (!now || accounts.dirOf(now))) return { ...(now && { id: now }), by }
  const id = by === 'kind' && staysMoved(accounts, c, kind) ? now : kind
  return { ...(id && { id }), by: 'kind' }
}

/**
 * 대화를 규칙(accountOf)에 맞춘다: 계정이 달라졌으면 세션 파일을 새 계정 폴더로 옮겨 잇고(못 옮기거나 옛 계정이 지워졌으면 새 세션), 적어 둔다.
 * 차례를 여는 때와 쉬는 대화에만 부른다(도는 차례의 계정은 바꾸지 않는다). true = 대화의 칸이 바뀜
 */
export function syncAccount(c: Runs, book: AccountBook | undefined): boolean {
  const accounts = bookFor(book, c.agent), want = accountOf(book, c)
  if (!accounts || !want) return false
  const from = c.account === DEFAULT_ACCOUNT ? undefined : c.account
  let changed = c.accountBy !== want.by || from !== c.account
  // 종류의 계정이 바뀌어 옮긴 것이 끝났다: 되돌려도 옛 표시로 옮긴 계정에 머물지 않게
  if (want.by === 'kind' && c.movedFrom && !staysMoved(accounts, c, kindAccount(accounts, c))) { delete c.movedFrom; changed = true }
  c.accountBy = want.by
  if (want.id !== from) {
    if (c.sessionId && !((!from || accounts.dirOf(from)) && accounts.carry(from, want.id, c.sessionId))) delete c.sessionId
    changed = true
  }
  if (want.id) c.account = want.id
  else delete c.account
  return changed
}

/** 새 대화의 계정: 만들 때 고른 것(이 컴퓨터도)은 직접 고른 것으로, 고르지 않았거나 없는 계정이면 대화 종류를 따른다 (Claude · Codex 대화만) */
export function startAccount(c: Runs, picked: string | undefined, book: AccountBook | undefined): void {
  const accounts = bookFor(book, c.agent)
  if (!accounts) return
  if (picked === DEFAULT_ACCOUNT || (picked && accounts.dirOf(picked))) { c.accountBy = 'pick'; if (picked !== DEFAULT_ACCOUNT) c.account = picked }
  syncAccount(c, book)
}

/**
 * 대화의 계정을 고른다 (id = 계정, default = 이 컴퓨터, kind = 직접 고른 것을 풀고 대화 종류를 따름).
 * 계정이 달라지면 일하는 중에는 막고, 세션을 새 계정 폴더로 옮긴다(못 옮기면 새 세션). 다음 차례에 새 계정으로 다시 연다(keyOf)
 */
export function switchAccount(c: Runs & { state: string }, id: string, book: AccountBook | undefined): void {
  const accounts = bookFor(book, c.agent)
  const by = id === KIND_ACCOUNT ? 'kind' : 'pick'
  const to = by === 'kind' ? accounts && kindAccount(accounts, c) : id !== DEFAULT_ACCOUNT && accounts?.dirOf(id) ? id : undefined
  if (by === 'pick' && id !== DEFAULT_ACCOUNT && !to) throw new WorkbenchError(404, t('없는 계정입니다', 'No such account'))
  if (!accounts) return
  const from = c.account === DEFAULT_ACCOUNT ? undefined : c.account
  if (to !== from && (c.state === 'running' || c.state === 'queued')) throw new WorkbenchError(409, t('일하는 중에는 계정을 바꾸지 않습니다. 이 차례가 끝난 뒤 바꾸세요', 'Not while working; switch after this turn ends'))
  if (to !== from && c.sessionId && !accounts.carry(from, to, c.sessionId)) delete c.sessionId
  c.accountBy = by
  delete c.movedFrom
  if (to) c.account = to
  else delete c.account
}

/** 앱이 한도 때문에 저절로 옮긴다 (명세 137): 직접 고른 것인지 종류를 따르는 것인지는 앞의 것을 남긴다. from = 돌아갈 수 있는 계정 (새 대화면 to) */
export function moveAccount(c: Runs & { state: string }, to: string, book: AccountBook | undefined, from = c.account ?? DEFAULT_ACCOUNT): void {
  const accounts = bookFor(book, c.agent), by = accountOf(book, c)?.by
  switchAccount(c, to, book)
  if (!accounts || !by) return
  c.accountBy = by
  c.movedFrom = { id: from, to, kind: kindAccount(accounts, c) ?? DEFAULT_ACCOUNT }
}
