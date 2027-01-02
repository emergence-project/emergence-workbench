/** 앱 고치기 대화의 PR 올리기와 CI 보기 (agentChats.ts에서 나눔). 에이전트의 app_submit · app_checks가 부른다. 합치기(app_merge)는 agentCentralReview.ts에 있다 */
import { APP_RID, type AppChecks, type AppSubmitBody, type AppSubmitted, type AppSynced, type PrCloseBody, type PrClosed, type PrCommentBody, type PrCommented } from '@rw/core/contract/agentChats'
import type { AppDocRetried, SpecAskBody, SpecAsked } from '@rw/core/contract/appDocs'
import { SPEC_PATH, specLinkOf, withSpecLine } from '@rw/core/contract/agentWork'
import { specHeld } from './agentWork.js'
import { newPrRound, notStarted, type AppWork } from './appWorktree.js'
import { refreshBranchFiles } from './branchFiles.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import { CHECK_EVERY_MS, now, rowOf, type Stored } from './agentChatsBase.js'
import { NO_CHECKS_MS, NO_PR_MS, RECHECK_MS, setCi, startCi } from './agentCi.js'
import { AgentChatsSide } from './agentChatsSide.js'
import { closeNow } from './prClose.js'
import { commentNow } from './prComment.js'
import { refuseRawAsks } from './specAskGuard.js'
import type { SpecTalks } from './specTalks.js'

/** PR의 명세 줄을 앱이 채운다 (명세 133 PR 4): 에이전트가 적었으면 그대로, 없으면 이 대화가 맡은 명세로. 맡은 명세가 하나로 정해지지 않으면 적지 않는다 */
function specBody(c: Stored, body: string): string {
  const spec = specLinkOf(body) ? undefined : specHeld(c)
  return spec && SPEC_PATH.test(spec) ? withSpecLine(body, { spec }) : body
}

export abstract class AgentChatsAppPr extends AgentChatsSide {
  /** 올린 PR(next)을 대화에 적기 바로 앞: 피드백 대화가 앞서 합친 PR을 남긴다 (agentFeedbackTick.ts) */
  protected beforePr(_c: Stored, _next: number): void { /* 피드백이 없는 앱 */ }

  /** 앱 고치기 대화: 바뀐 것을 커밋해 올리고 PR을 연다 (에이전트의 app_submit. 허락 판정은 judge가 이미 했다) */
  async appSubmit(id: string, b: AppSubmitBody): Promise<AppSubmitted> {
    const { c, w } = this.appOf(id)
    const sent = new Set(c.claims)
    if (this.specTalks && !c.scope.app) await refuseRawAsks(c.worktree!, c.branch!, this.specTalks)
    const pr = await w.submit(c.worktree!, c.branch!, { title: b.title, body: specBody(c, b.body), ...(b.draft && { draft: true }), ...((c.agent ?? 'claude-code') !== 'claude-code' && !c.isolated && { unboxed: true }) })
    this.beforePr(c, pr.number)
    c.pr = { number: pr.number, url: pr.url }; startCi(c, now()); newPrRound(c)
    // 올린 파일은 「지금 고치는 중」에서 뺀다 (12/27 피드백 「파일 잠금」): 합칠 때까지는 열린 PR(branchFiles)이 잡고, 합치면 같은 차례가 이어져도 풀린다.
    // 올린 뒤 다시 고치면 다시 잡는다. 빌린 프로젝트의 파일(`프로젝트:파일`)은 이 PR에 들지 않아 그대로 둔다
    c.claims = c.claims.filter((f) => !sent.has(f) || f.includes(':'))
    this.touch(c) // PR 번호와 푼 잠금을 먼저 적는다: 아래에서 main을 받는 사이 앱이 꺼져도 남게
    await refreshBranchFiles(c, { fetch: true })
    this.touch(c)
    return pr
  }

  /** CI를 묻고 대화에 적는다. 묻는 사이에 새로 올렸으면 앞 커밋의 결과라 적지 않는다. 대화의 바뀐 때(목록 차례)는 그대로 둔다 */
  private async readCi(c: Stored, w: AppWork): Promise<AppChecks> {
    const since = c.ciSince
    this.ciAsked.set(c.id, Date.now())
    const r = await w.checks(c.worktree!, c.branch!)
    if (c.pr && r.pr !== undefined && c.ciSince === since && this.chats.get(c.id) === c && setCi(c, r)) { this.write(c); this.deps.notify(rowOf(c)) }
    return r
  }

  /** 대화마다 CI를 마지막으로 물은 때: 끝난 CI를 다시 묻는 간격을 잰다. 저장하지 않는다 (앱을 다시 켜면 그때부터 센다) */
  protected ciAsked = new Map<string, number>()

  /** CI를 묻고 적되, 끝날 수 없는 CI 줄은 거둔다. 1분마다 도는 두 곳(tickCi, 중앙의 하위 대화를 보는 tickCentral)이 함께 쓴다 */
  protected async followCi(c: Stored, w: AppWork): Promise<AppChecks> {
    const since = c.ciSince, was = c.ci, r = await this.readCi(c, w)
    const age = Date.now() - Date.parse(since ?? c.created)
    // 열린 PR이 없다 (합치지 않고 닫음, 끝난 뒤에 닫은 것도): CI 줄을 거두고 더 묻지 않는다
    const closed = r.pr === undefined && age > NO_PR_MS
    // PR은 열려 있는데 걸린 검사가 오래 하나도 없다: 끝나지 않을 「도는 중」을 거두고 더 묻지 않는다 (1분마다 gh를 부르기만 했다)
    // A finished line that reads empty once (a new head commit whose checks are not queued yet) first goes back to pending; it is dropped only when the next read is empty too
    const none = was === 'pending' && r.pr !== undefined && !r.done && !r.checks.length && age > NO_CHECKS_MS
    if ((closed || none) && c.ciSince === since && this.chats.get(c.id) === c) { delete c.ci; delete c.ciFailed; this.ciAsked.delete(c.id); this.write(c); this.deps.notify(rowOf(c)) }
    return r
  }

  /**
   * 1분마다: CI가 도는 PR의 결과를 본다. 지금 중앙의 하위 대화는 tickCentral이 본다.
   * 끝난 CI는 PR이 열려 있는 동안 RECHECK_MS마다 다시 묻는다: 실패한 검사를 GitHub에서 다시 돌리거나 검사가 늦게 걸려도 줄이 따라온다
   * (그 전에는 끝난 CI를 새로 올릴 때까지 묻지 않아, 다시 돌려 통과해도 줄이 「실패」로 남았다)
   */
  async tickCi(): Promise<void> {
    const at = Date.now()
    for (const id of [...this.ciAsked.keys()]) if (!this.chats.has(id)) this.ciAsked.delete(id)
    const watched = (c: Stored) => {
      const p = c.parent ? this.chats.get(c.parent) : undefined
      if (!c.ci || !c.pr || c.merged || c.archived || !c.worktree || !c.branch || (p && !p.archived && !p.retired)) return false
      if (c.ci === 'pending') return true
      const last = this.ciAsked.get(c.id)
      if (last === undefined) { this.ciAsked.set(c.id, at); return false }
      return at - last >= RECHECK_MS
    }
    for (const c of [...this.chats.values()].filter(watched)) {
      const w = this.workOf(c)
      if (!w) continue
      try { await this.followCi(c, w) } catch { /* gh · git 오류는 다음 차례에 다시 본다 */ }
    }
  }

  /** 앱 고치기 대화: 최신 main과 꾸러미를 작업 폴더에 넣는다 (에이전트의 app_sync) */
  async appSync(id: string): Promise<AppSynced> {
    const { c, w } = this.appOf(id)
    if (!w.sync) throw new WorkbenchError(400, t('이 앱에서는 쓰지 않습니다', 'Not available for this app'))
    return w.sync(c.worktree!, c.branch!)
  }

  /** 앱 저장소의 PR을 닫는다 (에이전트의 pr_close, prClose.ts): 사용자가 이 대화의 허락 카드에서 허락한 PR만. 허락은 한 번 쓰고 지운다 */
  async prClose(id: string, b: PrCloseBody): Promise<PrClosed> {
    const c = this.must(id)
    try { return await closeNow(c, this.closePrs, b) } finally { this.touch(c) }
  }
  /** 앱 저장소의 PR에 댓글을 단다 (에이전트의 pr_comment, prComment.ts): 사용자가 이 대화의 카드에서 보고 허락한 글만, 한 번 */
  async prComment(id: string, b: PrCommentBody): Promise<PrCommented> {
    const c = this.must(id)
    try { return await commentNow(c, this.commentPrs, b) } finally { this.touch(c) }
  }

  /** 막힌 앱 문서 PR의 다시 시도 (길이 정한다). 앱 저장소에 PR을 열지 않는 앱에는 없다 */
  retryDocPr?: (number: number) => Promise<AppDocRetried>
  /** 에이전트의 doc_pr_retry: 이 앱을 고치는 대화만, 읽기만이거나 계획을 승인하기 전이면 거절한다. 중앙은 agentCentralBase.ts docRetryCentral */
  async docRetry(id: string, number: number): Promise<AppDocRetried> {
    const c = this.must(id)
    if (c.rid !== APP_RID || c.scope.kind !== 'app' || c.scope.app) throw new WorkbenchError(403, t('이 앱을 고치는 대화와 중앙만 다시 시도합니다', 'Only a conversation that fixes this app, or Central, can retry it'))
    if (c.archived) throw new WorkbenchError(409, t('보관한 대화입니다', 'This conversation is archived'))
    if (c.write === 'read') throw new WorkbenchError(403, t('읽기만 하는 대화라 다시 시도하지 않습니다', 'This conversation is read-only, so it cannot retry'))
    return this.retryDoc(c, number)
  }
  /** 명세의 물음을 개인 저장소에 적는 길 (routes/appDocs.ts가 채운다. PR을 열지 않는 앱에는 없다) */
  specTalks?: Pick<SpecTalks, 'ask' | 'entry'> | undefined
  /** 에이전트의 spec_ask: 이 앱을 고치는 대화만, 읽기만이거나 계획을 승인하기 전이면 거절한다 */
  specAsk(id: string, b: SpecAskBody): SpecAsked {
    const c = this.must(id)
    if (c.rid !== APP_RID || c.scope.kind !== 'app' || c.scope.app) throw new WorkbenchError(403, t('이 앱을 고치는 대화만 명세의 물음을 적습니다', 'Only a conversation that fixes this app can write a question in a spec'))
    if (c.archived) throw new WorkbenchError(409, t('보관한 대화입니다', 'This conversation is archived'))
    if (c.write === 'read') throw new WorkbenchError(403, t('읽기만 하는 대화라 물음을 적지 않습니다', 'This conversation is read-only, so it cannot write a question'))
    if (c.mode === 'plan' && !c.planOk) throw new WorkbenchError(403, t('계획을 승인하기 전이라 물음을 적지 않습니다', 'Not written before the plan is approved'))
    if (!this.specTalks) throw new WorkbenchError(404, t('이 앱은 명세를 고치지 않습니다', 'This app does not change specs'))
    return this.specTalks.ask(b, id)
  }
  protected async retryDoc(c: Stored, number: number): Promise<AppDocRetried> {
    if (c.mode === 'plan' && !c.planOk) throw new WorkbenchError(403, t('계획을 승인하기 전이라 다시 시도하지 않습니다', 'Not retried before the plan is approved'))
    if (!this.retryDocPr) throw new WorkbenchError(404, t('이 앱은 앱 저장소에 PR을 열지 않습니다', 'This app does not open PRs in the app repository'))
    return this.retryDocPr(number)
  }

  /**
   * 앱 고치기 대화: 그 PR의 CI (에이전트의 app_checks). wait분(최대 10) 동안 끝날 때까지 기다릴 수 있다:
   * 에이전트가 sleep으로 기다리거나 되풀이해 묻느라 차례를 쓰지 않게 (10/22). 대화를 멈추면 그때까지의 결과를 돌려준다
   */
  async appChecks(id: string, wait = 0, every = CHECK_EVERY_MS): Promise<AppChecks> {
    const { c, w } = this.appOf(id)
    const until = Date.now() + Math.min(Math.max(wait, 0), w.profile?.ciWaitMin ?? 10) * 60_000
    for (;;) {
      const r = await this.readCi(c, w)
      if (r.done || Date.now() + every > until || !this.aborts.has(id)) return wait && !r.done ? notStarted(r, w.profile?.selfHosted) : r
      await new Promise((ok) => setTimeout(ok, every))
    }
  }

  private appOf(id: string): { c: Stored; w: AppWork } {
    const c = this.must(id)
    const w = this.workOf(c)
    if (!w) throw new WorkbenchError(400, t('앱 고치기 대화가 아닙니다', 'Not an app conversation'))
    if (!c.worktree || !c.branch) throw new WorkbenchError(409, t('작업 폴더를 아직 만들지 않았습니다', 'The work folder is not ready yet'))
    return { c, w }
  }
}
