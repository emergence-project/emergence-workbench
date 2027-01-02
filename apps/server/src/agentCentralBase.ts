/**
 * 중앙 대화의 바탕 (agentCentral.ts에서 나눔, 12/1): 어느 대화가 지금 중앙인지, 중앙을 보관하지 않기, 옛 중앙의 하위 대화 옮기기,
 * 작업 현황이 함께 읽는 하위 대화 · 비정상 종료 목록, 중앙의 도구가 다룰 수 있는 대화.
 *
 * 중앙은 보관하지 않는다 (12/1 사용자 결정 「중앙 대화에서 보관을 빼고 새로 시작 하나만」): 보관하면 그 중앙에 딸린 하위 대화가 새 중앙으로
 * 옮겨지지 않아, 끝나거나 기다려도 새 중앙이 깨지 않았다. 대화창 정리 · 컨텍스트 관리는 「새로 시작」(요약을 넘기고 하위 대화를 새 중앙으로 옮김) 하나로 한다.
 * 그 전에 보관한 옛 중앙은 지우지 않고 읽기만 하며, 거기 남은 하위 대화는 지금 중앙으로 옮긴다(앱을 켤 때, 중앙을 새로 열 때).
 */
import { projectHandoff } from './projectHandoff.js'
import { type ProjectHandoffBody, CENTRAL_RID, type CentralKid, type Chat, type PrCloseBody, type PrClosed, type PrCommentBody, type PrCommented } from '@rw/core/contract/agentChats'
import type { AppDocRetried } from '@rw/core/contract/appDocs'
import { rowOf, type AgentChatsDeps, type Stored } from './agentChats.js'
import { ReviewChats, type LedgerDeps } from './agentCentralReview.js'
import { kidOf } from './agentKid.js'
import { adoptKids, orphanCentrals } from './centralFresh.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export abstract class CentralBaseChats extends ReviewChats {
  constructor(deps: AgentChatsDeps, ledgerDeps?: LedgerDeps) {
    super(deps, ledgerDeps)
    const c = this.central()
    if (c) this.adoptOrphans(c) // 12/1 전에 보관한 옛 중앙에 남은 하위 대화를 지금 중앙으로
  }

  /** 중앙 대화 (보관하지 않고 새로 시작으로 물러나지 않은 것 가운데 가장 최근). 물러난 옛 중앙을 보관함에서 꺼내도 중앙이 둘이 되지 않는다 (11/30 검토) */
  protected central(): Stored | undefined {
    return [...this.chats.values()].filter((c) => c.rid === CENTRAL_RID && !c.archived && !c.retired).sort((a, b) => b.updated.localeCompare(a.updated))[0]
  }

  async draftProject(body: ProjectHandoffBody) {
    const c = this.central()
    const changed = () => new WorkbenchError(409, t('중앙 대화가 바뀌었습니다.', 'Central changed.'))
    if (!c || c.id !== body.id) throw changed()
    const result = await projectHandoff(this.deps, c, body)
    if (this.central()?.id !== c.id) throw changed()
    return result
  }

  /** 중앙 대화의 pr_close: 허락은 중앙 대화의 카드에서 사용자가 한 것만 쓴다 (prClose.ts) */
  prCloseCentral(b: PrCloseBody): Promise<PrClosed> {
    const c = this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    return this.prClose(c.id, b)
  }
  /** 중앙 대화의 pr_comment: 위와 같다 (prComment.ts) */
  prCommentCentral(b: PrCommentBody): Promise<PrCommented> {
    const c = this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    return this.prComment(c.id, b)
  }
  /** 중앙 대화의 doc_pr_retry. 중앙은 늘 읽기만이라 그것은 보지 않는다 */
  async docRetryCentral(number: number): Promise<AppDocRetried> {
    const c = this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    return this.retryDoc(c, number)
  }

  /** 중앙 말고 다른 데서 도는 일이 있는가 (방 사람이 답하는 중 등, agentRoom.ts가 덮어 씀). 있으면 새로 시작하지 않는다 */
  protected centralBusy(): boolean { return false }

  /** 중앙은 보관하지 않는다. 물러난 옛 중앙(새로 시작)만 앱이 보관하고, 꺼내지 않는다(읽기만. 꺼내면 화면이 그것을 중앙 줄로 집을 수 있다) */
  override archive(id: string, archived: boolean): Chat {
    const c = this.chats.get(id)
    if (c?.rid === CENTRAL_RID && archived && !c.retired) {
      throw new WorkbenchError(409, t('중앙 대화는 보관하지 않습니다. 대화가 길어졌으면 「새로 시작」(⋯ 메뉴, 이 대화 › 모델 · 컨텍스트)으로 요약을 넘겨 새 중앙을 여세요',
        'Central is not archived. If it got long, use Start fresh (the ⋯ menu, or This conversation › Model and context) to carry a summary into a new Central'))
    }
    if (c?.rid === CENTRAL_RID && !archived && c.archived) throw new WorkbenchError(409, t('옛 중앙 대화는 보관함에서 꺼내지 않고 읽기만 합니다', 'An earlier Central stays in the archive: read it, do not restore it'))
    return super.archive(id, archived)
  }

  protected orphans(): Stored[] { return orphanCentrals(this.chats.values()) }
  /** 옛 중앙의 하위 대화 · 기다리는 앱 고치기를 새 중앙(c)으로 (새로 시작과 옛 중앙 옮기기가 함께 씀) */
  protected adopt(old: Stored, c: Stored, moved: Stored[] = []): void {
    adoptKids(this.chats.values(), old, c, (k) => { this.write(k); if (k !== c) this.deps.notify(rowOf(k)) }, moved)
  }
  protected adoptOrphans(c: Stored): void { for (const o of this.orphans()) if (o.id !== c.id) { this.adopt(o, c); this.write(o) } }

  protected kidsOf(parent: string): CentralKid[] {
    return [...this.chats.values()].filter((k) => k.parent === parent).sort((a, b) => b.updated.localeCompare(a.updated)).map(kidOf)
  }

  protected kidOfCentral(id: string): Stored {
    const k = this.mustHere(id)
    const c = this.central()
    if (!c || k.parent !== c.id) throw new WorkbenchError(400, t('중앙이 연 하위 대화가 아닙니다', 'Not a sub-conversation of the central conversation'))
    return k
  }

  /**
   * chat_send가 말을 보낼 수 있는 대화 (12/26 사용자 「너가 보낼 수 없는 대화는 있으면 안되는데?」): 이 컴퓨터의, 보관하지 않은 모든 대화.
   * 보내도 parent는 그대로라 하위 대화가 되지 않는다: 중앙의 상태 목록에 실리지 않고 차례가 끝나도 중앙을 깨우지 않는다.
   * 토론 대화는 받은 말로 여러 모델의 토론을 처음부터 다시 돌리고 그 말을 사용자의 말로 적으므로 받지 않는다
   */
  protected sendable(id: string): Stored {
    const k = this.mustHere(id)
    if (k.rid === CENTRAL_RID) throw new WorkbenchError(400, t('중앙 대화 자신에게는 보내지 않습니다', 'The central conversation does not send to itself'))
    if (k.archived) throw new WorkbenchError(409, t('보관한 대화라 보내지 않았습니다. 이어 갈 일이면 먼저 보관함에서 꺼내세요(chat_unarchive)', 'Not sent: this conversation is archived. If its work must go on, take it out first with chat_unarchive'))
    if (k.debate) throw new WorkbenchError(409, t('토론 대화에는 보내지 않습니다. 더 물을 것은 사용자가 그 대화에 적습니다', 'Not sent: a debate takes further questions only from the user, in that conversation'))
    return k
  }

  /** chat_answer가 답할 수 있는 대화: 중앙이 연 하위 대화나 피드백 대화 */
  protected answerable(id: string): Stored {
    const k = this.mustHere(id)
    const c = this.central()
    if (!c || (k.parent !== c.id && !k.feedback) || k.id === c.id) throw new WorkbenchError(400, t('중앙이 연 하위 대화나 피드백 대화가 아닙니다', 'Neither a sub-conversation of the central conversation nor a feedback conversation'))
    return k
  }
}
