/**
 * 주제 제안 카드 (12/25 피드백 18:59, 시안 topic-card-a2): 프로젝트 대화의 topic_propose는 카드만 연다. 여기서는 주제를 쓰지 않는다.
 * - 프로젝트는 그 대화의 것이다. 이름과 설명 말고는 계약(TopicChange)에 없어 거절된다.
 * - 값은 저장할 때와 같은 기준으로 먼저 다듬고 본다: 누른 뒤에야 저장이 거절되는 카드를 열지 않는다.
 * - 카드 하나는 주제 하나다. 같은 주제의 새 제안만 답하지 않은 옛 카드를 대신한다.
 * - 저장과 답은 프로젝트 정보 카드와 같다 (agentInfoCard.ts): 화면이 저장하고, 답은 다음 말 앞에 한 번 붙여 전한다.
 */
import crypto from 'node:crypto'
import type { Chat } from '@rw/core/contract/agentChats'
import type { InfoAnswerBody } from '@rw/core/contract/projectInfoCard'
import type { TopicAskBody, TopicAsked, TopicCard } from '@rw/core/contract/topicCard'
import { topicFieldsOf, topicLeft, topicValues } from '@rw/core/contract/topicCardValues'
import { now, wireOf, type Stored } from './agentChatsBase.js'
import { InfoChats, type Answered } from './agentInfoCard.js'
import { t } from './i18n.js'
import type { Registry } from './registry.js'
import { readTopics, tidyTopicText } from './topics.js'
import { WorkbenchError } from './workbench.js'

const cardsOf = (c: Stored): TopicCard[] => c.packed ? [] : c.items.filter((x): x is TopicCard => x.kind === 'topic')

/** 에이전트에게 전하는 답 */
export function topicNote(it: TopicCard): string {
  const head = `Topic card ${it.id} (topic ${it.topic}: ${topicFieldsOf(it.next).join(', ')})`
  if (it.answer === 'dropped') return `${head}: the user chose not to change it. Do not propose it again unless the user asks.`
  return `${head}: the user changed the topic${it.edited ? ' after editing your values; read project_status for the values now' : ' as you proposed'}.`
}

export abstract class TopicCardChats extends InfoChats {
  /** topic_propose: 카드를 연다. 아무것도 바꾸지 않는다 */
  topicAsk(id: string, b: TopicAskBody, registry: Registry): TopicAsked {
    const c = this.mustProject(id, t('프로젝트 대화만 주제를 제안할 수 있습니다', 'Only a conversation of a research project can propose a topic change'))
    const wb = registry.get(c.rid), topics = readTopics(wb), topic = topics.find((x) => x.id === b.topic)
    if (!topic) throw new WorkbenchError(404, t(`없는 주제: ${b.topic}`, `No topic with id ${b.topic}. Topic ids: ${topics.map((x) => x.id).join(', ') || '(none)'}`))
    const cur = topicValues(topic), next = topicLeft(tidyTopicText(b.changes), cur), fields = topicFieldsOf(next)
    if (!fields.length) throw new WorkbenchError(400, t('지금 값과 다른 칸이 없습니다', 'Nothing to change: every value you sent is already the current one'))
    const card: TopicCard = { kind: 'topic', at: now(), id: crypto.randomBytes(6).toString('hex'), rid: c.rid, project: wb.readResearch().title, topic: topic.id, now: cur, next, why: b.why }
    const open = cardsOf(c).filter((x) => !x.answer && x.topic === topic.id)
    const key = (x: TopicCard) => JSON.stringify([x.now, x.next, x.why])
    const dup = open.find((x) => key(x) === key(card))
    if (dup) return { card: dup.id, title: cur.title, fields, replaced: false }
    for (const x of open) { x.answer = 'withdrawn'; x.answeredAt = now() }
    c.items.push(card)
    this.touch(c)
    return { card: card.id, title: cur.title, fields, replaced: open.length > 0 }
  }

  /** 사용자가 카드에 답한다 (화면의 길만, routes/agentCentral.ts). changed = 화면이 이미 저장했다 */
  topicAnswer(id: string, b: InfoAnswerBody): Chat {
    const c = this.must(id), it = cardsOf(c).find((x) => x.id === b.card)
    if (!it || it.answer || c.machine) throw new WorkbenchError(409, t('이미 답했거나 없는 주제 카드입니다', 'This topic card was already answered or does not exist'))
    it.answer = b.answer === 'drop' ? 'dropped' : 'changed'
    it.answeredAt = now()
    if (it.answer === 'changed' && b.edited) it.edited = true
    this.touch(c)
    return wireOf(c)
  }

  protected override answered(c: Stored): Answered[] {
    return [...super.answered(c), ...cardsOf(c).map((card) => ({ card, note: () => topicNote(card) }))]
  }
}
