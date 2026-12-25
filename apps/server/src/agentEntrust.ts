/**
 * 맡긴 명세(entrust.ts)가 쓰는 대화의 일 (명세 137 PR 2): 조각의 대화를 열고, 지금 어떤지 보고, 이어서 하라고 말하고, 독립 검토를 부른다.
 * 여는 것은 맡기기(agentTake.ts takeSpec), 한도에서 잇는 것은 agentNextChats.ts, 검토는 agentCentralReview.ts의 것을 그대로 쓴다. 허락 카드에는 답하지 않는다
 */
import { pendingAlarm } from './agentAlarm.js'
import { lastError } from './agentBoard.js'
import { LIVE, waitCard, type Stored } from './agentChatsBase.js'
import { ConfirmChats } from './agentConfirmCard.js'
import { lineOf, pendingWait } from './agentJobs.js'
import { GO_FRESH_MS } from './agentLimits.js'
import { APP_MERGE, MCP } from './agentPolicy.js'
import { DEFAULT_ACCOUNT } from '@rw/core/contract/claudeAccounts'
import type { EntrustChats, UnitLook } from './entrust.js'
import { t } from './i18n.js'
import type { AccountKey } from './nextAccounts.js'

/** 추가 사용량의 답은 GO_FRESH_MS 동안만 믿으므로, 도는 동안은 그 앞에 새로 읽는다 */
const READ_MS = GO_FRESH_MS - 3 * 60_000

export abstract class EntrustedChats extends ConfirmChats {
  private readonly unitReviews = new Map<string, { running: boolean; found: string[]; error?: string }>()
  /** 맡긴 조각의 독립 검토가 끝났나: 결과는 entrust.ts가 읽으므로 중앙을 깨우지 않는다 */
  protected takesReview(c: Stored, found: string[], error?: string): boolean {
    if (!this.unitReviews.get(c.id)?.running) return false
    this.unitReviews.set(c.id, { running: false, found, ...(error && { error }) })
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
    const away = c.archived ? 'archived' as const : c.machine ? 'machine' as const : undefined
    return {
      chat: id, state, ...(away && { away }), ...(c.typedTurn && (state === 'live' || state === 'card') && { byUser: true as const }), ...(c.merged && c.pr && { merged: { number: c.pr.number, sha: c.merged === 'merged' ? '' : c.merged } }), ...(c.pr && { pr: c.pr.number }), ...(ci && { ci }),
      ...(c.snap && { head: c.snap.head }), ...(card?.tool === `${MCP}${APP_MERGE}` && { mergeCard: true }), ...(state === 'stuck' ? wait?.summary && { last: wait.summary } : last && { last }),
    }
  }

  /** 새 조각을 열 계정들: 앱 고치기 대화의 계정, 그다음 「이어서 할 계정」. Claude만. 여는 값과 옮기는 값은 같다 (upTo) */
  private unitAccounts(): (AccountKey & { upTo: number })[] {
    const own: AccountKey = { kind: 'claude', id: this.deps.accounts?.claude?.forRole('app') ?? DEFAULT_ACCOUNT }
    return [{ ...own, upTo: this.upToIn(own) }, ...this.next_.list().filter((a) => a.kind === 'claude' && a.id !== own.id)]
  }
  /** 독립 검토가 도는 계정: 대화의 계정이 아니라 기본 계정이다 (agentRunner.ts sideAnswer의 claudeEnv) */
  private reviewAccount(): AccountKey { return { kind: 'claude', id: this.deps.accounts?.claude?.base() ?? DEFAULT_ACCOUNT } }
  private askedAt = 0

  readonly entrust: EntrustChats = {
    open: async ({ spec, unit }, text, account, run) => {
      const got = await this.takeSpec({ spec, unit, text, account, agent: 'claude-code' }), c = got.opened ? this.chats.get(got.chat.id) : undefined
      if (c) { c.entrust = { spec, unit, run }; this.write(c) }
      return { chat: got.chat.id, opened: got.opened }
    },
    mine: ({ spec, unit }, run) => [...this.chats.values()].find((c) => c.entrust?.run === run && c.entrust.spec === spec && c.entrust.unit === unit)?.id,
    paid: (id) => {
      const a = id === undefined ? this.reviewAccount() : this.accountKey(this.must(id))
      if (!a) return { why: t('이 대화의 계정을 알 수 없음', 'the account of this conversation is not known') }
      const why = this.next_.whyOwn(a)
      return why === undefined ? undefined : { why, ...(this.next_.unread(a) && { asking: true as const }) }
    },
    refresh: () => {
      const all = [...this.unitAccounts(), this.reviewAccount()], at = Date.now()
      // 읽지 못해 미뤄 둔 계정도 다시 읽게 하되, 읽기마다 Claude Code를 띄우므로 이따금만
      if (at - this.askedAt >= GO_FRESH_MS / 4 && all.some((a) => this.next_.unread(a))) { this.askedAt = at; this.next_.askSoon(all) }
      this.deps.accounts?.claude?.refreshLimits(this.deps.runner.usage, undefined, READ_MS)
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
      const why = all.map((a) => this.next_.whyOwn(a) ?? this.next_.why(a) ?? (this.next_.room(a, a.upTo) ? undefined : t(`${a.upTo}%까지 썼거나 한도에 걸림`, `used up to ${a.upTo}% or at its limit`)))
      const i = why.indexOf(undefined)
      return i < 0 ? { why: t(`쓸 수 있는 계정이 없음 (${all.map((a, n) => `${this.next_.name(a)}: ${why[n]}`).join(' · ')})`, `No account can be used (${all.map((a, n) => `${this.next_.name(a)}: ${why[n]}`).join(' · ')})`) } : { id: all[i]!.id }
    },
    usage: () => this.unitAccounts().flatMap((a) => { const used = this.next_.used(a); return used === undefined ? [] : [{ id: a.id, name: this.next_.name(a), used }] }),
  }
}
