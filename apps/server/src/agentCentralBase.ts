/**
 * 중앙 대화의 바탕 (agentCentral.ts에서 나눔, 12/1): 어느 대화가 지금 중앙인지, 중앙을 보관하지 않기, 옛 중앙의 하위 대화 옮기기,
 * 작업 현황이 함께 읽는 하위 대화 · 비정상 종료 목록, 중앙의 도구가 다룰 수 있는 대화.
 *
 * 중앙은 보관하지 않는다 (12/1 사용자 결정 「중앙 대화에서 보관을 빼고 새로 시작 하나만」): 보관하면 그 중앙에 딸린 하위 대화가 새 중앙으로
 * 옮겨지지 않아, 끝나거나 기다려도 새 중앙이 깨지 않았다. 대화창 정리 · 컨텍스트 관리는 「새로 시작」(요약을 넘기고 하위 대화를 새 중앙으로 옮김) 하나로 한다.
 * 그 전에 보관한 옛 중앙은 지우지 않고 읽기만 하며, 거기 남은 하위 대화는 지금 중앙으로 옮긴다(앱을 켤 때, 중앙을 새로 열 때).
 */
import { CENTRAL_RID, type CentralKid, type CentralState, type Chat } from '@rw/core/contract/agentChats'
import type { ChatBoard } from '@rw/core/contract/agentBoard'
import { boardOf, feedbackTexts } from './agentBoard.js'
import { rowOf, type AgentChatsDeps, type Stored } from './agentChats.js'
import { oneLine } from './agentCentralDigest.js'
import { ReviewChats, type LedgerDeps } from './agentCentralReview.js'
import { crashesOf, lastCrash } from './agentCrash.js'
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

  /** 화면의 작업 현황 「관리하는 대화」 (agentBoard.ts, 12/23 명세 127). 다른 컴퓨터의 대화는 줄이 없다. 중앙이 읽는 kidsOf와 따로 둔다 */
  board(id: string): ChatBoard {
    const c = this.chats.get(id)
    if (c) return boardOf(c, this.chats.values(), feedbackTexts(this.deps.feedback?.dir))
    this.getAny(id) // 없는 대화면 404
    return { kids: [] }
  }

  protected kidsOf(parent: string): CentralKid[] {
    return [...this.chats.values()].filter((k) => k.parent === parent).sort((a, b) => b.updated.localeCompare(a.updated)).map(kidOf)
  }

  /** 중앙의 하위 대화가 아닌 대화 가운데 비정상 종료로 멈춘 것 (작업 현황의 「내 차례」, 11/20) */
  protected crashedOthers(central: string): NonNullable<CentralState['crashed']> {
    return [...this.chats.values()].filter((k) => k.id !== central && k.parent !== central && !k.archived && k.state === 'error').flatMap((k) => {
      const x = lastCrash(k.items)
      return x ? [{ id: k.id, rid: k.rid, title: k.title, at: x.at, text: oneLine(x.text, 160), count: crashesOf(k.items).length }] : []
    })
  }

  protected kidOfCentral(id: string): Stored {
    const k = this.must(id)
    const c = this.central()
    if (!c || k.parent !== c.id) throw new WorkbenchError(400, t('중앙이 연 하위 대화가 아닙니다', 'Not a sub-conversation of the central conversation'))
    return k
  }

  /** chat_answer가 답할 수 있는 대화: 중앙이 연 하위 대화나 피드백 대화 */
  protected answerable(id: string): Stored {
    const k = this.must(id)
    const c = this.central()
    if (!c || (k.parent !== c.id && !k.feedback) || k.id === c.id) throw new WorkbenchError(400, t('중앙이 연 하위 대화나 피드백 대화가 아닙니다', 'Neither a sub-conversation of the central conversation nor a feedback conversation'))
    return k
  }
}
