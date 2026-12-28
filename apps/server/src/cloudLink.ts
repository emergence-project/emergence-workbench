/**
 * 클라우드와 이어지는 곳 (명세 154): 터미널에 넣을 명령을 만들고, 연 대화에 이어서 말하고, 돌아온 PR을 읽는다. 대화에 적는 일은 agentCloud.ts가 한다.
 * - Claude: 새 대화는 `claude --cloud "할 일"`로 연다. 이 명령은 사람이 쓰는 터미널에서만 되므로, 앱은 명령을 터미널에 넣기만 하고 Enter는 사용자가 누른다. 열린 대화의 주소는 cloudWatch.ts가 읽는다.
 * - 보낼 글은 길어서 앱 폴더의 파일에 두고 명령이 읽는다. 보냈거나 그만두면 지운다.
 * - 계정은 이 컴퓨터의 기본 로그인이다: 터미널의 claude와 이어 말하기가 같은 계정을 써야 한다.
 */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import type { CloudChoice, CloudKind, CloudSend } from '@rw/core/contract/agentCloud'
import { DEFAULT_ACCOUNT } from '@rw/core/contract/claudeAccounts'
import { claudeCli } from './claudeAccounts.js'
import { markCommand } from './cloudWatch.js'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { ciOf, type RepoGh } from './repoStatus.js'

const SESSION_ID = /^[\w-]{1,120}$/
const SAY_MS = 90_000
const Said = z.object({ ok: z.literal(true), session_id: z.string() })

/** 셸에 넣는 글 하나 (작은따옴표) */
const quoted = (s: string): string => `'${s.replaceAll('\'', '\'\\\'\'')}'`

/** 돌아온 PR 하나. failed = 떨어진 검사의 이름, sha = 합친 커밋 */
export interface CloudPr { number: number; url: string; body: string; /** 마지막 커밋 */ head: string; state: 'OPEN' | 'CLOSED' | 'MERGED'; ci: ReturnType<typeof ciOf>; failed: string[]; sha?: string; draft?: boolean }

export type SayRun = (file: string, args: string[], o: { cwd: string; env: NodeJS.ProcessEnv }) => Promise<string>
const sayRun: SayRun = (file, args, o) => new Promise((resolve, reject) => {
  execFile(file, args, { ...o, timeout: SAY_MS, maxBuffer: 4 * 1024 * 1024 }, (e, out) => (e ? reject(e) : resolve(out))).stdin?.end()
})

/** 계정 목록에서 쓰는 것 (claudeAccounts.ts ClaudeAccounts) */
export interface CloudAccounts {
  state(): { accounts: { id: string; login: boolean; limits?: { week?: { used: number } | undefined } | undefined }[] }
  env(id: string): Record<string, string>
}
export interface CloudDeps {
  configDir: string
  /** 이 앱의 저장소: 클라우드는 이 폴더의 GitHub 저장소를 받아 간다. 앱을 고칠 수 없는 앱에는 없다 */
  root?: string
  accounts: CloudAccounts
  say?: SayRun
  cli?: () => string | undefined
  platform?: NodeJS.Platform
}

export class CloudLink {
  constructor(private readonly deps: CloudDeps) {}

  /** 고를 수 있는 클라우드. Codex는 명령을 시험한 뒤에, Antigravity는 맡길 길이 생기면 켠다 */
  choices(): CloudChoice[] {
    return [
      this.claude(),
      { kind: 'codex', state: 'off', why: t('시험한 뒤에 켭니다', 'Turned on after it is tested') },
      { kind: 'antigravity', state: 'off', why: t('아직 이 앱에서 맡길 수 없습니다', 'Not available in this app yet') },
    ]
  }
  private claude(): CloudChoice {
    const off = (why: string): CloudChoice => ({ kind: 'claude', state: 'off', why })
    // 넣는 명령이 맥 · 리눅스의 셸 글이다
    if (!this.deps.root || (this.deps.platform ?? process.platform) === 'win32') return off(t('이 컴퓨터의 앱에서는 맡길 수 없습니다', 'Not available in the app on this computer'))
    const row = this.deps.accounts.state().accounts.find((a) => a.id === DEFAULT_ACCOUNT)
    if (!row?.login) return off(t('이 컴퓨터의 Claude Code에 먼저 로그인하세요', 'Sign in to Claude Code on this computer first'))
    const used = row.limits?.week?.used
    return { kind: 'claude', state: 'ready', ...(used !== undefined && { left: Math.max(0, Math.round(100 - used)) }) }
  }
  ready(kind: CloudKind): boolean { return this.choices().some((c) => c.kind === kind && c.state === 'ready') }

  private fileOf(chat: string): string { return path.join(this.deps.configDir, 'cloud-send',`${chat}.txt`) }
  /** 보낼 글을 둔다. 보내는 것은 사용자가 누르는 Enter다 */
  prepare(chat: string, text: string): void {
    const file = this.fileOf(chat)
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
    writeAtomic(file, text, { mode: 0o600 })
  }
  /**
   * 터미널에 넣을 명령과 그 명령이 보낼 글. 괄호 안에서 폴더를 옮겨, 사용자가 열어 둔 셸의 폴더는 그대로 둔다.
   * 글이 없으면(이미 보냈거나 그만둠) 아무것도 열지 않는다: 지난 명령을 다시 불러 Enter를 눌러도 둘이 되지 않는다.
   * claude의 앞뒤에 보이지 않는 표시를 찍어 어느 대화의 주소인지 알린다 (cloudWatch.ts). trap은 Ctrl-C로 claude를 멈춰도 뒤 표시를 찍게 한다
   */
  sendOf(chat: string): CloudSend | undefined {
    const file = this.fileOf(chat)
    let text: string
    try { text = fs.readFileSync(file, 'utf8') } catch { return undefined }
    return { command: `(cd ${quoted(this.deps.root ?? '')} && p=$(cat ${quoted(file)}) && { trap : INT QUIT; ${markCommand(chat)}; claude --cloud "$p"; ${markCommand()}; })`, text }
  }
  clear(chat: string): void { fs.rmSync(this.fileOf(chat), { force: true }) }

  /** 연 클라우드 대화에 말을 더한다. 빈 폴더에서 부른다: 명령이 잘못 읽혀 이 컴퓨터에서 돌아도 닿는 파일이 없게 */
  async say(kind: CloudKind, session: string, text: string): Promise<void> {
    const cli = (this.deps.cli ?? claudeCli)()
    if (kind !== 'claude' || !cli || !SESSION_ID.test(session)) throw new Error(t('이 대화에는 앱에서 이어 말할 수 없습니다. 클라우드에서 이어 말하세요', 'This conversation cannot be continued from the app. Continue it in the cloud'))
    const cwd = path.join(this.deps.configDir, 'cloud-say')
    fs.mkdirSync(cwd, { recursive: true })
    const args = ['-p', text.startsWith('-') ? ` ${text}` : text, '--cloud', session, '--output-format', 'json']
    // 빈 값은 「이 변수를 빼라」는 뜻이다 (claudeAccounts.ts usageEnv)
    const env = Object.fromEntries(Object.entries({ ...process.env, ...this.deps.accounts.env(DEFAULT_ACCOUNT) }).filter(([, v]) => v !== ''))
    let out: string
    try { out = await (this.deps.say ?? sayRun)(cli, args, { cwd, env }) } catch {
      throw new Error(t('클라우드에 전하지 못했습니다. 클라우드에서 이어 말하세요', 'Could not pass it on. Continue in the cloud'))
    }
    let v: unknown
    try { v = JSON.parse(out) } catch { v = null }
    const said = Said.safeParse(v)
    if (!said.success || said.data.session_id !== session) throw new Error(t('클라우드에 전했는지 확인하지 못했습니다. 클라우드에서 확인하세요', 'Could not confirm that it was passed on. Check in the cloud'))
  }
}

/** 예제 모드: 로그인한 척한다. 명령의 폴더가 없어, Enter를 눌러도 클라우드에 닿지 않는다 */
export function sampleCloud(configDir: string): CloudLink {
  return new CloudLink({
    configDir, root: path.join(configDir, 'sample-app-does-not-exist'), platform: 'darwin',
    accounts: { state: () => ({ accounts: [{ id: DEFAULT_ACCOUNT, login: true, limits: { week: { used: 38 } } }] }), env: () => ({}) },
    cli: () => '/usr/bin/true',
    say: async (_f, args) => JSON.stringify({ ok: true, session_id: args[3] }),
  })
}

const PrCheck = z.object({ name: z.string().optional(), context: z.string().optional(), status: z.string().optional(), conclusion: z.string().nullish(), state: z.string().optional() })
const Prs = z.array(z.object({
  number: z.number().int(), url: z.string(), body: z.string(), state: z.enum(['OPEN', 'CLOSED', 'MERGED']), isCrossRepository: z.boolean(), headRefOid: z.string(), isDraft: z.boolean(),
  mergeCommit: z.object({ oid: z.string() }).nullish(), statusCheckRollup: z.array(PrCheck).nullish(),
}))
/** 그 브랜치의 PR (열린 것 먼저, 없으면 가장 새것). fork의 같은 이름 브랜치는 뺀다: 공개 저장소라 누구나 열 수 있다 */
export const cloudPrs = (gh: RepoGh, root: string) => async (branch: string): Promise<CloudPr | undefined> => {
  const all = Prs.parse(JSON.parse(await gh(root, ['pr', 'list', '--state', 'all', '--head', branch, '--json', 'number,url,body,state,isCrossRepository,headRefOid,isDraft,mergeCommit,statusCheckRollup'])))
    .filter((p) => !p.isCrossRepository).sort((a, b) => b.number - a.number)
  const p = all.find((x) => x.state === 'OPEN') ?? all[0]
  if (!p) return undefined
  const checks = p.statusCheckRollup ?? []
  return { number: p.number, url: p.url, body: p.body, head: p.headRefOid, state: p.state, ci: ciOf(checks), failed: checks.filter((c) => ciOf([c]) === 'failed').map((c) => c.name ?? c.context ?? '?'), draft: p.isDraft, ...(p.mergeCommit && { sha: p.mergeCommit.oid }) }
}

/** 열쇠로 보이는 글 */
const SECRETS = /\b(?:sk-[\w-]{16,}|gh[opsur]_\w{20,}|github_pat_\w{20,}|xox[abprs]-[\w-]{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,})|-----BEGIN [A-Z ]*PRIVATE KEY-----/
const MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/i
const HOME = /(?:\/Users\/|\/home\/|\/Volumes\/|(?<![\w~])~\/|\b[A-Z]:\\Users\\)[^\s/\\]+/
const HOST = /\b[\w-]+\.ts\.net\b/i

/** 글에 그 이름이 있나. 한 글자 이름은 보지 않고, 라틴 두 글자는 낱말일 때만 본다(「ab」가 「table」에 걸리지 않게). 맥의 폴더 이름은 자모가 풀려 있을 수 있어 NFC로 맞춘다 */
const flat = (s: string): string => s.normalize('NFC').toLowerCase()
function named(low: string, name: string): boolean {
  const n = flat(name.trim())
  if ([...n].length < 2) return false
  return /^[a-z0-9]{2}$/.test(n) ? new RegExp(`(?<![a-z0-9])${n}(?![a-z0-9])`).test(low) : low.includes(n)
}

/** 클라우드로 보내면 안 되는 것이 글에 있으면 그 이름. names = 등록한 연구 프로젝트의 id와 이름 */
export function privateIn(text: string, names: readonly string[]): string | undefined {
  if (MAIL.test(text)) return t('이메일 주소', 'an email address')
  if (SECRETS.test(text)) return t('열쇠나 토큰', 'a key or token')
  if (HOME.test(text)) return t('이 컴퓨터의 폴더 경로', 'a folder path of this computer')
  if (HOST.test(text)) return t('컴퓨터의 주소', 'the address of a computer')
  const low = flat(text)
  return names.some((n) => named(low, n)) ? t('연구 프로젝트의 이름', 'the name of a research project') : undefined
}
