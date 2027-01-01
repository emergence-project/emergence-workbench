/**
 * 맡긴 명세(entrust.ts)가 쓰는 대화의 일 (명세 137 PR 2): 조각의 대화를 열고, 지금 어떤지 보고, 이어서 하라고 말하고, 독립 검토를 부른다.
 * 여는 것은 맡기기(agentTake.ts takeSpec), 한도에서 잇는 것은 agentNextChats.ts, 검토는 agentCentralReview.ts의 것을 그대로 쓴다. 허락 카드에는 답하지 않는다
 */
import { pendingAlarm } from './agentAlarm.js'
import { ArchiveLaterChats } from './agentArchiveLater.js'
import type { ReviewDoubt } from './agentCentralReview.js'
import { lastError } from './agentLastError.js'
import { LIVE, waitCard, type Stored } from './agentChatsBase.js'
import { lineOf, pendingWait } from './agentJobs.js'
import { GO_FRESH_MS } from './agentLimits.js'
import { APP_MERGE, MCP } from './agentPolicy.js'
import { DEFAULT_ACCOUNT } from '@rw/core/contract/claudeAccounts'
import type { EntrustChats, UnitLook } from './entrust.js'
import { t } from './i18n.js'
import type { AccountKey } from './nextAccounts.js'

/** 추가 사용량의 답은 GO_FRESH_MS 동안만 믿으므로, 도는 동안은 그 앞에 새로 읽는다 */
const READ_MS = GO_FRESH_MS - 3 * 60_000

/** 검토의 다음 물음 앞에서 그 계정을 새로 읽기를 기다리는 시간 */
const SIDE_MS = 60_000

export abstract class EntrustedChats extends ArchiveLaterChats {
  /** 독립 검토의 물음마다 앞에서 돈을 다시 본다: 찾기와 확인 사이에 몇 분이 지난다. 검토의 코드는 고위험 파일이라 물음의 길에서 막는다 */
  constructor(...[deps, ledger]: ConstructorParameters<typeof ArchiveLaterChats>) {
    const runner = new Proxy(deps.runner, {
      get: (r, k, self) => {
        const side = r.side
        if (k !== 'side' || !side) return Reflect.get(r, k, self)
        return async (o: Parameters<typeof side>[0]) => { await this.sideOk(o.cwd); return side(o) }
      },
    })
    // 펼쳐 복사하면 그때그때 읽는 칸(limit)이 굳는다
    super(new Proxy(deps, { get: (d, k) => (k === 'runner' ? runner : Reflect.get(d, k)) }), ledger)
  }
  private async sideOk(cwd: string | undefined): Promise<void> {
    if (![...this.unitReviews].some(([id, r]) => r.running && this.chats.get(id)?.worktree === cwd)) return
    const from = Date.now()
    let no = this.entrust.paid()
    while (no?.asking && Date.now() - from < SIDE_MS) {
      this.entrust.refresh('review')
      await new Promise((r) => setTimeout(r, 500).unref())
      no = this.entrust.paid()
    }
    if (no) throw new Error(no.why)
  }
  /** 맡긴 조각의 대화는 돈이 들 수 있는 계정으로 깨우지 않는다 */
  protected override alarmBar(c: Stored): string | null | undefined {
    const no = c.entrust && this.entrust.paid(c.id)
    if (no?.asking) { this.entrust.refresh({ chat: c.id }); return null }
    return no?.why
  }

  private readonly unitReviews = new Map<string, { running: boolean; found: string[]; error?: string; unseen?: readonly string[]; doubt?: string }>()
  /** 다시 켜진 뒤의 검토는 entrust.ts가 정한다: 대화 파일에 적어 다시 돌리지 않는다 (12/28) */
  protected override unitReview(id: string): boolean { return !!this.unitReviews.get(id)?.running }
  /** 맡긴 조각의 독립 검토가 끝났나: 결과는 entrust.ts가 읽으므로 중앙을 깨우지 않는다 */
  protected takesReview(c: Stored, found: string[], error?: string, unseen: readonly string[] = [], d?: ReviewDoubt): boolean {
    if (!this.unitReviews.get(c.id)?.running) return false
    const doubt = [
      ...(d?.unread.length ? [t('검토자의 답에서 판정을 읽지 못함', 'the verdict could not be read from the reviewer\'s answer')] : []),
      ...(d?.dropped.length ? [t(`확인 단계가 뺀 심각한 지적 ${d.dropped.length}개: ${d.dropped[0]}`, `${d.dropped.length} severe findings dropped by the confirming step: ${d.dropped[0]}`)] : []),
    ].join(' · ')
    this.unitReviews.set(c.id, { running: false, found, ...(error && { error }), ...(unseen.length && { unseen }), ...(doubt && { doubt }) })
    return true
  }

  private unitLook(id: string): UnitLook {
    const c = this.chats.get(id)
    if (!c) return { chat: id, state: 'gone' }
    const card = waitCard(c), said = [...c.items].reverse().find((x) => x.kind === 'text')
    const last = lineOf(card ? card.summary : (c.state === 'error' && lastError(c.items)) || (said?.kind === 'text' ? said.text : ''), 160)
    const wait = c.jobs?.filter((j) => j.limit).at(-1), ci = c.pr ? c.ci : undefined
    const state: UnitLook['state'] = c.archived || c.machine || this.stoppedByUser(id) ? 'user'
      : pendingWait(c) ? 'limit'
        : card ? 'card'
          // 정리를 부탁한 대화(c.wrap)는 곧 다른 계정으로 옮겨 간다
          : LIVE.has(c.state) || c.pending?.length || c.tasks || c.wrap ? 'live'
            : wait?.state === 'failed' && c.state === 'error' ? 'stuck'
              : pendingAlarm(c) || ci === 'pending' ? 'rest' : 'idle'
    const talked = c.typedTurn && state === 'idle' ? Math.max(...c.items.map((x) => Date.parse(x.at)).filter(Number.isFinite)) : -Infinity
    const away = c.archived ? 'archived' as const : c.machine ? 'machine' as const : undefined
    return {
      chat: id, state, ...(away && { away }), ...(c.typedTurn && (state === 'live' || state === 'card') && { byUser: true as const }), ...(talked > 0 && { talked }), ...(c.merged && c.pr && { merged: { number: c.pr.number, sha: c.merged === 'merged' ? '' : c.merged } }), ...(c.pr && { pr: c.pr.number }), ...(ci && { ci }),
      ...(c.snap && { head: c.snap.head }), ...(card?.tool === `${MCP}${APP_MERGE}` && { mergeCard: true }), ...(state === 'stuck' ? wait?.summary && { last: wait.summary } : last && { last }),
    }
  }

  /** 새로 여는 앱 고치기 대화의 계정 */
  private appAccount(): AccountKey { return { kind: 'claude', id: this.deps.accounts?.claude?.forRole('app') ?? DEFAULT_ACCOUNT } }
  /** 돈이 들 수 있거나 확인하지 못했으면 그 이유. asking = 새로 읽으면 풀릴 수 있다 */
  private costly(a: AccountKey): { why: string; asking?: true } | undefined {
    const why = this.next_.whyOwn(a)
    return why === undefined ? undefined : { why, ...(this.next_.unread(a) && { asking: true as const }) }
  }
  private readLimits(ids: string[]): void { if (ids.length) this.deps.accounts?.claude?.refreshLimits(this.deps.runner.usage, undefined, READ_MS, undefined, ids) }
  /** 완료를 확인하는 대화의 계정과 한도 (appDocsCheck.ts accounts) */
  readonly doneCheck = {
    paid: () => { const a = this.appAccount(), no = this.costly(a); if (no?.asking) this.readLimits([a.id]); return no },
    rest: (id: string): 'wait' | { why: string } | undefined => {
      const c = this.chats.get(id), j = c?.jobs?.filter((x) => x.limit).at(-1)
      return !c || !j ? undefined : pendingWait(c) ? 'wait' : j.state === 'failed' && c.state === 'error' && j.summary ? { why: j.summary } : undefined
    },
  }

  /** 새 조각을 열 계정들: 앱 고치기 대화의 계정, 그다음 「이어서 할 계정」. Claude만. 여는 값과 옮기는 값은 같다 (upTo) */
  private unitAccounts(): (AccountKey & { upTo: number })[] {
    const own = this.appAccount()
    return [{ ...own, upTo: this.upToIn(own) }, ...this.next_.list().filter((a) => a.kind === 'claude' && a.id !== own.id)]
  }
  /** 독립 검토가 도는 계정: 대화의 계정이 아니라 기본 계정이다 (agentRunner.ts sideAnswer의 claudeEnv) */
  private reviewAccount(): AccountKey { return { kind: 'claude', id: this.deps.accounts?.claude?.base() ?? DEFAULT_ACCOUNT } }

  readonly entrust: EntrustChats = {
    open: async ({ spec, unit }, text, account, run) => {
      const got = await this.takeSpec({ spec, unit, text, account, agent: 'claude-code' }), c = got.opened ? this.chats.get(got.chat.id) : undefined
      if (c) { c.entrust = { spec, unit, run }; this.write(c) }
      return { chat: got.chat.id, opened: got.opened }
    },
    mine: ({ spec, unit }, run) => [...this.chats.values()].find((c) => c.entrust?.run === run && c.entrust.spec === spec && c.entrust.unit === unit)?.id,
    paid: (id) => {
      const a = id === undefined ? this.reviewAccount() : this.accountKey(this.must(id))
      return a ? this.costly(a) : { why: t('이 대화의 계정을 알 수 없음', 'the account of this conversation is not known') }
    },
    refresh: (who) => {
      const at = Date.now(), chat = typeof who === 'object' ? this.accountKey(this.must(who.chat)) : undefined
      // 다 쓴 계정은 다시 차는 때까지 읽지 않는다
      const all = who === 'open' ? this.unitAccounts().filter((a) => this.next_.room(a, a.upTo) || !((this.next_.freeAt(a, a.upTo) ?? 0) > at)) : who === 'review' ? [this.reviewAccount()] : chat ? [chat] : []
      this.readLimits(all.filter((a) => a.kind === 'claude').map((a) => a.id))
    },
    look: async (id) => this.unitLook(id),
    say: (id, line, prompt) => {
      super.send(id, { text: line, app: true }, prompt)
      this.markApp(this.must(id))
    },
    risk: async (id) => {
      const c = this.must(id), w = this.workOf(c)
      if (!w?.risk || !c.worktree || !c.branch) return 'unread'
      try { return (await w.risk(c.worktree, c.branch)) ? 'yes' : 'no' } catch { return 'unread' }
    },
    review: async (id) => {
      this.unitReviews.set(id, { running: true, found: [] })
      const start = this.startReview({ id, hold: true })
      // 합치기를 한 번 거절한 검토는 지적이 없어도 끝을 알린다 (agentCentralReview.ts blocked): 끝을 보류가 아니라 결과로 안다
      try { this.refuseHeld(id) } catch { /* 거절이 뜻한 것이다 */ }
      try { await start } catch (e) { this.unitReviews.delete(id); throw e }
    },
    reviewed: (id) => this.unitReviews.get(id),
    release: (id) => { if (this.unitReviews.get(id)?.running && this.held(id)) this.hold(id, false) },
    // 상태 파일을 잃었을 때만 부른다: 어느 실행이 마지막이었는지 모르므로, 앞서 끝난 실행의 대화도 함께 끈다
    quietAll: () => { for (const c of [...this.chats.values()]) if (c.entrust && !c.typedTurn) this.entrust.quiet(c.id) },
    over: (run) => { for (const c of this.chats.values()) if (c.entrust?.run === run) { c.entrust.over = true; this.write(c) } },
    quiet: (id, stop) => {
      const c = this.chats.get(id)
      if (!c) return
      if (stop) this.stop(id, stop === 'user' ? 'user' : undefined)
      const wait = pendingWait(c), alarm = pendingAlarm(c)
      if (wait) void this.stopJob(id, wait.id).catch(() => undefined)
      if (alarm) void this.stopJob(id, alarm.id).catch(() => undefined)
    },
    account: () => {
      const all = this.unitAccounts()
      const why = all.map((a) => (this.next_.room(a, a.upTo) ? this.next_.whyOwn(a) ?? this.next_.why(a) : t(`${a.upTo}%까지 썼거나 한도에 걸림`, `used up to ${a.upTo}% or at its limit`)))
      const i = why.indexOf(undefined)
      return i < 0 ? { why: t(`쓸 수 있는 계정이 없음 (${all.map((a, n) => `${this.next_.name(a)}: ${why[n]}`).join(' · ')})`, `No account can be used (${all.map((a, n) => `${this.next_.name(a)}: ${why[n]}`).join(' · ')})`), ...(all.some((a) => this.next_.room(a, a.upTo) && this.next_.unread(a)) && { asking: true as const }) } : { id: all[i]!.id }
    },
    usage: () => this.unitAccounts().flatMap((a) => { const used = this.next_.used(a); return used === undefined ? [] : [{ id: a.id, name: this.next_.name(a), used }] }),
  }
}
