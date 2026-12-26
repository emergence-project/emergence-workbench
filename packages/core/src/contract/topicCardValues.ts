/** 주제 제안 카드(topicCard.ts)의 값 견주기. 카드를 여는 서버와 저장하는 화면이 같은 기준을 쓴다. 화면 번들에 zod가 들어가지 않게 타입만 가져온다 */
import type { Topic } from './research.js'
import type { TopicCard, TopicChange } from './topicCard.js'

export type TopicField = keyof TopicChange
export type TopicValues = Required<TopicChange>
/** 카드에 보이는 차례 */
const TOPIC_FIELDS = ['title', 'description'] as const satisfies readonly TopicField[]

export const topicValues = (t: Pick<Topic, 'title' | 'description'>): TopicValues => ({ title: t.title, description: t.description ?? '' })
export const topicFieldsOf = (p: TopicChange): TopicField[] => TOPIC_FIELDS.filter((k) => p[k] !== undefined)
/** 아직 바꿀 것: 제안 가운데 지금 값과 다른 칸만 */
export const topicLeft = (next: TopicChange, cur: TopicValues): TopicChange => Object.fromEntries(topicFieldsOf(next).filter((k) => next[k] !== cur[k]).map((k) => [k, next[k]]))
/** 카드가 열린 뒤 다른 곳에서 바뀐 칸: 지금 값이 카드를 열 때의 값도 제안도 아니다 */
export const topicMoved = (card: Pick<TopicCard, 'now' | 'next'>, cur: TopicValues): TopicField[] =>
  topicFieldsOf(card.next).filter((k) => cur[k] !== card.now[k] && cur[k] !== card.next[k])
