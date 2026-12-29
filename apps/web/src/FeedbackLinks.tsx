/**
 * 피드백과 대화의 연결 (명세 155): 보고서의 「관련 대화」(FeedbackReport.tsx)와 앱을 고치는 대화의 링크 보기에 있는 「관련 피드백」(AgentChats.tsx).
 * 어느 것이 이어지는지는 서버(feedbackLinks.ts)가 정하고, 줄은 노트와 대화의 링크 보기와 같은 것을 쓴다 (RelatedLinks.tsx)
 */
import { useQuery } from '@tanstack/react-query'
import type { FeedbackLink } from '@rw/core/contract/feedback'
import { ChatStateMark, stateName, useChatList } from './AgentChatParts'
import { ANYWHERE, openChatInSidebar } from './agentPanelOpen'
import { shownState } from './agentSeen'
import { api, APP_RID, type Chat, type FeedbackItem } from './api'
import { openBeside } from './chatOpen'
import { feedbackSummary } from './feedbackFormat'
import { rowState } from './feedbackRowState'
import { StateCell, useChatNow } from './FeedbackState'
import { t } from './i18n'
import { LinkGroup, MoreList } from './InfoViews'
import { LinkChip } from './parts/LinkChip'
import { qk } from './queries'
import { RelatedRow } from './RelatedLinks'

const ROLE: Record<FeedbackLink['role'], { name: string; tip: string }> = {
  owner: { name: t('맡음', 'Handles'), tip: t('이 피드백의 처리 기록을 적는 대화', 'The conversation that writes the handling record of this feedback') },
  maker: { name: t('만듦', 'Built'), tip: t('고친 PR을 냈거나, 맡은 대화가 일을 맡긴 대화', 'The conversation that opened the pull request with the fix, or was given the work by the one that handles it') },
}
const Role = ({ role }: { role: FeedbackLink['role'] }) => <span className="rel-role" title={ROLE[role].tip}>{ROLE[role].name}</span>

/** 이 피드백과 이어진 대화: 맡은 대화 먼저 */
export const useFeedbackLinks = (key: string): FeedbackLink[] =>
  useQuery({ queryKey: qk.feedbackLinks('key', key), queryFn: () => api.feedbackLinks({ key }) }).data ?? []

/** 보고서의 「관련 대화」: 누르면 피드백 옆에서 열린다. 오른쪽 끝은 일하는 중 · 내 차례 · 오류면 그 상태, 아니면 PR, PR이 없으면 상태 */
export function FeedbackChats({ links }: { links: FeedbackLink[] }) {
  const chats = useChatList(undefined).data?.chats
  return <MoreList items={links} empty={t('없음', 'None')} render={({ chat, title, role }) => {
    const c = chats?.find((x) => x.id === chat), state = c && shownState(c)
    return <RelatedRow
      chip={<><LinkChip kind="agent" title={title} data-ui="관련 대화 링크" onClick={() => openChatInSidebar(ANYWHERE, chat)}>{title}</LinkChip><Role role={role} /></>}
      meta={c && state && (state === 'running' || state === 'waiting' || state === 'error' || !c.pr ? <ChatStateMark state={state} name={stateName(c)} label /> : `#${c.pr.number}`)} />
  }} />
}

export interface ChatFeedbackLinks { rows: { item: FeedbackItem; role: FeedbackLink['role'] }[]; count: number }
/** 앱을 고치는 대화의 링크 보기를 볼 때(shown)만 받는다. 다른 대화면 없음 */
export function useChatFeedback(chat: Chat | undefined, shown: boolean): ChatFeedbackLinks | undefined {
  const on = shown && chat?.rid === APP_RID
  const links = useQuery({ queryKey: qk.feedbackLinks('chat', chat?.id ?? ''), queryFn: () => api.feedbackLinks({ chat: chat!.id }), enabled: on }).data
  const entries = useQuery({ queryKey: qk.feedbackAll, queryFn: () => api.feedbackAll(), enabled: on }).data?.entries
  if (!on || !links || !entries) return undefined
  const rows = links.flatMap(({ key, role }) => { const item = entries.find((e) => e.key === key); return item ? [{ item, role }] : [] })
  return { rows, count: rows.length }
}

/** 「관련 피드백」: 누르면 피드백 화면에서 그 항목이 열리고 이 대화는 오른쪽 사이드바에 남는다 */
export function ChatFeedback({ chat, links }: { chat: Chat; links: ChatFeedbackLinks }) {
  const chatNow = useChatNow()
  if (!links.count) return <span className="muted ac-hint" data-ui="이 대화 링크 없음">{t('이 대화가 맡거나 만든 피드백이 없습니다', 'This conversation has not handled or built any feedback')}</span>
  return <LinkGroup label={t('관련 피드백', 'Related feedback')} count={links.count} hint={t('이 대화가 맡거나 만든 피드백', 'Feedback this conversation handles or built')} ui="관련 피드백">
    <MoreList items={links.rows} empty={t('없음', 'None')} render={({ item, role }) => {
      const name = feedbackSummary(item.status?.clean ?? item.text)
      return <RelatedRow
        chip={<><LinkChip kind="feedback" title={name} data-ui="관련 피드백 링크" onClick={() => openBeside(ANYWHERE, chat.id, { page: 'feedback', key: item.key })}>{name}</LinkChip><Role role={role} /></>}
        meta={<StateCell row={rowState(item, chatNow(item))} />} />
    }} />
  </LinkGroup>
}
