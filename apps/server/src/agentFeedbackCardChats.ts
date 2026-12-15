/**
 * 피드백 카드를 여는 · 답하는 길 (12/1, 카드의 일 자체는 agentFeedbackCard.ts). 중앙 대화(agentCentral.ts)와 방(agentRoom.ts) 사이의 한 겹이다:
 * agentCentral.ts가 줄 수 한도에 닿아 있어 MockupChats처럼 따로 둔다
 */
import type { Chat, FeedbackCardAnswerBody, FeedbackCardAsked, FeedbackCardReviseBody, FeedbackCardText, ProjectCardAnswerBody, ProjectCardAskBody } from '@rw/core/contract/agentChats'
import { CentralChats } from './agentCentral.js'
import { wireOf } from './agentChatsBase.js'
import { answerFeedbackCard, feedbackCardNote, openFeedbackCard, openFeedbackCards, reviseFeedbackCard, type FeedbackCard } from './agentFeedbackCard.js'
import { answerProjectCard, firstTask, openProjectCard, openProjectCards, projectCardNote, tidyProject } from './agentProjectCard.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export class FeedbackCardChats extends CentralChats {
  // 부모 생성자가 요약을 만들 수 있어 필드 초기값 대신 처음 쓸 때 만든다
  private cardsTold?: Set<string>
  private projectsTold?: Set<string>

  /**
   * feedback_add: 피드백 파일에 쓰지 않고 그 대화에 카드를 연다. 누가 이 길을 부르든 결과는 사용자에게 묻는 카드뿐이다.
   * chat = 중앙이 아닌 앱 안 대화(12/2 사용자 「대화에서 명시적으로 요청한 것은 바로 피드백 카드로」), 없으면 중앙 대화
   */
  feedbackCardAsk(b: FeedbackCardText & { chat?: string }): FeedbackCardAsked {
    if (!this.deps.feedback) throw new WorkbenchError(404, t('피드백 폴더가 설정되지 않았음', 'No feedback folder is set'))
    const c = b.chat ? this.must(b.chat) : this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    const { card, opened } = openFeedbackCard(c, { kind: b.kind, target: b.target, text: b.text })
    if (opened) this.touch(c)
    return { card: card.id, chat: c.id }
  }

  /** feedback_revise: 카드를 연 대화가 답 전의 카드를 고치거나 거둔다 (12/14). 올리기는 여전히 사용자만 */
  feedbackCardRevise(b: FeedbackCardReviseBody): FeedbackCardAsked {
    const c = b.chat ? this.must(b.chat) : this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    const card = reviseFeedbackCard(c, b)
    this.touch(c)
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

  /** project_propose (12/14 피드백 14:38): 중앙 대화에 프로젝트 제안 카드를 연다. 아무것도 만들지 않는다. fallbackParent = 만들 곳을 적지 않았을 때 (등록된 프로젝트들의 폴더) */
  projectCardAsk(b: ProjectCardAskBody, fallbackParent: string): FeedbackCardAsked {
    const c = this.central()
    if (!c) throw new WorkbenchError(409, t('중앙 대화가 없습니다', 'There is no central conversation'))
    const { card, opened } = openProjectCard(c, tidyProject(b, fallbackParent))
    if (opened) this.touch(c)
    return { card: card.id, chat: c.id }
  }

  /** 사용자가 프로젝트 제안 카드에 답한다 (화면의 길만). 만들었으면 그 프로젝트의 대화를 열어 제안을 첫 지시로 넘긴다 (못 열어도 만든 것은 그대로) */
  async projectCardAnswer(id: string, b: ProjectCardAnswerBody): Promise<Chat> {
    const c = this.must(id)
    const card = answerProjectCard(c, b)
    this.touch(c)
    if (card.answer === 'made' && card.rid) {
      try {
        const r = await this.openOrHold({ role: 'project', title: card.proj.title.slice(0, 60), task: firstTask(card.proj), project: card.rid })
        if (r.kid) { card.kid = r.kid.id; this.touch(c) }
      } catch { /* 대화를 못 열면 카드에 링크가 없을 뿐: 중앙이 소식을 듣고 연다 */ }
    }
    return wireOf(c)
  }

  /**
   * 중앙 새로 시작 (12/1 검토): 답 없는 피드백 카드를 새 중앙으로 옮긴다. 옛 중앙은 보관되어 카드가 보이지 않게 되고, 답 소식도 새 중앙이 들어야 한다.
   * 옮기지 못해도 새로 시작은 그대로 둔다(카드는 옛 중앙에 남아 보관함에서 답할 수 있다)
   */
  override freshStart(from: string, text: string): Chat {
    const made = super.freshStart(from, text)
    // 옛 중앙은 보관되며 줄이 압축될 수 있다: must로 풀어 읽는다
    const old = this.chats.has(from) ? this.must(from) : undefined, c = this.chats.get(made.id)
    const open = old && c && old !== c ? [...openFeedbackCards(old.items), ...openProjectCards(old.items)] : []
    if (!old || !c || !open.length) return made
    old.items = old.items.filter((it) => !open.some((x) => x === it))
    c.items.push(...open)
    this.touch(old)
    this.touch(c)
    return wireOf(c)
  }

  /** 중앙의 요약 앞에 붙는 줄에 카드 소식을 더한다: 기다리는 카드와, 사용자가 답한 카드를 한 번씩 (중앙이 올라갔는지 모른 채 말하지 않게) */
  protected override reviewLine(): string {
    const c = this.central()
    return `${super.reviewLine()}${c ? feedbackCardNote(c.items, (this.cardsTold ??= new Set())) + projectCardNote(c.items, (this.projectsTold ??= new Set())) : ''}`
  }
}
