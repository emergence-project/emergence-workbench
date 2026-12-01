/**
 * 피드백 카드를 여는 · 답하는 길 (12/1, 카드의 일 자체는 agentFeedbackCard.ts). 중앙 대화(agentCentral.ts)와 방(agentRoom.ts) 사이의 한 겹이다:
 * agentCentral.ts가 줄 수 한도에 닿아 있어 MockupChats처럼 따로 둔다
 */
import type { Chat, FeedbackCardAnswerBody, FeedbackCardAsked, FeedbackCardText } from '@rw/core/contract/agentChats'
import { CentralChats } from './agentCentral.js'
import { wireOf } from './agentChatsBase.js'
import { answerFeedbackCard, feedbackCardNote, openFeedbackCard, type FeedbackCard } from './agentFeedbackCard.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export class FeedbackCardChats extends CentralChats {
  // 부모 생성자가 요약을 만들 수 있어 필드 초기값 대신 처음 쓸 때 만든다
  private cardsTold?: Set<string>

  /** 중앙의 feedback_add: 피드백 파일에 쓰지 않고 중앙 대화에 카드를 연다. 누가 이 길을 부르든 결과는 사용자에게 묻는 카드뿐이다 */
  feedbackCardAsk(b: FeedbackCardText): FeedbackCardAsked {
    if (!this.deps.feedback) throw new WorkbenchError(404, t('피드백 폴더가 설정되지 않았음', 'No feedback folder is set'))
    const c = this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    const { card, opened } = openFeedbackCard(c, b)
    if (opened) this.touch(c)
    return { card: card.id, chat: c.id }
  }

  /** 사용자가 카드에 답한다 (화면의 길만 부른다, routes/agentCentral.ts). 답한 카드를 함께 돌려준다 (올렸으면 부르는 쪽이 올리기 · 맡기기를 건다) */
  feedbackCardAnswer(id: string, b: FeedbackCardAnswerBody, version?: string): { chat: Chat; card: FeedbackCard } {
    const c = this.must(id)
    const fb = this.deps.feedback
    const card = answerFeedbackCard(c, b, fb && { dir: fb.dir, ...(version && { version }) })
    this.touch(c)
    return { chat: wireOf(c), card }
  }

  /** 중앙의 요약 앞에 붙는 줄에 카드 소식을 더한다: 기다리는 카드와, 사용자가 답한 카드를 한 번씩 (중앙이 올라갔는지 모른 채 말하지 않게) */
  protected override reviewLine(): string {
    const c = this.central()
    return `${super.reviewLine()}${c ? feedbackCardNote(c.items, (this.cardsTold ??= new Set())) : ''}`
  }
}
