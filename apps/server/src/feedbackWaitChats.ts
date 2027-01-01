/**
 * 다른 PR을 기다리는 피드백의 대화 (명세 145): 그 PR이 끝나면 기다림을 풀고 깨우기, 화면의 「기다리는 PR」, 합치기 요청.
 * agentFeedbackTick.ts(FeedbackChats)가 잇고, 1분마다의 돌보기에서 tickWaits를 부른다. PR 읽기와 보내는 글은 feedbackWaits.ts.
 * 여기서는 합치지 않고 허락도 적지 않는다: 합치기의 관문은 agentFeedbackTick.ts · agentCentralReview.ts 그대로다
 */
import { feedbackRests } from '@rw/core'
import type { Attach, Chat } from '@rw/core/contract/agentChats'
import type { FeedbackLinks, FeedbackLinksQuery, FeedbackWait } from '@rw/core/contract/feedback'
import { RECHECK_MS } from './agentCi.js'
import { LIVE, lastTouched, type Stored } from './agentChats.js'
import type { AgentChatsDeps } from './agentChatsBase.js'
import { otherMachineChats } from './agentShare.js'
import { madePrs, type ChatPrSource } from './chatPrs.js'
import { endFeedbackWait, listAllFeedback, type FeedbackListItem } from './feedback.js'
import { claimSince } from './feedbackClaims.js'
import { keysOf } from './feedbackGroups.js'
import { feedbackLinks, makersWaiting } from './feedbackLinks.js'
import { readablePictures } from './feedbackPictureCopies.js'
import { askMark, mergeAskText, waitOf, type WaitPr, type WaitPrs } from './feedbackWaits.js'
import { t } from './i18n.js'
import { PrClashChats } from './prClashChats.js'
import { WorkbenchError } from './workbench.js'

/** 저절로 맡긴 글의 표시: 마지막 손댄 분 · 코멘트 수 · 답의 시각 */
export const mark = (e: FeedbackListItem): string => `${lastTouched(e)}|${e.comments?.length ?? 0}|${e.review?.at ?? ''}`

export abstract class FeedbackWaitChats extends PrClashChats {
  /** 기다리는 PR 읽기 (routes/agentChats.ts가 정한다. 없으면 waits_pr을 받지 않는다) */
  waitPrs?: WaitPrs
  /** 저절로 맡긴 항목 → 그때의 글 표시 (마지막 손댄 분 · 코멘트 수: 같은 분에 단 새 코멘트는 다르게) */
  protected picked = new Map<string, string>()
  abstract handOff(keys: string | string[]): Chat

  /** 피드백을 맡은 대화에 가는 피드백 그림은 그 대화가 읽는 사본의 경로로 (feedbackPictureCopies.ts). 글은 앱이 쓴 첫 지시에서만 바꾼다 */
  protected override withPictures<T extends { text: string; attach?: Attach[] }>(c: Stored, m: T, first = false): T {
    const dir = this.deps.feedback?.dir
    return dir && this.deps.uploads && keysOf(c).length ? readablePictures(this.deps.uploads, c.id, dir, m, { text: first }) : m
  }

  /** 기다리는 PR을 마지막으로 읽은 때와 그때 앱이 알던 것 (명세 145). 저장하지 않는다: 앱을 다시 켜면 바로 읽는다 */
  private waitAsked = new Map<number, { at: number; sig: string }>()

  /** 그 PR을 만든 이 컴퓨터의 앱 고치기 대화 (다른 앱의 PR 번호는 이 저장소의 번호가 아니다) */
  private prOwner(number: number): Stored | undefined {
    return [...this.chats.values()].filter((c) => c.pr?.number === number && !c.scope.app).sort((a, b) => b.updated.localeCompare(a.updated))[0]
  }

  /** 피드백 대화의 PR이 합치기 설정 때문에 사용자를 기다리는가 (멈춘 일이 아니다, stalledWork.ts). 승인을 세는 법은 agentFeedbackTick.ts tickFeedback과 같다 */
  protected mergeWaitsUser(c: Stored): boolean {
    const fb = this.deps.feedback, merge = this.deps.settings?.().merge
    if (!c.feedback || !fb || merge === 'green') return false
    if (merge === 'never') return true
    const keys = keysOf(c), es = listAllFeedback(fb.dir).filter((e) => keys.includes(e.key))
    return !es.length || !es.every((e) => e.review?.verdict === '승인' && (!e.status?.handled_at || e.review.at > e.status.handled_at))
  }

  /**
   * 다른 PR을 기다리는 피드백 (명세 145): 그 PR이 합쳐지거나 닫히면 기다림을 풀고, 기다리던 대화를 한 번 깨운다.
   * RECHECK_MS마다 읽고, 앱이 합침을 알면(sig) 바로 읽는다. 읽지 못한 동안과 기다리던 대화가 일하는 동안은 그대로 두고 다음 차례에 다시 본다.
   * 기다림은 파일에서 먼저 지우므로 다시 켜도 두 번 깨우지 않는다
   */
  protected async tickWaits(): Promise<void> {
    const fb = this.deps.feedback, prs = this.waitPrs
    // 여러 컴퓨터가 저마다 풀지 않게, 서버로 정한 컴퓨터가 따로 있으면 그 서버만
    if (!fb || !prs || fb.elsewhere?.()) return
    const waits = new Map<number, string[]>()
    for (const e of listAllFeedback(fb.dir)) { const n = waitOf(e); if (n) waits.set(n, [...(waits.get(n) ?? []), e.key]) }
    for (const n of [...this.waitAsked.keys()]) if (!waits.has(n)) this.waitAsked.delete(n)
    for (const [n, keys] of waits) {
      const sig = this.prOwner(n)?.merged ?? '', last = this.waitAsked.get(n), at = Date.now()
      if (last?.sig === sig && at - last.at < RECHECK_MS) continue
      this.waitAsked.set(n, { at, sig })
      try {
        const { state, ended } = await prs.read(n)
        if (state === 'open') continue
        for (const key of keys) if (!this.endWait(fb, key, n, state, ended)) this.waitAsked.delete(n)
      } catch { this.waitAsked.delete(n) /* gh 오류는 다음 차례에 다시 본다 */ }
    }
  }

  /** 기다림 하나를 풀고 그 항목을 맡았던 대화를 깨운다. 그 대화가 일하는 중이라 미뤘으면 false */
  private endWait(fb: NonNullable<AgentChatsDeps['feedback']>, key: string, n: number, state: 'merged' | 'closed', ended?: string): boolean {
    const mine = [...this.chats.values()].filter((c) => keysOf(c).includes(key))
    if (mine.some((c) => LIVE.has(c.state) && !feedbackRests(c))) return false
    if (!endFeedbackWait(fb.dir, key, n, state, ended ? new Date(ended) : undefined)) return true
    fb.written?.()
    // 맡았던 대화가 이 컴퓨터에 없으면 여느 에이전트 차례처럼 저절로 맡기기(pickFeedback)가 잇는다
    const e = mine.length ? listAllFeedback(fb.dir).find((x) => x.key === key) : undefined
    if (!e || fb.claims?.taken(key, claimSince(e))) return true
    // 저절로 맡기기가 같은 글을 다시 집지 않게 표시한다 (picked)
    try { this.handOff(key); this.picked.set(key, mark(e)) } catch { /* 맡기기를 껐다: 에이전트 차례로 남는다 */ }
    return true
  }

  /** 기다리는 항목의 PR과 지금 상태 (피드백 화면의 「기다리는 PR」, 명세 145) */
  private async waitNow(key: string): Promise<{ pr: WaitPr; owner?: Stored }> {
    const fb = this.deps.feedback
    const e = fb && listAllFeedback(fb.dir).find((x) => x.key === key)
    const n = e && waitOf(e)
    if (!n) throw new WorkbenchError(409, t('다른 PR을 기다리는 피드백이 아닙니다', 'This feedback is not waiting for a pull request'))
    if (!this.waitPrs) throw new WorkbenchError(409, t('이 앱에서는 PR의 상태를 읽을 수 없습니다', 'This app cannot read pull requests'))
    const pr = await this.waitPrs.read(n).catch(() => { throw new WorkbenchError(502, t(`PR #${n}을 읽지 못했습니다. 잠시 뒤 다시 열어 보세요`, `Could not read PR #${n}. Open it again shortly`)) })
    const owner = this.prOwner(n)
    return { pr, ...(owner && { owner }) }
  }

  /** 이 대화가 만든 피드백 가운데 사용자가 아직 승인하지 않은 것이 있나 (명세 155): 있으면 PR이 앱에 들어와도 저절로 보관하지 않는다. 이미 보관했던 대화는 볼 것이 없다.
   * items = 이번 차례에 읽어 둔 항목. 그것으로 기다리지 않을 때만 새로 읽어, 그 사이 승인이 풀렸는지 한 번 더 본다 */
  protected madeWaits(c: Stored, items: Iterable<FeedbackListItem>): boolean {
    if (c.closed || c.archived) return false
    const waits = (es: FeedbackListItem[]) => makersWaiting([...this.chats.values()], es).has(c.id)
    return waits([...items]) || waits(listAllFeedback(this.deps.feedback!.dir))
  }

  /** 피드백의 관련 대화, 대화의 관련 피드백 (명세 155, feedbackLinks.ts). 보관한 대화와 다른 컴퓨터의 대화도 든다. 최근 피드백부터 */
  linksOf(q: FeedbackLinksQuery): FeedbackLinks {
    const fb = this.deps.feedback
    if (!fb) return { links: [] }
    const all = listAllFeedback(fb.dir)
    const chats = [...this.chats.values(), ...otherMachineChats(this.shareDir).map((f) => f.row).filter((r) => !this.chats.has(r.id))]
    if ('key' in q) return { links: feedbackLinks(chats, all.filter((e) => e.key === q.key)) }
    return { links: feedbackLinks(chats, all).filter((l) => l.chat === q.chat).sort((a, b) => b.key.localeCompare(a.key)) }
  }

  /** 이 대화가 낸 PR과, 사용자와 에이전트의 말 (chatPrs.ts). 긴 대화에서 잘린 앞줄도 든다. 다른 컴퓨터의 대화는 올린 줄에 있는 PR만 안다 */
  async prSource(id: string): Promise<ChatPrSource> {
    const c = this.chats.get(id), chat = this.getAny(id), older = c ? await this.olderItems(id).catch(() => []) : []
    return { made: madePrs(c ?? chat), texts: [...older, ...chat.items].flatMap((i) => (i.kind === 'user' || i.kind === 'text' ? [i.text] : [])), elsewhere: !!chat.scope.app }
  }

  async feedbackWait(key: string): Promise<FeedbackWait> {
    const { pr, owner } = await this.waitNow(key)
    return this.waitView(pr, owner)
  }

  private async waitView(p: WaitPr, owner?: Stored): Promise<FeedbackWait> {
    const { head, ended, ...pr } = p
    // 고위험인지 읽지 못하면 허락이 필요하다고 본다 (highRisk.ts와 같은 쪽)
    const risk = await this.waitPrs!.risky(pr.number).catch(() => true)
    return { ...pr, risk, ...(owner && { chat: { id: owner.id, title: owner.title } }), sent: !!owner && owner.mergeAsked === askMark(p) }
  }

  /** 「합치기 요청」: 그 PR을 만든 대화에 정해진 글을 보낸다. 같은 커밋에는 한 번만, 합치기의 관문과 허락은 그대로 (feedbackWaits.ts mergeAskText) */
  async requestMerge(key: string): Promise<FeedbackWait> {
    const { pr, owner } = await this.waitNow(key)
    if (pr.state !== 'open') throw new WorkbenchError(409, t(`PR #${pr.number}은 이미 합쳐졌거나 닫혔습니다`, `PR #${pr.number} is already merged or closed`))
    if (!owner) throw new WorkbenchError(409, t(`PR #${pr.number}을 만든 대화가 이 컴퓨터에 없습니다`, `The conversation that made PR #${pr.number} is not on this computer`))
    const sig = askMark(pr)
    if (owner.mergeAsked !== sig) {
      // 표시를 먼저 적는다: 두 번 눌러도, 보내는 사이 앱이 꺼져도 두 번 가지 않게. 보내지 못했으면 되돌린다
      const before = owner.mergeAsked
      owner.mergeAsked = sig
      try { this.send(owner.id, { text: mergeAskText(pr.number), app: true }) } catch (err) {
        if (before) owner.mergeAsked = before; else delete owner.mergeAsked
        throw err
      }
      this.write(owner)
    }
    return this.waitView(pr, owner)
  }
}
