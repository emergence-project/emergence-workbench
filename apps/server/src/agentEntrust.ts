/**
 * 맡긴 명세(entrust.ts)가 쓰는 대화의 일 (명세 137 PR 2): 조각의 대화를 열고, 지금 어떤지 보고, 이어서 하라고 말하고, 독립 검토를 부른다.
 * 여는 것은 맡기기(agentTake.ts takeSpec), 한도에서 잇는 것은 agentNextChats.ts, 검토는 agentCentralReview.ts의 것을 그대로 쓴다. 허락 카드에는 답하지 않는다
 */
import { pendingAlarm } from './agentAlarm.js'
import { lastError } from './agentBoard.js'
import { LIVE, waitCard, type Stored } from './agentChatsBase.js'
import { ConfirmChats } from './agentConfirmCard.js'
import { lineOf, pendingWait } from './agentJobs.js'
import { APP_MERGE, MCP } from './agentPolicy.js'
import { DEFAULT_ACCOUNT } from '@rw/core/contract/claudeAccounts'
import type { EntrustChats, UnitLook } from './entrust.js'
import { t } from './i18n.js'
import type { AccountKey } from './nextAccounts.js'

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
    return {
      chat: id, state, ...(c.merged && c.pr && { merged: { number: c.pr.number, sha: c.merged === 'merged' ? '' : c.merged } }), ...(c.pr && { pr: c.pr.number }), ...(ci && { ci }),
      ...(c.snap && { head: c.snap.head }), ...(card?.tool === `${MCP}${APP_MERGE}` && { mergeCard: true }), ...(state === 'stuck' ? wait?.summary && { last: wait.summary } : last && { last }),
    }
  }

  /** 새 조각을 열 계정들: 앱 고치기 대화의 계정, 그다음 「이어서 할 계정」. Claude만 */
  private unitAccounts(): (AccountKey & { upTo: number })[] {
    const list = this.next_.list().filter((a) => a.kind === 'claude'), own = this.deps.accounts?.claude?.forRole('app') ?? DEFAULT_ACCOUNT
    return [list.find((a) => a.id === own) ?? { kind: 'claude' as const, id: own, upTo: 100 }, ...list.filter((a) => a.id !== own)]
  }

  readonly entrust: EntrustChats = {
    open: async ({ spec, unit }, text, account) => {
      const got = await this.takeSpec({ spec, unit, text, account, agent: 'claude-code' })
      return { chat: got.chat.id, opened: got.opened }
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
      try { await this.startReview({ id, hold: true }) } catch (e) { this.unitReviews.delete(id); throw e }
    },
    reviewed: (id) => {
      const r = this.unitReviews.get(id)
      // 지적이 없으면 알림 없이 보류만 풀린다 (agentCentralReview.ts startReview)
      if (r?.running && !this.held(id)) r.running = false
      return r
    },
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
      if (this.next_.stale(all)) this.next_.askSoon(all)
      const why = all.map((a) => this.next_.whyOwn(a) ?? this.next_.why(a) ?? (this.next_.room(a, a.upTo) ? undefined : t(`${a.upTo}%까지 썼거나 한도에 걸림`, `used up to ${a.upTo}% or at its limit`)))
      const i = why.indexOf(undefined)
      return i < 0 ? { why: t(`쓸 수 있는 계정이 없음 (${all.map((a, n) => `${this.next_.name(a)}: ${why[n]}`).join(' · ')})`, `No account can be used (${all.map((a, n) => `${this.next_.name(a)}: ${why[n]}`).join(' · ')})`) } : { id: all[i]!.id }
    },
    usage: () => this.unitAccounts().flatMap((a) => { const used = this.next_.used(a); return used === undefined ? [] : [{ id: a.id, name: this.next_.name(a), used }] }),
  }
}
