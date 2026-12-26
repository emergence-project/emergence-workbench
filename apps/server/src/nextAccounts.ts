/**
 * 이어서 할 계정 (명세 137 PR 1): 사용자가 정한 계정의 차례와 계정마다 「여기까지 쓰기」. 잇는 일은 agentNextChats.ts가 한다.
 * - 쓴 만큼 돈을 낼 수 있는 계정은 넣지 못한다. 넣은 뒤에 바뀔 수 있어 넘기기 바로 앞에도 다시 본다 (claudeAccounts.ts paid).
 * - 한도 오류로 막힌 계정은 풀리는 때까지 적어 둔다: 적어 둔 사용량이 늦게 바뀌어도 같은 계정에 다시 보내지 않게. 앱이 다시 켜져도 남는다.
 * - Codex 계정은 쓰지 않는다 (12/25 사용자: 「codex 격리는 바로 확인해줘. 그전까지 claude끼리 넘기자」). 격리를 확인하면 o.codex를 켠다: 막는 곳은 여기와 agentHandOver.ts canHand다.
 * - 설정 폴더의 next-accounts.json. 비밀번호 · 토큰은 두지 않는다.
 */
import fs from 'node:fs'
import path from 'node:path'
import * as C from '@rw/core/contract/nextAccounts'
import type { ClaudeAccountRow } from '@rw/core/contract/claudeAccounts'
import { GO_FRESH_MS } from './agentLimits.js'
import type { AccountBook } from './claudeAccounts.js'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export type NextKind = C.NextAccount['kind']
export interface AccountKey { kind: NextKind; id: string }
export const keyOfAccount = (a: AccountKey): string => `${a.kind}:${a.id}`
const KINDS: readonly NextKind[] = ['claude', 'codex']

export class NextAccounts {
  private list_: C.NextAccount[] = []
  private full: Record<string, string> = {}
  /** 풀리는 때를 모르고 막힌 계정과 막힌 때: 그 뒤에 읽은 사용량이 남아 있다고 할 때까지 보내지 않는다 */
  private blind: Record<string, string> = {}

  constructor(private readonly file: string | undefined, private readonly book: AccountBook | undefined, private readonly o: { /** 예제 모드 · 시험: 이 컴퓨터의 실제 계정을 보이지 않는다 */ sample?: boolean; /** Codex 계정에도 일을 넘긴다 (격리를 확인한 뒤에) */ codex?: boolean } = {}) {
    if (!file) return
    let v: unknown
    try { v = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return }
    if (!v || typeof v !== 'object') return
    const list = 'list' in v && Array.isArray(v.list) ? v.list : []
    this.list_ = list.flatMap((x) => { const r = C.NextAccount.safeParse(x); return r.success ? [r.data] : [] })
    if ('full' in v && v.full && typeof v.full === 'object') for (const [k, at] of Object.entries(v.full)) if (typeof at === 'string' && Date.parse(at) > Date.now()) this.full[k] = at
    if ('blind' in v && v.blind && typeof v.blind === 'object') for (const [k, at] of Object.entries(v.blind)) if (typeof at === 'string') this.blind[k] = at
  }
  private save(): void { if (this.file) { fs.mkdirSync(path.dirname(this.file), { recursive: true }); writeAtomic(this.file, `${JSON.stringify({ list: this.list_, full: this.full, blind: this.blind }, null, 2)}\n`) } }

  list(): readonly C.NextAccount[] { return this.list_ }
  /** Codex로 일을 넘기고 Codex가 하던 일을 Claude에 넘겨도 되나 */
  get codex(): boolean { return !!this.o.codex }
  name(a: AccountKey): string { return this.row(a)?.name ?? a.id }
  private rows(kind: NextKind): ClaudeAccountRow[] {
    const all = this.book?.[kind]?.state().accounts ?? []
    return this.o.sample ? all.map(({ id, name, type }, i) => ({ id, name, login: true, ...(type ? { type, billing: type } : { email: i ? `name${i + 1}@example.com` : 'name@example.com', plan: kind === 'codex' ? 'Plus' : i ? 'Pro' : 'Max', limits: { week: { used: i ? 41 : 62 }, at: '2026-10-21T10:00:00.000Z' } }) })) : all
  }
  private row(a: AccountKey) { return this.rows(a.kind).find((x) => x.id === a.id) }

  /** 이 계정으로 일을 넘기지 않는 이유 (돈 · 로그인). 없으면 넘길 수 있다. 넘기기 바로 앞에는 within = GO_FRESH_MS */
  why(a: AccountKey, within?: number): string | undefined {
    if (a.kind === 'codex' && !this.o.codex) return t('Codex의 격리를 확인하기 전이라 Claude 계정끼리만 넘깁니다', 'Work moves only between Claude accounts until the Codex sandbox is checked')
    const r = this.row(a)
    if (!r) return t('이 컴퓨터에 없는 계정입니다', 'This account is not on this computer')
    if (!r.login) return t('로그인하지 않았습니다', 'Not signed in')
    if (this.o.sample) return this.metered(a) ? t('쓴 만큼 돈을 내는 콘솔 계정입니다', 'This is a Console account billed by usage') : undefined
    return this.book?.[a.kind]?.paid(a.id, within)
  }
  /** 로그인이 풀렸거나 이 컴퓨터에 없는 계정인가 */
  signedOut(a: AccountKey): boolean { return !this.row(a)?.login }
  /** 이 계정에서 한도로 멈춘 대화를 같은 계정으로 저절로 잇지 않는 이유 (종류나 추가 사용량을 모름 · 켜짐). 로그인은 보지 않는다 */
  whyOwn(a: AccountKey): string | undefined {
    if (!this.row(a)) return t('이 컴퓨터에 없는 계정입니다', 'This account is not on this computer')
    if (this.o.sample) return this.metered(a) ? t('쓴 만큼 돈을 내는 콘솔 계정입니다', 'This is a Console account billed by usage') : undefined
    return this.book?.[a.kind]?.paid(a.id, GO_FRESH_MS)
  }
  /** 목록과 more 가운데 추가 사용량 · 크레딧을 다시 물어야 하는 계정 */
  private stales(more: readonly AccountKey[]): AccountKey[] { return this.o.sample ? [] : [...this.list_, ...more].filter((a) => !!this.book?.[a.kind]?.extraStale(a.id, GO_FRESH_MS)) }
  stale(more: readonly AccountKey[]): boolean { return this.stales(more).length > 0 }
  /** 이 계정의 추가 사용량 · 크레딧만 새로 읽으면 쓸 수 있나. 콘솔 · API 키처럼 읽어도 풀리지 않으면 아니다 */
  unread(a: AccountKey): boolean { const b = this.book?.[a.kind]; return !this.o.sample && !!b?.extraStale(a.id, GO_FRESH_MS) && b.paid(a.id, GO_FRESH_MS, 'off') === undefined }
  /** 그 계정들을 다음 refreshLimits에서 바로 읽게 한다 */
  askSoon(more: readonly AccountKey[]): void { for (const a of this.stales(more)) this.book?.[a.kind]?.askSoon(a.id) }
  /** 콘솔처럼 쓴 만큼 돈을 내는 계정으로 확인됨 */
  private metered(a: AccountKey): boolean { const r = this.row(a); return !!r && (r.billing === 'console' || r.type === 'console' && r.billing !== 'subscription') }

  /** 5시간 · 이번 주 가운데 높은 쪽 (%). 모르면 undefined */
  used(a: AccountKey): number | undefined {
    const l = this.row(a)?.limits, all = [l?.five?.used, l?.week?.used].filter((x): x is number => x !== undefined)
    return all.length ? Math.max(...all) : undefined
  }

  /** 다 쓴 창이 모두 다시 차는 때 (upTo%까지 쓴 것을 다 쓴 것으로 본다). 그런 창이 없거나 때를 모르면 undefined */
  refill(a: AccountKey, upTo: number): number | undefined {
    const l = this.row(a)?.limits, at = [l?.five, l?.week].flatMap((w) => (w && w.used >= upTo && w.resetsAt ? [Date.parse(w.resetsAt)] : []))
    return at.length ? Math.max(...at) : undefined
  }

  /** 한도 오류로 막혔다: until까지 이 계정에 보내지 않는다 */
  markFull(a: AccountKey, until: number): void { this.full[keyOfAccount(a)] = new Date(until).toISOString(); delete this.blind[keyOfAccount(a)]; this.save() }
  /** 한도 오류로 막혔는데 풀리는 때를 모른다 */
  markBlind(a: AccountKey, at: number): void { this.blind[keyOfAccount(a)] = new Date(at).toISOString(); delete this.full[keyOfAccount(a)]; this.save() }
  private fullUntil(a: AccountKey): number { return Date.parse(this.full[keyOfAccount(a)] ?? '') || 0 }
  /** 막힌 뒤에 사용량을 새로 읽지 못했나. 한 창만 적은 사용량은 막힌 창을 말해 주지 않아 새로 읽은 것으로 보지 않는다 */
  private blindStill(a: AccountKey): boolean {
    const since = this.blind[keyOfAccount(a)]
    return since !== undefined && (this.used(a) === undefined || !((this.book?.[a.kind]?.readAt(a.id) ?? 0) > Date.parse(since)))
  }

  /** 지금 upTo%까지 쓸 자리가 있나 */
  room(a: AccountKey, upTo: number, now = Date.now()): boolean { return this.fullUntil(a) <= now && !this.blindStill(a) && (this.used(a) ?? 0) < upTo }
  /** 다시 쓸 수 있게 되는 때. 모르면 undefined */
  freeAt(a: AccountKey, upTo: number): number | undefined { return Math.max(this.fullUntil(a), this.refill(a, upTo) ?? 0) || undefined }

  state(): C.NextAccounts {
    const all = KINDS.flatMap((kind) => this.rows(kind).map((r) => ({ kind, r })))
    const who = (r: ClaudeAccountRow) => ({ name: r.name, ...(r.email && { email: r.email }), ...(r.plan && { plan: r.plan }) })
    const list = this.list_.map((a) => {
      const r = all.find((x) => x.kind === a.kind && x.r.id === a.id)?.r, why = this.why(a), used = this.used(a)
      return { ...a, ...(r ? who(r) : { name: a.id }), ...(used !== undefined && { used }), ...(why && { why }) }
    })
    const choices = all.filter(({ kind, r }) => !this.list_.some((a) => a.kind === kind && a.id === r.id)).map(({ kind, r }) => {
      const why = this.why({ kind, id: r.id })
      return { kind, id: r.id, ...who(r), ...(why && { why }) }
    })
    return { list, choices }
  }

  /** 차례와 값을 바꾼다. 새로 넣는 계정은 구독인지 확인되어야 한다 (이미 있던 계정은 이유가 생겨도 차례 바꾸기 · 빼기를 막지 않는다) */
  set(list: readonly C.NextAccount[]): C.NextAccounts {
    if (new Set(list.map(keyOfAccount)).size !== list.length) throw new WorkbenchError(400, t('같은 계정이 두 번 있습니다', 'The same account is listed twice'))
    for (const a of list) {
      const why = this.list_.some((x) => keyOfAccount(x) === keyOfAccount(a)) ? undefined : this.why(a)
      if (why) throw new WorkbenchError(409, t(`이어서 할 계정에 넣을 수 없습니다: ${why}`, `This account cannot be added: ${why}`))
    }
    this.list_ = list.map((a) => ({ ...a }))
    this.save()
    return this.state()
  }
}
