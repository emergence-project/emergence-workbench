/**
 * PR이 main과 부딪힌 대화에 풀라고 알린다 (명세 135 C7). agentFeedbackTick.ts(FeedbackChats)가 잇고 1분마다의 돌보기에서 부른다.
 * 여기서는 합치지 않는다: 합치기의 관문은 agentFeedbackTick.ts 그대로다
 */
import { sameSpec } from '@rw/core/contract/agentWork'
import { LIVE, type Stored } from './agentChats.js'
import { waitCard } from './agentChatsBase.js'
import { pendingWait } from './agentJobs.js'
import { SharedChats } from './agentShare.js'
import type { OpenPr } from './appTake.js'
import type { AppWork } from './appWorktree.js'
import { t } from './i18n.js'

/** main과 부딪혔다고 PR마다 알리는 횟수 */
const CLASH_MAX = 3

export abstract class PrClashChats extends SharedChats {
  /** 중앙이 깊은 검토 동안 보류한 PR이면 그 까닭 (agentCentralReview.ts): 저절로 합치지 않는다 */
  protected held(_id: string): string | undefined { return undefined }
  /** 지금 열린 PR들. 읽지 못했으면 undefined (agentTake.ts TakeChats가 채운다) */
  protected async openPrList(): Promise<OpenPr[] | undefined> { return undefined }

  /**
   * PR의 알림으로 지금 깨우지 않을 대화: 사용자가 멈췄거나, 「모두 멈추기」로 끝난 실행이 연 것이거나, 클라우드로 올리려고 정리하는 중이다(그때는 send가 받지 않는다, agentLift.ts).
   * 전했다고 적기 전에 본다: 사용자가 다시 말하거나 정리가 끝나면 다음 돌보기가 알린다
   */
  protected letBe(c: Stored): boolean { return this.stoppedByUser(c.id) || !!c.entrust?.over || c.cloud?.state === 'tidy' }

  /** PR이 main과 부딪혔다: 같은 검사 줄에는 한 번만, main을 받아 풀라고 그 대화에 보낸다 */
  protected conflictNote(c: Stored, checks: { name: string; link?: string }[]): void {
    const sig = `conflict:${checks.map((x) => x.link ?? x.name).join('|')}`
    if (sig === c.ciSeen || this.clashKnown(c) || this.letBe(c)) return
    c.ciSeen = sig
    this.clashMark(c)
    this.send(c.id, { text: t('PR이 main과 부딪혀 합치지 못했습니다. `app_sync`로 main을 병합해 충돌을 풀고 커밋한 뒤, 확인하고 다시 올려 주세요.', 'The PR conflicts with main, so it was not merged. Call `app_sync` to merge main, resolve and commit the conflicts, check and submit again.'), app: true })
  }

  /**
   * 그 사이 main이 앞서가 PR이 부딪히게 됐으면 그 대화가 맞추게 한다: 올린 것마다 한 번, PR마다 CLASH_MAX번까지 (풀지 못한 채 다시 올리는 일이 되풀이되지 않게).
   * 보관 · 보류 · 사용자가 멈춘 대화와, 카드나 한도를 기다리는 대화는 깨우지 않는다. GitHub에 묻는 사이 바뀌었을 수 있어 물은 뒤에 다시 본다.
   * 같은 명세 단위를 나중에 맡은 PR이 열려 있으면 풀라고 하지 않고, 어느 PR을 남길지 사용자에게 물으라고 한 번 알린다 (12/31 피드백). 그 PR이 닫히면 풀라고 알린다.
   * 물은 뒤 다시 올린 것이 또 부딪히면 다시 알린다: 전에는 한 번 물은 뒤로 아무것도 알리지 않아, 남기기로 한 PR이 부딪힌 채 멈췄다
   */
  protected async clashCheck(c: Stored, w: Pick<AppWork, 'conflicted'>): Promise<void> {
    const pr = c.pr?.number, since = c.ciSince
    const free = () => this.chats.get(c.id) === c && c.pr?.number === pr && c.ciSince === since && !c.merged && !c.archived && !c.machine && !LIVE.has(c.state)
      && !waitCard(c) && !pendingWait(c) && !this.held(c.id) && !this.letBe(c)
    const n = c.clashTold?.pr === pr ? c.clashTold?.n ?? 0 : 0
    if (!pr || !c.worktree || !c.branch || n >= CLASH_MAX || this.clashKnown(c) || !free()) return
    if (!(await w.conflicted?.(c.worktree, c.branch)) || !free()) return
    const asked = c.clashTold?.pr === pr && !!c.clashTold.twin
    const twins = c.scope.app ? [] : await this.twinsOf(pr)
    // 물으라고 알린 뒤 목록을 읽지 못했으면 상대가 닫혔는지 모른다: 다음에 다시 본다
    if (!free() || (asked && !twins)) return
    const nums = (twins ?? []).map((x) => `#${x}`).join(', ')
    if (twins?.some((x) => x > pr)) {
      if (asked && c.clashTold?.since === since) return
      // 물은 뒤 다시 올렸다: 이 PR을 남기기로 정했을 수 있으니 푸는 길도 알리고, 풀라고 한 것처럼 횟수에 센다
      if (asked) {
        c.clashTold = { pr, n: n + 1, twin: true, ...(since && { since }) }
        this.send(c.id, { text: t(`main이 바뀌어 PR #${pr}이 main과 부딪힙니다. 다시 올린 것도 부딪혔고, 같은 명세의 같은 단위를 맡은 다른 PR도 아직 열려 있습니다: ${nums}. 사용자가 이 PR을 남기기로 했으면 \`app_sync\`로 main을 병합해 충돌을 풀고 커밋한 뒤, 확인하고 다시 올려 주세요. 아직 정하지 않았으면 풀지 말고 어느 쪽을 남길지 사용자에게 물어 주세요.`, `Main has changed and PR #${pr} now conflicts with it. What you submitted again conflicts too, and another open PR still has the same unit of the same spec: ${nums}. If the user chose to keep this PR, call \`app_sync\` to merge main, resolve and commit the conflicts, check and submit again. If that is not decided yet, do not resolve them and ask the user which one to keep.`), app: true })
        return
      }
      // 풀라고 한 것이 아니므로 횟수에 세지 않는다
      c.clashTold = { pr, n, twin: true, ...(since && { since }) }
      this.send(c.id, { text: t(`main이 바뀌어 PR #${pr}이 main과 부딪힙니다. 같은 명세의 같은 단위를 맡은 다른 PR이 열려 있습니다: ${nums}. 아직 충돌을 풀지 마세요. 두 PR을 견주어 어느 쪽을 남길지 사용자에게 물어 주세요. 이 PR을 남기기로 정하면 그때 \`app_sync\`로 충돌을 풀고 다시 올려 주세요.`, `Main has changed and PR #${pr} now conflicts with it. Another open PR has the same unit of the same spec: ${nums}. Do not resolve the conflicts yet. Compare the PRs and ask the user which one to keep. If the user keeps this PR, call \`app_sync\` then, resolve the conflicts and submit again.`), app: true })
      return
    }
    this.clashMark(c)
    const ko = nums && ` 같은 명세의 같은 단위를 먼저 맡은 PR도 열려 있습니다: ${nums}.`, en = nums && ` An earlier open PR has the same unit of the same spec: ${nums}.`
    this.send(c.id, { text: t(`main이 바뀌어 PR #${pr}이 main과 부딪힙니다. \`app_sync\`로 main을 병합해 충돌을 풀고 커밋한 뒤, 확인하고 다시 올려 주세요.${ko}`, `Main has changed and PR #${pr} now conflicts with it. Call \`app_sync\` to merge main, resolve and commit the conflicts, check and submit again.${en}`), app: true })
  }
  /** 이 PR과 명세 · 단위가 모두 같은 다른 열린 PR의 번호. 단위가 없으면 같은 명세의 다른 조각일 수 있어 세지 않는다. 목록을 읽지 못했으면 undefined */
  private async twinsOf(pr: number): Promise<number[] | undefined> {
    const prs = await this.openPrList(), mine = prs?.find((p) => p.number === pr)?.link
    if (!prs || !mine?.unit) return prs && []
    return prs.filter((p) => p.number !== pr && p.link && p.link.unit === mine.unit && sameSpec(p.link.spec, mine.spec)).map((p) => p.number)
  }
  /** 두 알림이 함께 쓰는 표시: 같은 올림에 두 번 보내지 않는다 */
  private clashMark(c: Stored): void {
    if (c.pr) c.clashTold = { pr: c.pr.number, n: (c.clashTold?.pr === c.pr.number ? c.clashTold.n : 0) + 1, ...(c.ciSince && { since: c.ciSince }) }
  }
  /** 지금 올린 것이 부딪히니 풀라고 이미 알렸는가 (어느 PR을 남길지 물으라고 한 것은 세지 않는다) */
  private clashKnown = (c: Stored): boolean => !!c.clashTold && !c.clashTold.twin && c.clashTold.pr === c.pr?.number && c.clashTold.since === c.ciSince
}
