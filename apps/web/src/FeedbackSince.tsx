// 보고서를 쓴 뒤 대화가 이어졌을 때 보고서 표에 두는 한 줄 (12/23 피드백 「보고서와 대화가 항상 맞아야 한다」)
import type { FeedbackItem } from './api'
import { useChat } from './AgentChatParts'
import { useFeedbackChat } from './FeedbackAgentLine'
import { whenOf } from './FeedbackConversation'
import { sinceReport } from './feedbackChatPart'
import { t } from './i18n'
import { LinkText } from './memo'

/** 글의 첫 줄: 굵게 · 제목 표시는 떼고 */
const firstLine = (text: string) => (text.split('\n').find((l) => l.trim()) ?? '').replace(/^#+\s+/, '').replaceAll('**', '')

/** 보고서가 대화보다 뒤처졌으면 대화의 마지막 에이전트 글 첫 줄과 시각. 아니면 아무것도 없다 */
export function SinceReport({ e }: { e: FeedbackItem }) {
  const { chat } = useFeedbackChat(e)
  const items = useChat(chat?.id ?? '', !!chat && !!e.status).data?.items
  const last = items && sinceReport(items, e.key)
  if (!last) return null
  return (
    <div className="fbp-rep-row" data-ui="보고서 뒤의 대화">
      <dt>{t('보고서 이후', 'Since the report')}</dt>
      <dd className="fbp-rep-cell"><LinkText text={firstLine(last.text)} /> <span className="muted">{whenOf(last.at)} · {t('보고서를 쓴 뒤 대화가 이어졌습니다. 전체는 아래 대화에 있습니다', 'The conversation went on after this report. See all of it below')}</span></dd>
    </div>
  )
}
