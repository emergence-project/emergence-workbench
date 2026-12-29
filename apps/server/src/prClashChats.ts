/**
 * PR이 main과 부딪힌 대화에 풀라고 알린다 (명세 135 C7). agentFeedbackTick.ts(FeedbackChats)가 잇고 1분마다의 돌보기에서 부른다.
 * 여기서는 합치지 않는다: 합치기의 관문은 agentFeedbackTick.ts 그대로다
 */
import { LIVE, type Stored } from './agentChats.js'
import { waitCard } from './agentChatsBase.js'
import { pendingWait } from './agentJobs.js'
import { SharedChats } from './agentShare.js'
import type { AppWork } from './appWorktree.js'
import { t } from './i18n.js'

/** main과 부딪혔다고 PR마다 알리는 횟수 */
const CLASH_MAX = 3

export abstract class PrClashChats extends SharedChats {
  /** 중앙이 깊은 검토 동안 보류한 PR이면 그 까닭 (agentCentralReview.ts): 저절로 합치지 않는다 */
  protected held(_id: string): string | undefined { return undefined }

  /** PR이 main과 부딪혔다: 같은 검사 줄에는 한 번만, main을 받아 풀라고 그 대화에 보낸다 */
  protected conflictNote(c: Stored, checks: { name: string; link?: string }[]): void {
    const sig = `conflict:${checks.map((x) => x.link ?? x.name).join('|')}`
    if (sig === c.ciSeen || this.clashKnown(c)) return
    c.ciSeen = sig
    this.clashMark(c)
    this.send(c.id, { text: t('PR이 main과 부딪혀 합치지 못했습니다. `app_sync`로 main을 병합해 충돌을 풀고 커밋한 뒤, 확인하고 다시 올려 주세요.', 'The PR conflicts with main, so it was not merged. Call `app_sync` to merge main, resolve and commit the conflicts, check and submit again.'), app: true })
  }

  /**
   * 그 사이 main이 앞서가 PR이 부딪히게 됐으면 그 대화가 맞추게 한다: 올린 것마다 한 번, PR마다 CLASH_MAX번까지 (풀지 못한 채 다시 올리는 일이 되풀이되지 않게).
   * 보관 · 보류 · 사용자가 멈춘 대화와, 카드나 한도를 기다리는 대화는 깨우지 않는다. GitHub에 묻는 사이 바뀌었을 수 있어 물은 뒤에 다시 본다
   */
  protected async clashCheck(c: Stored, w: Pick<AppWork, 'conflicted'>): Promise<void> {
    const pr = c.pr?.number, since = c.ciSince
    const free = () => this.chats.get(c.id) === c && c.pr?.number === pr && c.ciSince === since && !c.merged && !c.archived && !c.machine && !LIVE.has(c.state)
      && !waitCard(c) && !pendingWait(c) && !this.held(c.id) && !this.stoppedByUser(c.id)
    const n = c.clashTold?.pr === pr ? c.clashTold?.n ?? 0 : 0
    if (!pr || !c.worktree || !c.branch || n >= CLASH_MAX || this.clashKnown(c) || !free()) return
    if (!(await w.conflicted?.(c.worktree, c.branch)) || !free()) return
    this.clashMark(c)
    this.send(c.id, { text: t(`main이 바뀌어 PR #${pr}이 main과 부딪힙니다. \`app_sync\`로 main을 병합해 충돌을 풀고 커밋한 뒤, 확인하고 다시 올려 주세요.`, `Main has changed and PR #${pr} now conflicts with it. Call \`app_sync\` to merge main, resolve and commit the conflicts, check and submit again.`), app: true })
  }
  /** 두 알림이 함께 쓰는 표시: 같은 올림에 두 번 보내지 않는다 */
  private clashMark(c: Stored): void {
    if (c.pr) c.clashTold = { pr: c.pr.number, n: (c.clashTold?.pr === c.pr.number ? c.clashTold.n : 0) + 1, ...(c.ciSince && { since: c.ciSince }) }
  }
  /** 지금 올린 것이 부딪힌다고 이미 알렸는가 */
  private clashKnown = (c: Stored): boolean => !!c.clashTold && c.clashTold.pr === c.pr?.number && c.clashTold.since === c.ciSince
}
