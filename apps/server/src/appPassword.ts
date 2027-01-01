// 앱 비밀번호 (명세 140, 12/26): 로그인 · 키 · 돈이 드는 계정을 바꾸는 일은 사용자가 설정 화면에서 넣은 비밀번호가 맞을 때만 한다.
// - 컴퓨터마다 따로 둔다. 저장소로 옮겨 다니지 않고, 소금을 친 느린 해시(scrypt)만 설정 폴더의 secrets/app-password.json(0600)에 둔다.
// - 정한 적이 있다는 표시(app-password-set)를 해시와 다른 자리에 둔다: 해시가 없거나 깨졌으면 「처음」으로 보지 않고 「잊었을 때」의 길로만 새로 정한다.
// - 틀린 횟수와 기다림도 해시와 같은 파일에 적는다: 앱을 다시 켜도 이어진다. 확인은 하나씩 차례로 하고, 견주기 전에 한 번 틀린 것으로 먼저 적는다.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { AccountKind } from '@rw/core/contract/claudeAccounts'
import { PASSWORD_MAX, PASSWORD_MIN, type SavedLogin } from '@rw/core/contract/appPassword'
import type { ErrorReply } from '@rw/core/contract/error'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

/** scrypt의 세기 (OWASP 권장: N = 2^17, r = 8, p = 1) */
const COST = 2 ** 17
const R = 8
const P = 1
const HASH_BYTES = 32
/** 이만큼 틀리면 기다린다. 그 뒤로 틀릴 때마다 1 · 2 · 4 · 8 · 10분 */
export const FREE_TRIES = 5
export const MAX_WAIT_MS = 10 * 60_000
const waitFor = (failed: number): number => (failed < FREE_TRIES ? 0 : Math.min(MAX_WAIT_MS, 60_000 * 2 ** Math.min(failed - FREE_TRIES, 10)))

/** 잊었을 때의 창에 보이는 차례 */
const ORDER: readonly SavedLogin['kind'][] = ['claude', 'codex', 'key', 'google']

const base64 = (bytes: number) => z.string().refine((s) => Buffer.from(s, 'base64').length === bytes)
const Stored = z.object({
  v: z.literal(1),
  n: z.number().int().min(2).max(2 ** 20).refine((n) => Number.isInteger(Math.log2(n))),
  salt: base64(16), hash: base64(HASH_BYTES),
  failed: z.number().int().min(0), until: z.number().optional(),
}).strict()
type Stored = z.infer<typeof Stored>
/** 틀린 횟수와 기다림의 끝 */
const Tries = z.object({ failed: z.number().int().min(0), until: z.number().optional() }).strict()
type Tries = z.infer<typeof Tries>
/** 횟수를 두는 곳. 설정의 창은 해시와 같은 파일에, 폰의 잠김 화면은 제 파일에 둔다 */
interface Counter { of(s: Stored): Tries; put(s: Stored, t: Tries): void }

/** 비밀번호 때문에 하지 않은 것. 화면이 까닭(why)으로 창을 고른다 */
export class PasswordRefused extends WorkbenchError {
  constructor(readonly password: NonNullable<ErrorReply['password']>, message: string) { super(password.why === 'wait' ? 429 : 403, message) }
}

/** 잊었을 때 지우는 것 한 갈래: 앱에 저장한 로그인이나 키. 다루는 라우트가 자기 것을 등록한다 */
export interface SavedStore { names(): Promise<string[]> | string[]; wipe(): Promise<unknown> | unknown; next?(): SavedLogin['next'] }

const digest = (password: string, salt: Buffer, n: number): Promise<Buffer> => new Promise((ok, fail) => {
  // 같은 글자가 입력기마다 다른 꼴(조합형 · 완성형)로 와도 같은 비밀번호로 본다
  scrypt(password.normalize('NFKC'), salt, HASH_BYTES, { N: n, r: R, p: P, maxmem: 256 * R * (n + 16) }, (e, key) => { if (e) fail(e); else ok(key) })
})

export class AppPassword {
  private readonly file: string
  private readonly mark: string
  /** 폰의 잠김 화면에서 틀린 횟수 (명세 187) */
  private readonly lockFile: string
  private readonly cost: number
  private readonly now: () => number
  /** 확인 · 정하기 · 지우기는 하나씩: 여러 요청이 한꺼번에 와도 틀린 횟수를 건너뛰지 못한다 */
  private queue: Promise<unknown> = Promise.resolve()
  /** 이 계정을 기본으로 고르면 쓴 만큼 돈을 낼 수 있는가. 계정을 다루는 라우트가 등록한다 (appPasswordGuard.ts의 표가 읽는다) */
  readonly costly = new Map<AccountKind, (req: FastifyRequest, id: unknown) => Promise<boolean>>()
  private readonly stores = new Map<SavedLogin['kind'], SavedStore>()

  /** cost · now: 시험에서 해시를 빠르게, 시각을 옮긴다 */
  constructor(configDir: string, o: { cost?: number; now?: () => number } = {}) {
    this.file = path.join(configDir, 'secrets', 'app-password.json')
    this.mark = path.join(configDir, 'app-password-set')
    this.lockFile = path.join(configDir, 'secrets', 'app-password-lock.json')
    this.cost = o.cost ?? COST
    this.now = o.now ?? Date.now
  }

  view(): { state: 'none' | 'set' | 'lost'; until?: string } {
    const s = this.read()
    if (typeof s === 'string') return { state: s }
    const until = this.waiting(s)
    return { state: 'set', ...(until && { until: new Date(until).toISOString() }) }
  }

  /** 처음 정하기. 정한 적이 있으면 거절한다 */
  set(password: string): Promise<void> {
    return this.serial(async () => {
      const s = this.read()
      if (s === 'lost') throw new WorkbenchError(409, t('정해 둔 앱 비밀번호를 확인할 수 없습니다. 「잊었을 때」에서 새로 정하세요', 'The saved app password cannot be checked. Set a new one from “Forgot it”'))
      if (s !== 'none') throw new WorkbenchError(409, t('앱 비밀번호를 이미 정했습니다', 'The app password is already set'))
      await this.save(password)
    })
  }

  change(old: string, password: string): Promise<void> {
    return this.serial(async () => {
      fits(password)
      await this.verify(old)
      await this.save(password)
    })
  }

  /** 맞으면 돌아오고, 아니면 PasswordRefused를 던진다 */
  check(password: string | undefined): Promise<void> { return this.serial(() => this.verify(password)) }

  /**
   * 폰의 잠김 화면에서 넣은 비밀번호 (명세 187). 열쇠 없는 누구나 부를 수 있는 곳이라 틀린 횟수를 설정의 창과 따로 센다:
   * 격리 안의 명령이 계속 틀려도 설정의 창은 기다리지 않는다
   */
  unlock(password: string): Promise<void> { return this.serial(() => this.verify(password, this.onLock)) }

  /** 잊었을 때 지울 것을 등록한다 */
  keeps(kind: SavedLogin['kind'], store: SavedStore): void { this.stores.set(kind, store) }

  async saved(): Promise<SavedLogin[]> {
    const out: SavedLogin[] = []
    for (const kind of ORDER) {
      const names = await this.stores.get(kind)?.names() ?? []
      if (!names.length) continue
      const next = this.stores.get(kind)?.next?.()
      out.push({ kind, count: names.length, names, ...(next && { next }) })
    }
    return out
  }

  /** 잊었을 때: 저장한 로그인과 키를 모두 지운 뒤에만 비밀번호를 지운다. 하나라도 남으면 비밀번호는 그대로다 */
  forget(): Promise<void> {
    return this.serial(async () => {
      if (this.read() === 'none') throw new WorkbenchError(409, t('정한 앱 비밀번호가 없습니다', 'No app password is set'))
      let failed = false
      for (const s of this.stores.values()) { try { await s.wipe() } catch { failed = true } }
      if (failed || (await this.saved()).length) throw new WorkbenchError(500, t('저장한 로그인과 키를 모두 지우지 못했습니다. 앱 비밀번호는 그대로입니다. 다시 해 보세요', 'Not every saved sign-in and key could be removed. The app password is unchanged. Try again'))
      fs.rmSync(this.file, { force: true })
      fs.rmSync(this.mark, { force: true })
    })
  }

  private serial<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job)
    this.queue = run.catch(() => undefined)
    return run
  }

  /** 해시 파일. 없으면 정한 적이 있는지에 따라 none · lost, 읽을 수 없으면 lost */
  private read(): Stored | 'none' | 'lost' {
    let text: string
    try { text = fs.readFileSync(this.file, 'utf8') } catch (e) {
      const gone = e instanceof Error && 'code' in e && e.code === 'ENOENT'
      return gone && !fs.existsSync(this.mark) ? 'none' : 'lost'
    }
    try { return Stored.parse(JSON.parse(text)) } catch { return 'lost' }
  }

  private write(s: Stored): void {
    writeAtomic(this.file, JSON.stringify(s) + '\n', { mode: 0o600 })
  }

  private readonly inHash: Counter = {
    of: (s) => s,
    put: (s, { failed, until }) => this.write({ v: 1, n: s.n, salt: s.salt, hash: s.hash, failed, ...(until && { until }) }),
  }
  private readonly onLock: Counter = {
    // 없으면 처음, 읽을 수 없으면 이미 여러 번 틀린 것으로 본다
    of: () => {
      try { return Tries.parse(JSON.parse(fs.readFileSync(this.lockFile, 'utf8'))) } catch (e) {
        return { failed: e instanceof Error && 'code' in e && e.code === 'ENOENT' ? 0 : FREE_TRIES }
      }
    },
    put: (_s, t) => writeAtomic(this.lockFile, JSON.stringify(t) + '\n', { mode: 0o600 }),
  }

  private async save(password: string): Promise<void> {
    fits(password)
    const salt = randomBytes(16)
    const hash = await digest(password, salt, this.cost)
    this.write({ v: 1, n: this.cost, salt: salt.toString('base64'), hash: hash.toString('base64'), failed: 0 })
    // 새 비밀번호는 잠김 화면에서도 처음부터 센다
    fs.rmSync(this.lockFile, { force: true })
    this.remember()
  }

  private remember(): void {
    if (!fs.existsSync(this.mark)) writeAtomic(this.mark, t('앱 비밀번호를 정한 적이 있다는 표시입니다. 비밀번호는 들어 있지 않습니다.\n', 'Marks that an app password was set. It does not hold the password.\n'), { mode: 0o600 })
  }

  /** 기다려야 하면 그 끝. 시계가 뒤로 가도 10분을 넘지 않는다 */
  private waiting(s: Tries): number | undefined {
    const now = this.now()
    return s.until && s.until > now ? Math.min(s.until, now + MAX_WAIT_MS) : undefined
  }

  private async verify(password: string | undefined, counter: Counter = this.inHash): Promise<void> {
    const s = this.read()
    if (s === 'none') throw new PasswordRefused({ why: 'unset' }, t('앱 비밀번호를 먼저 정해야 바꿀 수 있습니다. 앱이 도는 컴퓨터의 설정 › 에이전트 › 계정에서 정합니다', 'Set the app password first, in Settings › Agents › Accounts on the computer the app runs on'))
    if (s === 'lost') throw new PasswordRefused({ why: 'lost' }, t('정해 둔 앱 비밀번호를 확인할 수 없습니다. 앱이 도는 컴퓨터의 설정 › 에이전트 › 계정에서 새로 정하세요', 'The saved app password cannot be checked. Set a new one in Settings › Agents › Accounts on the computer the app runs on'))
    const tries = counter.of(s), until = this.waiting(tries)
    if (until) {
      if (until !== tries.until) counter.put(s, { failed: tries.failed, until })
      throw this.wait(until)
    }
    if (!password) throw new PasswordRefused({ why: 'missing' }, t('앱 비밀번호를 넣어 주세요', 'Enter the app password'))
    // 견주기 전에 한 번 틀린 것으로 적는다: 견주는 사이에 앱이 꺼져도 횟수가 남는다
    const failed = tries.failed + 1, ms = waitFor(failed), end = this.now() + ms
    counter.put(s, { failed, ...(ms > 0 && { until: end }) })
    if (!timingSafeEqual(await digest(password, Buffer.from(s.salt, 'base64'), s.n), Buffer.from(s.hash, 'base64'))) {
      throw ms > 0 ? this.wait(end) : new PasswordRefused({ why: 'wrong' }, t('비밀번호가 틀립니다', 'Wrong password'))
    }
    counter.put(s, { failed: 0 })
    this.remember()
  }

  private wait(until: number): PasswordRefused {
    const min = Math.max(1, Math.ceil((until - this.now()) / 60_000))
    return new PasswordRefused({ why: 'wait', until: new Date(until).toISOString() }, t(`여러 번 틀렸습니다. ${min}분 뒤에 다시 넣을 수 있습니다`, `Too many wrong tries. You can try again in ${min} min`))
  }
}

function fits(password: string): void {
  const n = [...password.normalize('NFKC')].length
  if (n < PASSWORD_MIN) throw new WorkbenchError(400, t(`비밀번호는 ${PASSWORD_MIN}자 이상으로 정하세요`, `Use at least ${PASSWORD_MIN} characters`))
  if (n > PASSWORD_MAX) throw new WorkbenchError(400, t(`비밀번호는 ${PASSWORD_MAX}자까지입니다`, `Use at most ${PASSWORD_MAX} characters`))
}
