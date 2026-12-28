/**
 * 피드백 · 앱 고치기 대화 돌보기 (1분마다, routes/agentChats.ts): CI · 합치기 · 반영됨 · 끝난 대화 보관 · 저절로 맡기기.
 * 끝난 대화의 작업 폴더 치우기(tidyWorktrees, 10분마다)도 여기에.
 * 피드백 맡기기(handOff)와 처리 기록(feedbackAnswer)도 여기에. agentChats.ts가 길어 나눴다. CentralChats(agentCentral.ts)가 이 클래스를 잇는다
 */
import fs from 'node:fs'
import path from 'node:path'
import { agentTurnReasons, agentTurns, feedbackRests, localDate, localTime, turnStart } from '@rw/core'
import { APP_RID, type AgentFeedbackAnswerBody, type AgentFeedbackTaken, type Chat, type FeedbackAnswerBody, type FeedbackAnswered } from '@rw/core/contract/agentChats'
import { RECHECK_MS } from './agentCi.js'
import { waitsForUser } from './agentDoneWait.js'
import { LIVE, handedAt, lastTouched, type Stored } from './agentChats.js'
import type { AgentChatsDeps, SendBody } from './agentChatsBase.js'
import { FeedbackWaitChats, mark } from './feedbackWaitChats.js'
import { refreshBranchFiles } from './branchFiles.js'
import { feedbackAgainPrompt } from './agentPrompts.js'
import { answerMockups, listAllFeedback, setFeedbackReview, writeFeedbackAnswer, type FeedbackListItem } from './feedback.js'
import { MOCKUP_FILE, dropMockups } from './feedbackMockups.js'
import { handOffPlan, keysOf } from './feedbackGroups.js'
import { unconfirmedAnswerError, withVerdict } from './feedbackGate.js'
import { feedbackVerdictError } from './feedbackVerdict.js'
import { claimSince, claimedElsewhere, readClaims, releaseClaims, writeClaim } from './feedbackClaims.js'
import { checkWait } from './feedbackWaits.js'
import { currentPr, keepPr, resultNumber } from './feedbackResultPr.js'
import { riskFilesLine, unreadOnly, type MergeRisk } from './highRisk.js'
import { HERE, t } from './i18n.js'
import { noteError } from './appHistory.js'
import { MergeStuck } from './mergeStuck.js'
import { prLanded } from './protectedList.js'
import { WorkbenchError } from './workbench.js'
import { fixedByPr, prInAppOrThrow, resultsInApp } from './feedbackFixedBy.js'
import { appWithStateError, freshAppMarks, pickSpec } from './feedbackSpec.js'

/** 화면이 아는 피드백 그림 경로 (feedback/ 기준) */
const FEEDBACK_PICTURE = new RegExp(`^pictures/${MOCKUP_FILE}$`, 'u')
const now = () => new Date().toISOString()
/** 바뀐 파일 목록을 읽지 못했을 때 알리기 전에 조용히 다시 읽는 횟수 (1분마다 한 번) */
const UNREAD_RETRIES = 2

export class FeedbackChats extends FeedbackWaitChats {
  /** 피드백 그림 창에서 붙인 그림 (12/23): 화면은 피드백 폴더 기준 경로만 알므로, 에이전트가 읽을 수 있게 그 폴더째로 바꾼다 */
  override send(id: string, m: SendBody, prompt?: string): Chat {
    const dir = this.deps.feedback?.dir
    // 피드백을 맡은 대화에서만 (명세 131): 다른 대화의 pictures/는 그 저장소의 폴더다
    if (!dir || !m.attach?.some((a) => FEEDBACK_PICTURE.test(a.ref)) || !keysOf(this.must(id)).length) return super.send(id, m, prompt)
    return super.send(id, { ...m, attach: m.attach.map((a) => (a.kind === 'file' && FEEDBACK_PICTURE.test(a.ref) ? { ...a, ref: path.join(dir, a.ref) } : a)) }, prompt)
  }

  /** 새 PR을 올려도 앞 PR을 잊지 않는다: 처리 기록의 결과가 어느 PR인지 가린다 (feedbackResultPr.ts) */
  protected override beforePr(c: Stored, next: number): void { if (c.feedback) keepPr(c, next) }

  /** 중앙이 깊은 검토 동안 보류한 PR이면 그 까닭 (agentCentralReview.ts): 저절로 합치지 않는다 */
  protected held(_id: string): string | undefined { return undefined }

  /** 고위험 PR을 저절로 합치지 않았다 (중앙이 있으면 깨운다, agentCentral.ts) */
  protected riskHeld(_c: Stored, _risk: MergeRisk): void { /* 중앙 대화가 없는 앱 */ }

  /** 저절로 합치기가 잇달아 실패했다 (중앙이 있으면 깨운다, agentCentral.ts) */
  protected mergeFailed(_c: Stored, _why: string, _refused: boolean): void { /* 중앙 대화가 없는 앱 */ }

  /** 합치지 못한 까닭을 PR마다 한 번 알린다 (12/27, mergeStuck.ts): 전에는 오류와 보류를 말없이 넘겼다 */
  private stuck = new MergeStuck()
  private stuckLine(c: Stored, text: string): void { this.must(c.id).items.push({ kind: 'text', at: now(), text }); this.touch(c) }
  /** at: merge = 저절로 합쳐도 되는 PR로 가려진 뒤의 오류. check = 그 앞의 확인에서 난 오류라 고위험인지 아직 모른다: 합치라는 말도, 중앙 깨우기도 하지 않는다 */
  private mergeError(c: Stored, at: 'check' | 'merge', e: unknown): void {
    const r = this.stuck.failed(c, at, e)
    if (!r) return
    this.stuckLine(c, r.text)
    noteError({ kind: 'job', title: `피드백 PR 합치기: ${r.why}`, text: e instanceof Error ? e.stack ?? e.message : r.why, chat: c.id })
    if (at === 'merge') this.mergeFailed(c, r.why, r.refused)
  }

  /** 바뀐 파일 목록을 잇달아 읽지 못한 횟수 (대화 → 수, 읽히면 지운다) */
  private riskMiss = new Map<string, number>()

  /** 고위험 PR이라 저절로 합치지 않음 (12/1, highRisk.ts): 끝 커밋마다 한 번 그 대화에 한 줄을 남기고 중앙에 알린다 */
  private riskWaits(c: Stored, risk: MergeRisk): void {
    // 걸린 파일 없이 목록만 읽지 못한 것 (12/1 독립 검토): 한때의 읽기 실패일 수 있어 다음 두 번(분)은 조용히 다시 읽고, 그래도 못 읽으면 다른 글로 알린다.
    // 그 사이에도 합치지 않는다. 읽히면 고위험이 아닌 PR은 전처럼 합쳐지고, 고위험이면 아래 글로 알린다
    if (unreadOnly(risk)) {
      const n = (this.riskMiss.get(c.id) ?? 0) + 1
      this.riskMiss.set(c.id, n)
      const sig = `unread:${risk.head}`
      if (n <= UNREAD_RETRIES || c.riskSeen === sig) return
      c.riskSeen = sig
      this.must(c.id).items.push({ kind: 'text', at: now(), text: t(
        `PR이 바꾼 파일을 읽지 못해 합치지 않았습니다 (#${risk.number}). 고위험 영역을 고쳤는지 알 수 없습니다. 1분마다 다시 읽는 중이고, 읽히면 이어 갑니다.`,
        `The files this pull request changes could not be read, so the app did not merge it (#${risk.number}). Whether it touches a high-risk area is unknown. The app reads again every minute and carries on once it can.`) })
      this.touch(c)
      this.riskHeld(c, risk)
      return
    }
    this.riskMiss.delete(c.id)
    const sig = risk.head
    if (c.riskSeen === sig) return
    c.riskSeen = sig
    this.must(c.id).items.push({ kind: 'text', at: now(), text: t(
      `고위험 영역을 고친 PR이라 저절로 합치지 않았습니다 (#${risk.number}: ${riskFilesLine(risk)}). 독립 검토와 사용자 승인을 기다립니다. 승인은 이 대화가 PR 합치기(app_merge)를 부를 때 뜨는 허락 카드에서 사용자만 합니다.`,
      `This pull request touches a high-risk area, so the app did not merge it by itself (#${risk.number}: ${riskFilesLine(risk)}). It waits for an independent review and the user's approval: only the user approves, on the card that opens when this conversation calls app_merge.`) })
    this.touch(c)
    this.riskHeld(c, risk)
  }

  /** GitHub을 마지막으로 확인한 때와 그때의 모습 (대화 → 값). 저장하지 않는다: 앱을 다시 켜면 바로 확인한다 */
  private ghAsked = new Map<string, { at: number; sig: string }>()

  /**
   * 이번 차례에 그 대화의 PR을 GitHub에서 확인하나 (12/26): 검사가 도는 PR은 1분마다, 나머지는 RECHECK_MS(10분)마다.
   * 새로 올림 · 검사가 끝남 · 사용자의 승인 · 합치기 설정 · 보류 · 차례가 끝남처럼 앱이 아는 것이 바뀌면(sig) 10분을 기다리지 않는다
   */
  private asksGithub(c: Stored, sig: string): boolean {
    const last = this.ghAsked.get(c.id), at = Date.now()
    // 보관한 대화의 「도는 중」은 더 고쳐지지 않는 옛 값이다 (agentChatsAppPr.ts tickCi)
    if ((c.ci !== 'pending' || c.archived) && last?.sig === sig && at - last.at < RECHECK_MS) return false
    this.ghAsked.set(c.id, { at, sig })
    return true
  }

  /**
   * 피드백 대화 돌보기 (1분마다. GitHub은 asksGithub이 정한 때만, 설정 › 에이전트 "앱 피드백"):
   * 1. 맡은 대화의 PR이 CI 빨강이면 실패 기록을 그 대화에 다시 보내 고치게 한다 (두 번까지).
   * 2. CI 초록이면 설정대로 합친다: green = 바로, approved = 사용자가 그 답을 승인한 뒤, never = 합치지 않음.
   *    사용자가 손으로 합친 PR도 합친 것으로 본다 (prMerged).
   * 3. 합친 커밋이 지금 도는 앱에 들어오면 shipped (상단바 "#n 반영됨").
   *    main과 부딪혀 합치지 못하면 그 대화에 main을 받아 풀라고 한 번 보낸다.
   * 4. 저절로 맡기기(instant)면 pickFeedback.
   * 5. 끝난 대화는 저절로 보관한다 (closeDone): 합친 커밋이 앱에 들어왔고(shipped) 사용자가 확인했을 때.
   *    앱 고치기 대화는 사용자가 PR을 합친 것이, 피드백 대화는 그 답을 승인한 것이 확인이다
   *    (PR 없이 끝난 답은 승인만으로, 다른 대화의 PR로 반영한 답은 그 PR이 앱에 들어온 뒤)
   */
  async tickFeedback(): Promise<void> {
    const app = this.deps.app
    const fb = this.deps.feedback
    const s = this.deps.settings?.()
    if (!app || !fb || !s) return
    const items = new Map(listAllFeedback(fb.dir).map((e) => [e.key, e]))
    // 일하는 중인 대화도 합쳤는지는 본다 (12/25 피드백 「파일 잠금」): 전에는 빼서, PR을 합친 뒤 그 대화가 일하는 동안 merged가 적히지 않아
    // 고친 파일을 계속 잡았다(claimedBy). 합침을 적는 것 말고는(반영됨 · 보관 · CI · 합치기) 차례가 끝난 뒤에 한다
    const watched = (x: Stored) => (LIVE.has(x.state) ? !!x.pr && !x.merged : true) && (!!x.feedback || x.scope.kind === 'app' && !!x.pr && !x.archived && !x.closed)
    for (const id of [...this.ghAsked.keys()]) if (!this.chats.has(id)) this.ghAsked.delete(id)
    for (const c of [...this.chats.values()].filter(watched)) {
      const live = LIVE.has(c.state)
      // 옛 묶음 대화(11/19 ~ 12/2)는 모든 항목을 승인해야 승인으로 본다
      const es = keysOf(c).map((k) => items.get(k))
      const approved = es.length > 0 && es.every((e) => !!e?.review && e.review.verdict === '승인' && (!e.status?.handled_at || e.review.at > e.status.handled_at))
      const approvedAt = approved ? es.map((e) => e!.review!.at).sort().at(-1) : undefined
      // 승인한 처리가 다른 PR만 결과로 적었으면(그 뒤에 연 PR 등) 이 PR의 승인이 아니다. 여러 항목 가운데 하나라도 이 PR을 적었으면 승인이다 (12/27 독립 검토)
      const results = es.map((e) => e?.status?.commit), other = results.includes(`#${c.pr?.number}`) ? undefined : results.find(Boolean)
      // passed = 검사가 통과했다 (지난 차례에 본 것도), ours = 보류 · 고위험 · 다른 결과 · 설정을 모두 지나 앱이 저절로 합치려는 PR
      let passed = c.ci === 'passed', ours = false, failed = false
      try {
        // 앱 고치기 대화는 저절로 합치지 않으므로, 사용자가 합쳤는지 본다.
        // 피드백 대화의 PR도 사용자가 손으로 합칠 수 있다(설정이 「합치지 않음」 · 「승인 뒤」일 때, 11/26): 전에는 보지 않아 그 대화가 끝내 합쳐지지 않은 것으로 남았다
        // (고친 파일을 계속 잡고, 반영됨 · 보관 · 작업 폴더 치우기가 오지 않음). PR을 올린 뒤에만 그 번호로 묻는다: 다시 맡은 대화가 앞 PR로 합친 것이 되지 않게
        const w = this.workOf(c) ?? app
        // 보관한 대화는 바뀐 때를 그대로 둔다: 같은 항목의 새 대화보다 앞서면 다음 맡기기가 옛 대화로 이어진다 (handOff는 가장 최근에 바뀐 대화를 고른다)
        const save = () => (c.archived ? this.write(c) : this.touch(c))
        const ask = this.asksGithub(c, [c.pr?.number, c.ci, c.ciSince, approved, s.merge, this.held(c.id), live, c.archived].join('|'))
        if (ask && (!c.feedback || c.pr) && !c.merged && c.worktree && c.branch && w.prMerged) {
          const m = await w.prMerged(c.worktree, c.branch, c.pr?.number)
          if (m) { prLanded(c, m.sha); save() }
        }
        if (live) continue
        if (c.merged) {
          // 다른 앱(11/20)은 이 앱이 다시 켜지는 것과 상관없다: 합치면 끝
          if (!c.shipped && c.scope.app) { c.shipped = true; save() }
          if (!c.shipped && this.deps.inApp && (await this.deps.inApp(c.merged))) { c.shipped = true; save() }
          if (c.shipped && (!c.feedback || approved || s.merge === 'approved')) this.closeDone(c, approvedAt)
          continue
        }
        // PR 없이 끝난 대화: 다른 대화의 PR로 반영했으면 그 PR이 앱에 들어온 뒤에 (12/28)
        if (c.feedback && !c.pr && approved && !c.closed && !c.archived && (await resultsInApp(this.deps, es.map((e) => e?.status)))) { this.closeDone(c, approvedAt); continue }
        if (!ask || !c.feedback || !c.pr || !c.worktree || !c.branch) continue
        const ck = await app.checks(c.worktree, c.branch)
        // GitHub에서 다시 돌린 검사처럼 앱이 아직 모르는 도는 검사도 1분 뒤에 다시 본다
        if (!ck.done) { if (ck.checks.length) this.ghAsked.delete(c.id); continue }
        // main과 부딪혀 시험 CI가 시작하지 않았다 (12/25, app_checks의 conflict): CI 실패로 세지 않고 main을 받아 풀라고 한 번 보낸다
        if (ck.conflict) { this.conflictNote(c, ck.checks); continue }
        if (!ck.ok) {
          const sig = ck.checks.map((x) => `${x.name}:${x.state}:${x.link ?? ''}`).join('|')
          if (sig === c.ciSeen || (c.ciRetries ?? 0) >= 2) continue
          c.ciSeen = sig
          c.ciRetries = (c.ciRetries ?? 0) + 1
          this.send(c.id, { text: t(`CI가 실패했습니다 (${c.ciRetries}/2). 아래 기록을 읽고 고친 뒤 다시 올려 주세요.\n\n${ck.log ?? ''}`.trim(), `CI failed (${c.ciRetries}/2). Read the log below, fix it and submit again.\n\n${ck.log ?? ''}`.trim()), app: true })
          continue
        }
        passed = true
        if (s.merge === 'never' || (s.merge === 'approved' && !approved)) continue
        const hold = this.held(c.id)
        if (hold) { const text = this.stuck.held(c, hold); if (text) this.stuckLine(c, text); continue }
        if (s.merge === 'approved' && other) { this.otherResult(c, c.pr.number, other); continue }
        // 고위험 영역을 고친 PR은 저절로 합치지 않는다 (12/1 피드백: 허락 판정을 고친 PR이 검토 · 브리핑 없이 합쳐졌다). 그 대화와 중앙에 한 번 알리고
        // 독립 검토 · 사용자 승인을 기다린다: 합치는 것은 사용자가 허락 카드에서 허락한 app_merge뿐이다 (읽지 못하면 관문이 merge 안에서 다시 막는다)
        const risk = await app.risk?.(c.worktree, c.branch)
        if (risk) { if (unreadOnly(risk)) this.ghAsked.delete(c.id); this.riskWaits(c, risk); continue }
        this.riskMiss.delete(c.id)
        ours = true
        if (app.conflicted && (await app.conflicted(c.worktree, c.branch))) { this.conflictNote(c, ck.checks); continue }
        const m = await app.merge(c.worktree, c.branch)
        prLanded(c, m.sha)
        // 보관하며 압축한 대화면 먼저 푼다 (must): 빈 줄 목록에 적으면 다음에 풀 때 이 줄이 덮여 사라진다
        this.must(c.id).items.push({ kind: 'text', at: now(), text: t(`PR을 합쳤습니다(#${m.number}). 앱이 새 버전을 받아 쓰지 않는 틈에 다시 시작합니다.`, `Merged PR #${m.number}. The app picks up the new version and restarts when idle.`) })
        this.touch(c)
      } catch (e) {
        failed = true
        this.ghAsked.delete(c.id) // gh · git 오류는 다음 차례에 다시 본다
        // 합치려다 난 오류는 합치지 못한 까닭으로, 그 앞의 확인에서 난 오류는 확인하지 못했다고만 알린다 (12/27 독립 검토: 전에는 고위험 · 보류한 PR에도 직접 합치라는 글이 갔다).
        // 설정 · 승인 · 보류 · 다른 결과로 어차피 합치지 않는 PR과 아직 검사가 도는 PR의 오류는 합치기를 막은 것이 아니다
        const waits = s.merge === 'never' || (s.merge === 'approved' && (!approved || !!other)) || !!this.held(c.id)
        if (ours) this.mergeError(c, 'merge', e)
        else if (passed && !live && !waits && c.feedback && c.pr && !c.merged) this.mergeError(c, 'check', e)
      } finally { if (!failed) this.stuck.ok(c.id) }
    }
    // 일하는 대화의 맡음을 늘린다: 세 시간 넘게 걸려도 다른 컴퓨터가 같은 항목을 맡지 않게 (12/27)
    await fb.claims?.keep?.(this.liveFeedback().keys).catch(() => 0)
    await this.tickWaits()
    await this.pickFeedback()
  }

  /** 승인한 처리의 결과가 다른 PR이라 이 PR을 합치지 않았다 (12/27 검토): 말없이 멈춰 있지 않게 PR마다 한 번 알린다 */
  private otherResult(c: Stored, pr: number, other: string): void {
    const sig = `other:${pr}:${other}`
    if (c.riskSeen === sig) return
    c.riskSeen = sig
    this.must(c.id).items.push({ kind: 'text', at: now(), text: t(`승인한 처리는 ${other}을 결과로 적어, 이 대화의 PR #${pr}은 합치지 않았습니다. 합치려면 이 대화에 반영을 #${pr}로 다시 적으라고 말하고, 그 답을 승인해 주세요.`, `The approved handling names ${other} as its result, so this conversation's PR #${pr} was not merged. To merge it, tell this conversation to record 반영 again with #${pr}, then approve that answer.`) })
    this.touch(c)
  }

  /** PR이 main과 부딪혔다: 같은 검사 줄에는 한 번만, main을 받아 풀라고 그 대화에 보낸다 */
  private conflictNote(c: Stored, checks: { name: string; link?: string }[]): void {
    const sig = `conflict:${checks.map((x) => x.link ?? x.name).join('|')}`
    if (sig === c.ciSeen) return
    c.ciSeen = sig
    this.send(c.id, { text: t('PR이 main과 부딪혀 합치지 못했습니다. `app_sync`로 main을 병합해 충돌을 풀고 커밋한 뒤, 확인하고 다시 올려 주세요.', 'The PR conflicts with main, so it was not merged. Call `app_sync` to merge main, resolve and commit the conflicts, check and submit again.'), app: true })
  }

  /**
   * 저절로 맡기기(instant): 도는 대화가 한도보다 적으면 에이전트 차례를 맡긴다: 사용자가 가장 최근에 손댄 항목부터 (방금 남긴 코멘트에 바로 답하게, 11/20).
   * 피드백 하나에 대화 하나 (12/2 사용자 결정, 11/19의 묶어 맡기기를 없앰): 앞서 맡았던 대화가 있는 항목은 그 대화에 이어 맡기고, 처음인 항목은 새 대화를 연다.
   * 사용자 답을 기다리는 대화(쉼)는 자리에 세지 않는다 (feedbackRests).
   * 1분마다와, 사용자가 피드백 · 코멘트 · 답을 저장한 바로 뒤에 (routes/feedback.ts의 feedbackSaved, 11/20: 1분을 기다리지 않게),
   * 「자동 처리」를 켠 바로 뒤에 (routes/settings.ts). 한 번에 자리(한도)가 남는 만큼 맡는다: 쌓인 대기가 1분에 하나씩 나가지 않게 (11/20 22:37 제안).
   * 자리가 차면 피드백 돕기를 켠 맥에 맡긴다 (11/23 안 A, 그 맥의 다음 1분 알림 답으로 간다).
   * 겹쳐 부르면 앞 차례가 끝난 뒤 한 번 더 돈다 (같은 항목을 두 번 맡지 않게)
   */
  async pickFeedback(): Promise<void> {
    if (this.picking) { this.pickAgain = true; return this.picking }
    this.picking = (async () => {
      try {
        do {
          this.pickAgain = false
          // 돕는 맥(11/23)의 자리까지: 넉넉히 잡고, 자리가 없으면 pickOne이 false로 멈춘다
          for (let n = 0; n < this.deps.limit + 20 && await this.pickOne(); n++) { /* 자리가 남는 동안 */ }
        } while (this.pickAgain)
      } finally { this.picking = null }
    })()
    return this.picking
  }

  private picking: Promise<void> | null = null
  private pickAgain = false

  /** 에이전트 차례 하나를 맡긴다. 맡겼으면 true */
  private async pickOne(): Promise<boolean> {
    const fb = this.deps.feedback
    const s = this.deps.settings?.()
    if (!this.deps.app || !fb || !s) return false
    // 서버로 정한 컴퓨터가 따로 있으면 저절로 맡기는 것은 그 서버만 (11/20: 여러 맥이 저마다 맡지 않게)
    if (this.deps.feedback?.elsewhere?.()) return false
    if (s.feedback !== 'instant') return false
    // 돕는 맥에 보냈지만 돌고 있지 않은 항목은 맡긴 것으로 기억한 표시를 지운다 (11/26): 전에는 그 맥이 시작하지 못해 맡음을 풀어도 다시 맡기지 않았다
    this.unpick(fb.helpers?.unstarted?.() ?? [])
    // 이 서버의 자리가 차면 피드백 돕기를 켠 맥에 맡긴다 (11/23 안 A): 맡음은 그 맥 이름으로 적어, 그 맥에서도 다른 맥이 맡은 것으로 보지 않는다
    const helper = this.running() + this.queue.length >= this.deps.limit ? fb.helpers?.free() : undefined
    if (this.running() + this.queue.length >= this.deps.limit && !helper) return false
    const chats = [...this.chats.values()]
    const waiting = listAllFeedback(fb.dir)
      // 글 시각은 분 단위라 맡은 분과 같은 분에 남긴 코멘트도 새 것으로 본다 (같은 글로 두 번 맡지 않게 picked)
      .filter((e) => agentTurns(e).length && this.picked.get(e.key) !== mark(e) && !chats.some((c) => keysOf(c).includes(e.key) && (LIVE.has(c.state) || Math.floor(handedAt(c) / 60_000) * 60_000 > lastTouched(e))))
      // 돕는 맥에 맡길 때는 이 서버의 대화가 맡은 항목도 뺀다: 자리가 나면 그 대화가 이어 받고, 다른 항목은 넘긴다 (12/27)
      .filter((e) => !fb.claims?.taken(e.key, claimSince(e)) && !(helper && fb.claims?.taken(e.key, claimSince(e), helper)))
      .sort((a, b) => lastTouched(b) - lastTouched(a))
    const first = waiting[0]
    if (!first) return false
    // 다른 컴퓨터도 저절로 맡기기를 켰으면 먼저 적어 올린 쪽만 맡는다
    if (fb.claims && !(await fb.claims.claim(first.key, claimSince(first), helper).catch(() => false))) return false
    this.picked.set(first.key, mark(first))
    if (helper) { fb.helpers?.assign(helper, [first.key]); return true }
    try { this.handOff(first.key) } catch { /* 다른 대화가 막 시작했으면 다음 차례에 */ }
    return true
  }

  /** 돕는 맥이 꺼져 맡음을 푼 항목을 다시 맡길 수 있게 (11/23 안 A) */
  unpick(keys: string[]): void { for (const k of keys) this.picked.delete(k) }

  /** 이 맥에서 도는 피드백 대화와 그 대화들이 맡은 항목 (피드백 돕기: 서버에 알린다). 수는 자리를 차지하는 것만 (쉬는 대화는 빼고, 12/2) */
  liveFeedback(): { count: number; keys: string[] } {
    const live = [...this.chats.values()].filter((c) => !!c.feedback && LIVE.has(c.state))
    return { count: live.filter((c) => !feedbackRests(c)).length, keys: live.flatMap((c) => keysOf(c)) }
  }

  /** 서버가 맡음을 푼 항목(이 맥이 늦게 알렸다)을 맡은 대화를 멈춘다: 서버가 다른 곳에 다시 맡기므로 둘이 함께 고치지 않게 */
  dropFeedback(keys: string[]): void {
    for (const c of [...this.chats.values()]) if (LIVE.has(c.state) && keysOf(c).some((k) => keys.includes(k))) { try { this.stop(c.id) } catch { /* 이미 멈췄다 */ } }
  }

  /**
   * 피드백을 앱 고치기 대화에 맡긴다 (피드백 화면의 「에이전트에게 맡기기」, 저절로 맡기기, 피드백 돕기).
   * 피드백 하나에 대화 하나 (12/2 사용자 결정, 11/19의 묶어 맡기기를 없앰): 키가 여럿이면 키마다 맡기고 첫 대화를 돌려준다.
   * 하나도 맡기지 못하면 첫 까닭으로 거절한다
   */
  handOff(keys: string | string[], parent?: string, assigned = false): Chat {
    const list = [...new Set(typeof keys === 'string' ? [keys] : keys)]
    let first: Chat | undefined, err: unknown
    for (const key of list) {
      try { const c = this.handOffOne(key, parent, assigned); first ??= c } catch (e) { err ??= e }
    }
    if (!first) throw err
    return first
  }

  /**
   * 피드백 하나를 맡긴다. 같은 항목은 한 대화만: 그 피드백을 맡은 대화가 일하는 중이면 거절하고, 앞서 맡은 대화가 있으면(쉼 · 끝남 · 보관 · 옛 묶음 대화)
   * 새로 열지 않고 그 대화에 이어 보낸다 (11/20). 에이전트 차례가 아닌 항목도 거절한다.
   */
  private handOffOne(key: string, parent?: string, assigned = false): Chat {
    const fb = this.deps.feedback
    if (!this.deps.app || !fb) throw new WorkbenchError(404, t(`${HERE.ko}에서는 피드백을 에이전트에게 맡길 수 없습니다 (앱 저장소 · 피드백 폴더가 필요)`, `Feedback cannot be handed to an agent on ${HERE.en} (needs the app repository and a feedback folder)`))
    // assigned = 서버가 피드백 돕기로 이 맥에 맡긴 것: 이 맥의 맡기기 설정(서버로 보냄)과 상관없다
    if (!assigned && this.deps.settings?.().feedback === 'off') throw new WorkbenchError(409, t('설정 › 에이전트에서 피드백 맡기기를 껐습니다', 'Handing feedback to the agent is off in Settings › Agents'))
    // 자동 처리를 켜면 화면에 종류 고르기가 없다 (12/23): 코멘트를 종류 없는 말로 알린다.
    // 서버가 돕는 맥에 맡기는 것은 자동 처리(pickOne)뿐이라, assigned면 이 맥의 설정과 상관없이 종류 없는 말이다
    const talks = assigned || this.deps.settings?.().feedback === 'instant'
    const busyOf = (k: string) => [...this.chats.values()].find((c) => keysOf(c).includes(k) && LIVE.has(c.state) && !feedbackRests(c))?.title
    // 앞서 이 항목을 맡은 대화가 있으면 그 대화에 이어 맡긴다: 맥락을 그대로 두고, 대화 목록에 항목마다 한 줄 (11/20)
    const earlier = [...this.chats.values()].filter((c) => keysOf(c).includes(key)).sort((a, b) => b.updated.localeCompare(a.updated))[0]
    if (earlier) {
      const busy = busyOf(key)
      if (busy) throw new WorkbenchError(409, t(`이 피드백을 맡은 대화(「${busy}」)가 일하는 중입니다`, `A conversation ("${busy}") is already working on this feedback`))
      const e = listAllFeedback(fb.dir).find((x) => x.key === key)
      if (!e) throw new WorkbenchError(404, t('그 피드백을 찾지 못했습니다', 'That feedback was not found'))
      const reasons = agentTurnReasons(e, undefined, talks)
      if (!reasons.length) throw new WorkbenchError(400, t('에이전트 차례가 아닌 피드백입니다', 'This feedback is not the agent\'s turn'))
      const merged = earlier.merged ? { ...(earlier.pr && { pr: earlier.pr.number }), ...(earlier.branch && { branch: earlier.branch }) } : undefined
      // 합친 PR은 끝난 일: 새 PR · CI를 처음부터 본다. 합친 PR은 lastMerged로 남긴다: 새 PR 없이 처리 기록을 적으면 그 PR이 결과다 (12/25)
      if (merged) {
        keepPr(earlier)
        delete earlier.merged; delete earlier.shipped; delete earlier.pr; delete earlier.ciSeen; delete earlier.ciRetries
        void refreshBranchFiles(earlier, { fetch: true }) // 합친 파일을 뺀다. 올리지 않은 고침은 남는다
      }
      earlier.archived = false; delete earlier.closed
      earlier.handed = now()
      if (parent) earlier.parent = parent
      return this.send(earlier.id, { text: feedbackAgainPrompt(e, reasons, merged), app: true })
    }
    const p = handOffPlan(listAllFeedback(fb.dir), fb.dir, key, busyOf, talks)
    // 모델 · 노력 · 시작 권한은 설정 › 대화 종류별 설정의 「피드백 처리」 줄 (12/1, 처음 값 Opus. 그 전에는 여기에 Opus로 박혀 있었다)
    // 시작한 곳을 첫 말과 작업 설명의 링크에 붙인다 (명세 133 「대화와 잇기」)
    return this.create({ rid: APP_RID, text: p.text, title: p.title, ...(p.images.length && { images: p.images }), source: { feedback: key } }, { feedback: key, ...(parent && { parent }) })
  }

  /**
   * 맡은 피드백의 처리 기록을 적는다 (에이전트의 feedback_answer). after가 있으면 그 PR의 CI 그림을 받아
   * 그림 폴더에 두고 pictures: [전(남길 때 그림), 후]. 반영이고 PR이 있으면 commit: "#n".
   * verdict = 사용자가 이 대화에서 말한 판정: 피드백 화면과 같은 규칙으로 먼저 적는다 (그다음 새 처리가 그 판정에 답한다)
   */
  async feedbackAnswer(id: string, b: FeedbackAnswerBody): Promise<FeedbackAnswered> {
    const c = this.must(id)
    const fb = this.deps.feedback
    if (!c.feedback || !fb) throw new WorkbenchError(400, t('피드백을 맡은 대화가 아닙니다', 'This conversation has no feedback item'))
    const key = b.key ?? c.feedback
    if (!keysOf(c).includes(key)) throw new WorkbenchError(400, t(`이 대화가 맡은 피드백이 아닙니다 (맡은 것: ${keysOf(c).join(', ')})`, `Not a feedback item of this conversation (its items: ${keysOf(c).join(', ')})`))
    if (!b.key && keysOf(c).length > 1) throw new WorkbenchError(400, t('묶어 맡긴 대화는 key로 어느 항목인지 적어 주세요', 'This conversation has several items: pass key'))
    // 판정과 처리의 문지기 (지금 파일의 항목으로 본다). 그림을 기다린 뒤에도 다시 부른다
    const check = () => {
      const e = listAllFeedback(fb.dir).find((x) => x.key === key)
      if (!e) throw new WorkbenchError(404, t('맡은 피드백을 찾지 못했습니다', 'The feedback item was not found'))
      // 에이전트 도구로 온 판정이다: 확인 전 중앙 대화의 글의 확인(진행)은 받지 않는다 (feedbackVerdict.ts)
      const bad = b.verdict && feedbackVerdictError(e, b.verdict, b.verdictNote, 'agent')
      if (bad) throw new WorkbenchError(400, bad)
      // 처리의 문지기를 판정을 적기 전에 본다 (12/1): 판정을 적은 뒤의 항목으로 본다. 전에는 판정만 적히고 처리는 막혀 반쪽이 남았다
      const held = unconfirmedAnswerError(b.verdict ? withVerdict(e, b.verdict, b.verdictNote, new Date()) : e, b, Date.now())
      if (held) throw new WorkbenchError(400, held)
      // 기록에 없는 제 PR이 그 답의 승인으로 합쳐지지 않게 (12/26 독립 검토). GitHub을 기다리는 사이에 연 PR도 본다
      if (b.pr && c.pr && !c.merged && b.pr !== c.pr.number) throw new WorkbenchError(409, t(`이 대화의 PR #${c.pr.number}이 아직 합쳐지지 않아 다른 PR을 결과로 적지 않습니다`, `This conversation's own PR #${c.pr.number} is not merged yet, so another PR is not recorded as the result`))
      return e
    }
    check()
    // state와 함께 온 app(✓)은 시안 복사 · 그림 · 판정을 쓰기 전에 거절한다 (12/2 재검토)
    const appBad = appWithStateError(b)
    if (appBad) throw new WorkbenchError(400, appBad)
    // 다른 PR을 기다린다고 적으면 열려 있는 PR인지 먼저 본다 (명세 145)
    if (b.waits_pr) await checkWait(this.waitPrs, b.waits_pr, c.pr?.number)
    // 다른 대화의 PR은 합쳐졌는지 확인하고 적는다 (feedbackFixedBy.ts). GitHub을 기다리는 동안 바뀐 것이 있을 수 있어 문지기를 다시 부른다
    const later = b.pr && b.pr !== currentPr(c)?.number && await fixedByPr(this.deps, b.pr) === 'later' ? b.pr : undefined
    const e = check()
    // 명세만 보내며 새 app(✓)을 달면: 지금 처리의 결과인 PR이 합쳐져 지금 도는 앱에 들어 있음을 앱이 확인한 때만 받는다 (12/2 검토)
    const appChecked = !b.state && freshAppMarks(e.status?.done_when, b.done_when) ? await this.appHasPr(c, e.status?.commit) : false
    let pictures: string[] | undefined
    // 반영의 결과 PR: 다른 대화의 PR이 이미 고쳤으면 보낸 pr (12/26), 아니면 이 대화의 PR. 어느 것인지 모르면 여기서 던진다: 판정 · 그림을 쓰기 앞이다 (feedbackResultPr.ts)
    const done = currentPr(c), fixedBy = b.state === '반영' ? b.pr ?? resultNumber(c, e.status, b.note) : undefined
    if (b.after) {
      if (!this.deps.app || !c.worktree || !c.branch || !done) throw new WorkbenchError(409, t('PR을 연 뒤에 고친 뒤 그림을 받을 수 있습니다', 'Open the PR before asking for the after picture'))
      if (!b.state && !e.status?.state) throw new WorkbenchError(409, t('고친 뒤 그림을 붙일 처리가 아직 없습니다. state와 함께 보내세요', 'There is no handling to attach the after picture to yet. Send it with a state'))
      const png = await this.deps.app.shot(c.worktree, c.branch, b.after)
      // 그림을 기다리는 동안 사용자가 화면에서 확인(진행)을 되돌렸을 수 있다 (12/1 검토): 다시 읽어 본 뒤에 적는다. 이 뒤로는 기다림이 없다
      check()
      if (!png) throw new WorkbenchError(409, t(`CI 그림 ${b.after}을 받지 못했습니다. CI가 끝났는지, 그 화면 이름이 맞는지 확인하세요`, `Could not get the CI picture ${b.after}. Check that CI finished and the screen name is right`))
      const d = new Date()
      const name = `pictures/${localDate(d)}-${localTime(d).replace(':', '')}-${b.after}-after.png`
      fs.mkdirSync(path.join(fb.dir, 'pictures'), { recursive: true })
      fs.writeFileSync(path.join(fb.dir, name), png)
      // 남길 때 그림이 없는 항목(에이전트 제안 등)은 후 한 장만 (12/28 피드백): 전에는 받아 저장만 하고 기록에 붙이지 않았다
      pictures = e.picture && fs.existsSync(path.join(fb.dir, e.picture)) ? [e.picture, name] : [name]
    }
    // 던질 수 있는 것(시안 모으기 · 빼기)을 판정보다 먼저 한다 (11/26): 전에는 판정을 적은 뒤에 시안 빼기가 실패하면(없는 이름 · 아직 답이 없는 항목)
    // 사용자의 판정만 적히고 처리는 빠졌다
    const mockups = answerMockups(b, c.worktree, fb.dir)
    if (b.dropMockups?.length) dropMockups(fb.dir, key, b.dropMockups)
    if (b.verdict) setFeedbackReview(fb.dir, key, b.verdict, b.verdictNote || undefined)
    const r = this.answerOrUndo(fb.dir, key, !!b.verdict, {
      ...(b.state && { state: b.state }),
      ...(b.note && { note: b.note }),
      ...(b.understood && { understood: b.understood }),
      ...(b.cause && { cause: b.cause }),
      ...(b.clean && { clean: b.clean }),
      ...(b.ask && { ask: b.ask }),
      ...(b.miss && { miss: b.miss }),
      ...(b.lesson && { lesson: b.lesson }),
      ...(fixedBy && { commit: `#${fixedBy}` }),
      ...(b.waits_pr && { waits_pr: b.waits_pr }),
      ...(pictures && { pictures }),
      ...mockups,
      ...pickSpec(b),
      ...(appChecked && { appChecked }),
    })
    fb.written?.()
    // 여러 항목을 맡은 옛 대화는 다른 항목을 물을 수 있어 글의 끝말로 본다
    if (b.state) c.prWait = b.waits_pr && keysOf(c).length === 1 ? turnStart(c.items) : undefined
    this.touch(c)
    return { key, ...(r.state && { state: r.state }), ...(b.verdict && { verdict: b.verdict }), ...(pictures && { pictures }), ...(later && { later }), ...(r.dropped && { dropped: r.dropped }), replies: r.replies }
  }

  /** 완료 조건의 app(✓) 앞에: 지금 처리의 결과(commit "#n")가 지금 도는 앱에 있는가. 이 대화의 PR은 합친 커밋으로, 다른 대화의 PR은 번호로 본다 (12/26) */
  private async appHasPr(c: Stored, commit: string | undefined): Promise<true> {
    const r = currentPr(c), pr = r?.number
    if (!r || commit !== `#${pr}`) return prInAppOrThrow(this.deps, commit)
    if (!r.merged) throw new WorkbenchError(409, t(`PR #${pr}이 아직 합쳐지지 않아 app(✓)을 받지 않습니다`, `PR #${pr} is not merged yet, so app (✓) is not taken`))
    const v = this.deps.inApp ? await this.deps.inApp(r.merged) : undefined
    if (v === true) return true
    throw new WorkbenchError(409, v === false
      ? t(`지금 도는 앱에 PR #${pr}이 아직 없습니다. 앱이 업데이트된 뒤 앱에서 확인하고 다시 보내세요`, `The running app does not contain PR #${pr} yet. After the app updates, check it in the app and send again`)
      : t('지금 도는 앱 버전에 이 PR이 들어 있는지 확인할 수 없어 app(✓)을 받지 않습니다', 'Cannot check whether the running app version contains this PR, so app (✓) is not taken'))
  }

  /**
   * 앱 밖 에이전트(pnpm mcp)가 피드백 하나를 맡는다 (12/1 사용자 결정 「자주 쓰는 피드백 일은 MCP 도구로」, MCP feedback_read take).
   * 맡기 규칙은 pnpm agent:feedback --me와 같다(docs/feedback/agent.md 0절): 에이전트 차례인 항목만, 이번 차례에 다른 이름이 맡았거나
   * 이 컴퓨터의 대화가 맡았으면 거절. 개인 저장소가 있으면 받고 적고 올린 뒤 남은 쪽이 맡고(claimFeedback), 없으면 이 컴퓨터의 handoff.yaml에만 적는다
   */
  async takeFeedback(key: string, me: string): Promise<AgentFeedbackTaken> {
    const fb = this.deps.feedback
    if (!fb) throw new WorkbenchError(400, t('피드백 폴더가 없습니다', 'There is no feedback folder'))
    const since = (await this.outsideTurnFresh(fb, key, me)).since
    let shared = false
    if (fb.claims && !fb.claims.local) {
      if (!(await fb.claims.claim(key, since, me).catch(() => false))) {
        // 올리지 못했으면 이 이름으로 적어 둔 맡음을 되돌린다 (세 시간 동안 다른 곳을 막지 않게). 먼저 맡은 다른 이름은 그대로
        releaseClaims(fb.dir, [key], me)
        const by = claimedElsewhere(fb.dir, key, me, since)
        throw new WorkbenchError(409, by ? t(`다른 곳(${by})이 먼저 맡았습니다`, `${by} took it first`) : t('맡음을 받거나 올리지 못했습니다. 잠시 뒤 다시 해 보세요', 'Could not pull or push the claim. Try again shortly'))
      }
      shared = true
    } else writeClaim(fb.dir, key, me)
    // 받기를 기다리는 동안 들어온 것(다른 컴퓨터의 처리 · 사용자의 판정 · 이 컴퓨터의 대화)을 다시 본다 (12/1 검토)
    try { this.outsideTurn(fb.dir, key, me) } catch (err) { releaseClaims(fb.dir, [key], me); throw err }
    const c = readClaims(fb.dir)[key]
    return { key, by: me, ...(c?.until && { until: c.until }), shared }
  }

  /**
   * 맡기 앞의 차례 보기: 이 컴퓨터의 사본이 「에이전트 차례가 아님」이라 하면 개인 저장소를 한 번 받고 다시 본다 (12/13 에이전트 제안).
   * 서버로 정한 컴퓨터에 take가 넘어오면, 다른 컴퓨터에서 막 누른 진행이 아직 이 사본에 없어 몇 분 동안 거절됐다. 받지 못하면 처음 까닭 그대로 던진다
   */
  private async outsideTurnFresh(fb: NonNullable<AgentChatsDeps['feedback']>, key: string, me: string): Promise<{ e: FeedbackListItem; since: number }> {
    try { return this.outsideTurn(fb.dir, key, me) } catch (err) {
      const stale = err instanceof WorkbenchError && err.status === 409 && !!fb.claims?.pull && !fb.claims.local
      if (!stale || !(await fb.claims!.pull!().catch(() => ({ ok: false }))).ok) throw err
      return this.outsideTurn(fb.dir, key, me)
    }
  }

  /** 앱 밖 에이전트가 이 항목을 맡거나 적어도 되는가: 지금 파일로 본다. 안 되면 던진다 */
  private outsideTurn(dir: string, key: string, me: string): { e: FeedbackListItem; since: number } {
    const e = listAllFeedback(dir).find((x) => x.key === key)
    if (!e) throw new WorkbenchError(404, t('그 피드백을 찾지 못했습니다', 'That feedback was not found'))
    if (!agentTurns(e).length) throw new WorkbenchError(409, t('에이전트 차례가 아닌 피드백입니다', 'This feedback is not the agent\'s turn'))
    const since = lastTouched(e)
    const chat = [...this.chats.values()].find((c) => keysOf(c).includes(key) && handedAt(c) >= since)
    if (chat) throw new WorkbenchError(409, t(`이 컴퓨터의 대화(「${chat.title}」)가 이 피드백을 맡았습니다`, `A conversation on this computer ("${chat.title}") handles this feedback`))
    const other = claimedElsewhere(dir, key, me, claimSince(e))
    if (other) throw new WorkbenchError(409, t(`다른 곳(${other})이 이 피드백을 맡았습니다`, `${other} has taken this feedback`))
    return { e, since: claimSince(e) }
  }

  /** 피드백 화면의 「에이전트에게 맡기기」 앞에: 다른 이름(다른 컴퓨터 · 앱 밖 에이전트)이 맡은 항목이면 그 이름 */
  heldElsewhere(keys: string[], machine: string): { key: string; by: string } | null {
    const fb = this.deps.feedback
    if (!fb) return null
    for (const e of listAllFeedback(fb.dir).filter((x) => keys.includes(x.key))) {
      const by = claimedElsewhere(fb.dir, e.key, machine, claimSince(e))
      if (by) return { key: e.key, by }
    }
    return null
  }

  /**
   * 앱 밖 에이전트의 처리 기록 (MCP feedback_answer, 대화에 묶이지 않은 입구). 적기 직전에 맡기를 한 번 더 한다(규약 0절 3):
   * 다른 곳이 맡았거나 에이전트 차례가 아니면 아무것도 적지 않는다. 쓰는 일은 대화의 길과 같은 writeFeedbackAnswer (확인 전 중앙 글의 문지기 포함)
   */
  async agentFeedbackAnswer(b: AgentFeedbackAnswerBody): Promise<FeedbackAnswered> {
    const fb = this.deps.feedback
    if (!fb) throw new WorkbenchError(400, t('피드백 폴더가 없습니다', 'There is no feedback folder'))
    // 맡기(handoff.yaml · 올리기) 전에 거절한다 (12/2 재검토)
    const appBad = appWithStateError(b)
    if (appBad) throw new WorkbenchError(400, appBad)
    // 명세만 보내며 새 app(✓)을 달면: 그 처리의 PR(commit "#n")이 합쳐져 지금 도는 앱에 들어 있음을 앱이 확인한 때만 받는다 (12/2 사용자 결정 「바깥에서도 ✓」)
    const e0 = listAllFeedback(fb.dir).find((x) => x.key === b.key)
    if (!e0) throw new WorkbenchError(404, t('그 피드백을 찾지 못했습니다', 'That feedback was not found'))
    if (b.waits_pr) await checkWait(this.waitPrs, b.waits_pr, b.pr)
    const fresh = !b.state && freshAppMarks(e0.status?.done_when, b.done_when)
    // 새 ✓는 app: true로만 받는다 (앱이 지금 시각을 적는다): 있던 것과 다른 시각 글은 앞당겨 적는 것이라 거절 (12/2 검토)
    if (fresh && (b.done_when ?? []).some((d) => typeof d.app === 'string' && !(e0.status?.done_when ?? []).some((o) => o.text === d.text.trim() && o.app === d.app))) throw new WorkbenchError(400, t('새 app(✓)은 true로 보내세요 (앱이 지금 시각을 적습니다). 있던 ✓는 그 시각 그대로 보냅니다', 'Send a new app (✓) as true (the app writes the current time). Send an existing ✓ with its time unchanged'))
    const appChecked = fresh ? await prInAppOrThrow(this.deps, e0.status?.commit) : false
    // 반영 뒤(사용자 차례)에는 맡지 않고 ✓만 단다: 완료 조건의 글 · 차례 · pr 표시와 있던 ✓는 그대로, 새 app만 더한 것만 받는다
    if (appChecked && !agentTurns(e0).length) return this.outsideMarks(fb, e0.status?.commit, b)
    await this.takeFeedback(b.key, b.me)
    // 적기 바로 앞에서 다시 본다 (이 뒤로 기다림이 없다)
    const { e } = this.outsideTurn(fb.dir, b.key, b.me)
    if (appChecked && e.status?.commit !== e0.status?.commit) throw new WorkbenchError(409, t('기다리는 동안 처리가 바뀌어 app(✓)을 받지 않습니다. 다시 읽고 보내세요', 'The handling changed meanwhile, so app (✓) is not taken. Read it again and resend'))
    const held = unconfirmedAnswerError(e, b, Date.now())
    if (held) throw new WorkbenchError(400, held)
    const r = writeFeedbackAnswer(fb.dir, b.key, {
      ...(b.state && { state: b.state }),
      ...(b.note && { note: b.note }),
      ...(b.understood && { understood: b.understood }),
      ...(b.cause && { cause: b.cause }),
      ...(b.clean && { clean: b.clean }),
      ...(b.ask && { ask: b.ask }),
      ...(b.miss && { miss: b.miss }),
      ...(b.lesson && { lesson: b.lesson }),
      ...(b.state === '반영' && b.pr && { commit: `#${b.pr}` }),
      ...(b.waits_pr && { waits_pr: b.waits_pr }),
      ...(b.replies && { replies: b.replies }),
      ...pickSpec(b),
      ...(appChecked && { appChecked }),
    }, b.me)
    fb.written?.()
    return { key: b.key, ...(r.state && { state: r.state }), ...(r.dropped && { dropped: r.dropped }), replies: r.replies }
  }

  /** 사용자 차례(반영 뒤)에 앱 밖 에이전트가 ✓만 단다: 다른 칸은 받지 않고, 완료 조건은 글 · 차례 · pr 표시와 있던 app 시각이 그대로여야 한다 */
  private outsideMarks(fb: { dir: string; written?: () => void }, commit: string | undefined, b: AgentFeedbackAnswerBody): FeedbackAnswered {
    // PR을 확인하는 동안(git) 새 처리 · 판정이 들어왔을 수 있다 (12/2 검토): 지금 파일로 다시 읽어 같은 처리 · 사용자 차례인지 본다. 이 뒤로 기다림이 없다
    const e = listAllFeedback(fb.dir).find((x) => x.key === b.key)
    if (!e || e.status?.commit !== commit || agentTurns(e).length) throw new WorkbenchError(409, t('기다리는 동안 처리가 바뀌어 app(✓)을 받지 않습니다. 다시 읽고 보내세요', 'The handling changed meanwhile, so app (✓) is not taken. Read it again and resend'))
    const extra = b.note || b.understood || b.cause || b.clean || b.ask || b.miss || b.lesson || b.pr || b.replies?.length || b.scope || b.target || b.verify
    const old = e.status?.done_when ?? []
    const sent = b.done_when ?? []
    // 새 ✓는 app: true로만 (앱이 지금 시각을 적는다. 시각을 보내 앞당겨 적지 못하게)
    const same = sent.length === old.length && sent.every((d, i) => d.text.trim() === old[i]!.text && !!d.pr === !!old[i]!.pr && !!d.user === !!old[i]!.user && (old[i]!.app ? d.app === old[i]!.app : !d.app || d.app === true))
    if (extra || !same) throw new WorkbenchError(409, t('사용자 차례(반영 뒤)에는 완료 조건의 app(✓)만 더할 수 있습니다: 완료 조건 전체를 글 · 차례 · pr · user 표시 · 있던 ✓ 그대로 보내고 새 app만 더하세요', 'In the user\'s turn (after 반영) only app (✓) marks can be added: send the whole done_when list with its text, order, pr and user marks and existing ✓ unchanged, adding only new app marks'))
    writeFeedbackAnswer(fb.dir, b.key, { done_when: sent, appChecked: true }, b.me)
    fb.written?.()
    return { key: b.key, replies: 0 }
  }

  /** 처리를 적는다. 적지 못하면(깨진 처리 기록 파일 등) 방금 적은 판정을 되돌려, 한 호출이 전부 되거나 전부 안 되게 한다 (사이에 기다림이 없어 다른 쓰기가 끼지 않는다) */
  private answerOrUndo(dir: string, key: string, verdict: boolean, a: Parameters<typeof writeFeedbackAnswer>[2]): ReturnType<typeof writeFeedbackAnswer> {
    try { return writeFeedbackAnswer(dir, key, a) } catch (err) {
      if (verdict) setFeedbackReview(dir, key, null)
      throw err
    }
  }

  /**
   * 끝난 대화의 작업 폴더 치우기 (10분마다, 11/25 사용자 결정 "작업 폴더 치우기"): PR을 합쳤거나 보관한 앱 고치기 대화 가운데
   * 일하지 않고 에이전트도 닫힌 것. 치워도 되는지(올리지 않은 고침 · 커밋이 없는지)는 작업 폴더의 git에서 보고(AppWork.tidy),
   * 안 되면 그대로 둔다. 시안은 남아 대화 화면에 계속 보이고, 그 대화를 이어 쓰면 작업 폴더를 새로 만든다. 치운 수를 돌려준다
   */
  async tidyWorktrees(): Promise<number> {
    let n = 0
    for (const c of [...this.chats.values()]) {
      const w = this.workOf(c)
      const idle = () => this.chats.get(c.id) === c && !LIVE.has(c.state) && !this.sessions.has(c.id)
      if (!w?.tidy || !c.worktree || !c.branch || !(c.merged || c.archived) || !idle() || !fs.existsSync(c.worktree)) continue
      try {
        if (!(await w.tidy(c.worktree, c.branch, idle))) continue
        n++
        // 새로 만들 작업 폴더는 그때의 모습부터 다시 찍는다 (되돌릴 자리 · 명령으로 고친 파일 찾기)
        // 열린 PR의 파일은 남긴다: 폴더가 없으면 다시 읽을 수 없어, 비우면 겹침과 파일 잠금에서 빠진다 (12/27 검토)
        delete c.snap; delete c.diffSeen; if (!c.pr || c.merged) c.branchFiles = []
        if (this.chats.get(c.id) === c) this.write(c)
      } catch { /* git · gh 오류는 다음 차례에 다시 본다 (그동안 폴더는 그대로) */ }
    }
    return n
  }

  /** 목표를 이루고 확인을 받은 대화를 보관한다 (한 번만: 사용자가 꺼내면 다시 넣지 않는다). approvedAt = 맡은 피드백을 승인한 때 */
  protected closeDone(c: Stored, approvedAt?: string): void {
    // 마지막 차례가 오류로 끝난 대화는 목표를 이룬 것이 아니다 (11/20: 크레딧 오류로 멈춘 대화가 보관된 적이 있다)
    if (c.closed || c.archived || LIVE.has(c.state) || c.state === 'error') return
    // 묻고 끝냈거나 답하지 않은 카드가 있으면 답을 받고 끝난 뒤에 (12/28: 시안 카드가 열린 대화가 보관됐다)
    if (waitsForUser(c, approvedAt)) return
    c.closed = true
    c.items.push({ kind: 'text', at: now(), text: t('목표를 이루고 확인을 받아 이 대화를 보관했습니다. 보관함에서 다시 꺼낼 수 있습니다.', 'The goal is met and confirmed, so this conversation was archived. You can take it out of the archive again.') })
    this.archive(c.id, true)
  }
}
