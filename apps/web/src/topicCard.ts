// 주제 제안 카드(AgentTopicCard.tsx)의 읽기와 저장. 주제 수정 창과 같은 길(patchTopic)로 쓴다
import type { TopicCard } from '@rw/core/contract/topicCard'
import { topicFieldsOf, topicLeft, topicMoved, topicValues, type TopicField } from '@rw/core/contract/topicCardValues'
import type { TopicsOverview } from '@rw/core/contract/notes'
import type { notesApi } from './api'
import { t } from './i18n'

export const TOPIC_LABEL: Record<TopicField, string> = { title: t('이름', 'Name'), description: t('설명', 'Description') }
export const topicNames = (it: Pick<TopicCard, 'next'>) => topicFieldsOf(it.next).map((f) => TOPIC_LABEL[f]).join(' · ')

/** 카드가 열린 뒤 바뀐 칸이 있다는 글 */
export const topicMovedText = (fields: readonly TopicField[]) => t(`카드가 열린 뒤 다른 곳에서 바뀐 칸이 있습니다: ${fields.map((f) => TOPIC_LABEL[f]).join(' · ')}`, `Changed elsewhere after this card opened: ${fields.map((f) => TOPIC_LABEL[f]).join(', ')}`)

export type TopicStore = Pick<ReturnType<typeof notesApi>, 'topicsOverview' | 'patchTopic'>

/** 그 주제의 지금 모습과 research.yaml의 해시. 지워졌으면 topic이 없다 */
export async function readTopic(it: Pick<TopicCard, 'topic'>, s: Pick<TopicStore, 'topicsOverview'>): Promise<{ topic?: TopicsOverview['topics'][number]; hash: string }> {
  const { topics, hash } = await s.topicsOverview()
  return { topic: topics.find((x) => x.id === it.topic), hash }
}

/**
 * 「바꾸기」: 제안한 칸만 저장한다. 카드가 열린 뒤 다른 곳에서 바뀐 칸이 하나라도 있으면 아무것도 쓰지 않고 그 칸들을 돌려준다.
 * 주제가 지워졌으면 'gone'. 이미 제안과 같은 칸은 다시 쓰지 않는다
 */
export async function applyTopic(it: Pick<TopicCard, 'topic' | 'now' | 'next'>, s: TopicStore): Promise<TopicField[] | 'gone'> {
  const { topic, hash } = await readTopic(it, s)
  if (!topic) return 'gone'
  const cur = topicValues(topic), moved = topicMoved(it, cur)
  if (moved.length) return moved
  const left = topicLeft(it.next, cur)
  if (topicFieldsOf(left).length) await s.patchTopic(it.topic, left, hash)
  return []
}
