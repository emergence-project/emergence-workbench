import { useQuery } from '@tanstack/react-query'
import { useChatList, waitLine } from '../AgentChatParts'
import { toAnswer } from '../agentSeen'
import { api, type ChatRow } from '../api'
import { t } from '../i18n'
import { chatPlaceName } from '../PlaceMark'
import { qk } from '../queries'
import { go } from '../router'
import { PhoneGroup, PhoneLine } from './lines'

/**
 * 허락 카드가 열린 대화, 새것부터 (2027-01-02 사용자 승인 시안 phone-v2): 그 대화는 답할 때까지 멈춰 있다.
 * 앱 고치기 대화(합치기 등)도 든다: 「앱의 일은 홈의 ⚙ 관리에만」(12/26)의 예외는 이 묶음 하나뿐이고, 홈 탭의 수는 그대로 연구의 것만 센다.
 */
export const openAsks = (chats: readonly ChatRow[]): ChatRow[] =>
  chats.filter((c) => !c.archived && c.waiting?.kind === 'ask' && toAnswer(c)).sort((a, b) => b.updated.localeCompare(a.updated))

export const useOpenAsks = (): ChatRow[] => openAsks(useChatList().data?.chats ?? [])

/** 홈과 에이전트 탭의 맨 위. 열린 카드가 없으면 아무것도 그리지 않는다. 줄을 누르면 카드가 입력란 위에 있는 그 대화로 간다 */
export function PhoneAsks({ asks }: { asks: readonly ChatRow[] }) {
  const projects = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches
  if (!asks.length) return null
  return (
    <PhoneGroup title={t(`허락을 기다림 ${asks.length}`, `Waiting for permission ${asks.length}`)} ui="폰 허락을 기다림">
      {asks.map((c) => <PhoneLine key={c.id} ui="폰 허락 줄" item={c.title} title={c.title} sub={[chatPlaceName(c.rid, projects), waitLine(c.waiting)].join(' · ')} end={t('답하기', 'Answer')} onClick={() => go({ page: 'agent', id: c.id })} />)}
    </PhoneGroup>
  )
}
