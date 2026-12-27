/**
 * 클라우드와 이어지는 곳 (명세 154): 연결(주소 · 토큰 · 계정)을 두고, 일을 보내고, 이어서 말하고, 돌아온 PR을 읽는다. 대화에 적는 일은 agentCloud.ts가 한다.
 * - Claude: claude.ai에서 만든 정기 작업의 API 트리거(/fire)로 연다. `claude --cloud "할 일"`은 사람이 쓰는 터미널에서만 열려 쓰지 않는다.
 * - /fire는 같은 부름을 가려 주지 않는다: 답을 받지 못하면 다시 부르지 않고 「보냈는지 모름」으로 남긴다.
 * - 토큰은 OS의 보안 저장소에만 둔다. 화면 · 대화 · 오류 글에 넣지 않는다.
 */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import type { CloudChoice, CloudKind, CloudLinkBody } from '@rw/core/contract/agentCloud'
import { claudeCli } from './claudeAccounts.js'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { ciOf, type RepoGh } from './repoStatus.js'
import { memorySecretStore, type SecretStore } from './secretStore.js'
import { WorkbenchError } from './workbench.js'

/** 정기 작업의 API 트리거 주소: 이 꼴만 받는다 (토큰을 다른 곳으로 보내지 않게) */
const FIRE_URL = /^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/[\w-]+\/fire$/
/** 화면에 링크로 두는 주소는 claude.ai의 것만 */
const SESSION_URL = /^https:\/\/claude\.ai\/[\w./?=&%-]*$/
const SESSION_ID = /^[\w-]{1,120}$/
const FIRE_MS = 30_000
const SAY_MS = 90_000
const TOKEN_KEY = 'cloud-claude'

const Links = z.object({ claude: z.object({ url: z.string().regex(FIRE_URL), account: z.string() }).optional() })
type Links = z.infer<typeof Links>
const Fired = z.object({ claude_code_session_id: z.string(), claude_code_session_url: z.string() })
const Said = z.object({ ok: z.literal(true), session_id: z.string() })

/** 보내지 못했다. sent = 클라우드가 받았을 수도 있다 (다시 보내면 둘이 된다) */
export class CloudError extends Error { constructor(message: string, readonly sent: boolean) { super(message) } }

export interface CloudSession { id?: string; url?: string }

/** 돌아온 PR 하나. failed = 떨어진 검사의 이름, sha = 합친 커밋 */
export interface CloudPr { number: number; url: string; body: string; /** 마지막 커밋 */ head: string; state: 'OPEN' | 'CLOSED' | 'MERGED'; ci: ReturnType<typeof ciOf>; failed: string[]; sha?: string }

/** 답의 상태 번호를 사용자가 할 일로 */
function refused(status: number, after: string | null): string {
  if (status === 401 || status === 403) return t('클라우드가 토큰을 받지 않았습니다. claude.ai에서 토큰을 다시 만들어 연결을 바꾸세요', 'The cloud refused the token. Make a new one on claude.ai and change the connection')
  if (status === 404) return t('claude.ai에 그 정기 작업이 없습니다. 연결을 다시 하세요', 'That routine is not on claude.ai. Connect again')
  if (status === 429) return t(`클라우드의 한도가 찼습니다${after && /^\d+$/.test(after) ? `. ${Math.max(1, Math.ceil(Number(after) / 60))}분 뒤에 다시 보내세요` : '. 잠시 뒤 다시 보내세요'}`, 'The cloud limit is reached. Send it again later')
  if (status === 400) return t('클라우드가 요청을 받지 않았습니다. claude.ai에서 그 정기 작업이 멈춰 있지 않은지 보세요', 'The cloud refused the request. Check on claude.ai that the routine is not paused')
  return t(`클라우드가 요청을 받지 않았습니다 (${status})`, `The cloud refused the request (${status})`)
}

/** 연결이 되기도 전에 실패했다: 보낸 것이 없다 */
const neverSent = (e: unknown): boolean => {
  const cause: unknown = e instanceof Error ? e.cause : undefined
  const code: unknown = cause && typeof cause === 'object' ? Reflect.get(cause, 'code') : undefined
  return typeof code === 'string' && ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH'].includes(code)
}

export type SayRun = (file: string, args: string[], o: { cwd: string; env: NodeJS.ProcessEnv }) => Promise<string>
const sayRun: SayRun = (file, args, o) => new Promise((resolve, reject) => {
  execFile(file, args, { ...o, timeout: SAY_MS, maxBuffer: 4 * 1024 * 1024 }, (e, out) => (e ? reject(e) : resolve(out))).stdin?.end()
})

/** 계정 목록에서 쓰는 것 (claudeAccounts.ts ClaudeAccounts) */
export interface CloudAccounts {
  state(): { accounts: { id: string; name: string; limits?: { week?: { used: number } | undefined } | undefined }[] }
  env(id: string): Record<string, string>
}
export interface CloudDeps {
  configDir: string
  secrets: SecretStore
  accounts?: CloudAccounts
  fetch?: typeof fetch
  say?: SayRun
  cli?: () => string | undefined
}

export class CloudLink {
  constructor(private readonly deps: CloudDeps) {}
  private get file() { return path.join(this.deps.configDir, 'cloud-links.json') }
  private read(): Links {
    try { return Links.parse(JSON.parse(fs.readFileSync(this.file, 'utf8'))) } catch { return {} }
  }

  /** 고를 수 있는 클라우드. Codex는 명령을 시험한 뒤에, Antigravity는 맡길 길이 생기면 켠다 */
  choices(): CloudChoice[] {
    const link = this.read().claude
    const row = link && this.deps.accounts?.state().accounts.find((a) => a.id === link.account)
    const used = row?.limits?.week?.used
    return [
      link ? { kind: 'claude', state: 'ready', ...(row && { account: row.name }), ...(used !== undefined && { left: Math.max(0, Math.round(100 - used)) }) } : { kind: 'claude', state: 'connect' },
      { kind: 'codex', state: 'off' },
      { kind: 'antigravity', state: 'off' },
    ]
  }
  ready(kind: CloudKind): boolean { return this.choices().some((c) => c.kind === kind && c.state === 'ready') }

  async connect(kind: CloudKind, b: CloudLinkBody): Promise<void> {
    if (kind !== 'claude') throw new WorkbenchError(400, t('이 클라우드는 아직 연결할 수 없습니다', 'This cloud cannot be connected yet'))
    if (!FIRE_URL.test(b.url)) throw new WorkbenchError(400, t('주소가 다릅니다. claude.ai의 정기 작업에서 API 트리거의 주소를 그대로 붙여 넣으세요', 'Wrong address. Paste the address of the API trigger of the routine on claude.ai as it is'))
    if (/\s/.test(b.token)) throw new WorkbenchError(400, t('토큰에 빈칸이 있습니다. 다시 복사해 넣으세요', 'The token has a space in it. Copy it again'))
    if (this.deps.accounts && !this.deps.accounts.state().accounts.some((a) => a.id === b.account)) throw new WorkbenchError(404, t('그 계정이 없습니다', 'No such account'))
    await this.deps.secrets.set(TOKEN_KEY, b.token)
    writeAtomic(this.file, `${JSON.stringify({ claude: { url: b.url, account: b.account } }, null, 2)}\n`, { mode: 0o600 })
  }
  async disconnect(kind: CloudKind): Promise<void> {
    if (kind !== 'claude') return
    fs.rmSync(this.file, { force: true })
    await this.deps.secrets.remove(TOKEN_KEY)
  }

  /** 새 클라우드 대화를 연다. 한 번만 부른다 */
  async start(kind: CloudKind, text: string): Promise<CloudSession> {
    const link = this.read().claude, token = link && await this.deps.secrets.get(TOKEN_KEY)
    if (kind !== 'claude' || !link || !token) throw new CloudError(t('클라우드가 연결되어 있지 않습니다', 'The cloud is not connected'), false)
    let r: Response
    try {
      r = await (this.deps.fetch ?? fetch)(link.url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(FIRE_MS),
        headers: { authorization: `Bearer ${token}`, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
      })
    } catch (e) {
      if (neverSent(e)) throw new CloudError(t('인터넷에 연결되지 않아 보내지 못했습니다', 'Not sent: no internet connection'), false)
      throw new CloudError(t('클라우드의 답을 받지 못했습니다', 'The cloud did not answer'), true)
    }
    if (r.status >= 500) throw new CloudError(t(`클라우드가 오류로 답했습니다 (${r.status})`, `The cloud answered with an error (${r.status})`), true)
    if (!r.ok) throw new CloudError(refused(r.status, r.headers.get('retry-after')), false)
    // 받았다는 답이다: 모양을 못 읽어도 보낸 것이다
    const v = Fired.safeParse(await r.json().catch(() => null))
    if (!v.success) return {}
    return { ...(SESSION_ID.test(v.data.claude_code_session_id) && { id: v.data.claude_code_session_id }), ...(SESSION_URL.test(v.data.claude_code_session_url) && { url: v.data.claude_code_session_url }) }
  }

  /** 연 클라우드 대화에 말을 더한다. 빈 폴더에서 부른다: 명령이 잘못 읽혀 이 컴퓨터에서 돌아도 닿는 파일이 없게 */
  async say(kind: CloudKind, session: string, text: string): Promise<void> {
    const cli = (this.deps.cli ?? claudeCli)(), link = this.read().claude
    if (kind !== 'claude' || !cli || !link || !SESSION_ID.test(session)) throw new CloudError(t('이 대화에는 앱에서 이어 말할 수 없습니다. 클라우드에서 이어 말하세요', 'This conversation cannot be continued from the app. Continue it in the cloud'), false)
    const cwd = path.join(this.deps.configDir, 'cloud-say')
    fs.mkdirSync(cwd, { recursive: true })
    const args = ['-p', text.startsWith('-') ? ` ${text}` : text, '--cloud', session, '--output-format', 'json']
    let out: string
    try { out = await (this.deps.say ?? sayRun)(cli, args, { cwd, env: { ...process.env, ...this.deps.accounts?.env(link.account) } }) } catch {
      throw new CloudError(t('클라우드에 전하지 못했습니다. 클라우드에서 이어 말하세요', 'Could not pass it on. Continue in the cloud'), true)
    }
    let v: unknown
    try { v = JSON.parse(out) } catch { v = null }
    const said = Said.safeParse(v)
    if (!said.success || said.data.session_id !== session) throw new CloudError(t('클라우드에 전했는지 확인하지 못했습니다. 클라우드에서 확인하세요', 'Could not confirm that it was passed on. Check in the cloud'), true)
  }
}

/** 예제 모드: Claude만 연결되어 있고, 보내면 받은 척만 한다 */
export function sampleCloud(configDir: string): CloudLink {
  const secrets = memorySecretStore()
  void secrets.set(TOKEN_KEY, 'sample-token')
  fs.mkdirSync(configDir, { recursive: true })
  writeAtomic(path.join(configDir, 'cloud-links.json'), JSON.stringify({ claude: { url: 'https://api.anthropic.com/v1/claude_code/routines/trig_sample/fire', account: 'sample' } }))
  return new CloudLink({
    configDir, secrets,
    accounts: { state: () => ({ accounts: [{ id: 'sample', name: 'Max', limits: { week: { used: 38 } } }] }), env: () => ({}) },
    fetch: async () => new Response(JSON.stringify({ claude_code_session_id: 'session_sample', claude_code_session_url: 'https://claude.ai/code/session_sample' })),
    cli: () => '/usr/bin/true',
    say: async (_f, args) => JSON.stringify({ ok: true, session_id: args[3] }),
  })
}

const PrCheck = z.object({ name: z.string().optional(), context: z.string().optional(), status: z.string().optional(), conclusion: z.string().nullish(), state: z.string().optional() })
const Prs = z.array(z.object({
  number: z.number().int(), url: z.string(), body: z.string(), state: z.enum(['OPEN', 'CLOSED', 'MERGED']), isCrossRepository: z.boolean(), headRefOid: z.string(),
  mergeCommit: z.object({ oid: z.string() }).nullish(), statusCheckRollup: z.array(PrCheck).nullish(),
}))
/** 그 브랜치의 PR (열린 것 먼저, 없으면 가장 새것). fork의 같은 이름 브랜치는 뺀다: 공개 저장소라 누구나 열 수 있다 */
export const cloudPrs = (gh: RepoGh, root: string) => async (branch: string): Promise<CloudPr | undefined> => {
  const all = Prs.parse(JSON.parse(await gh(root, ['pr', 'list', '--state', 'all', '--head', branch, '--json', 'number,url,body,state,isCrossRepository,headRefOid,mergeCommit,statusCheckRollup'])))
    .filter((p) => !p.isCrossRepository).sort((a, b) => b.number - a.number)
  const p = all.find((x) => x.state === 'OPEN') ?? all[0]
  if (!p) return undefined
  const checks = p.statusCheckRollup ?? []
  return { number: p.number, url: p.url, body: p.body, head: p.headRefOid, state: p.state, ci: ciOf(checks), failed: checks.filter((c) => ciOf([c]) === 'failed').map((c) => c.name ?? c.context ?? '?'), ...(p.mergeCommit && { sha: p.mergeCommit.oid }) }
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
