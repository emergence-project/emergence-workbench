// 피드백 하나의 지금 상태를 보이는 칸: 피드백 표(FeedbackPage.tsx)와 대화의 「관련 피드백」 줄(RelatedLinks.tsx)이 함께 쓴다
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { isLive } from './AgentChatParts'
import type { FeedbackItem } from './api'
import { agentChatsApi } from './api/agentChats'
import { confirmOnly, PASSED_TIP, waitName, type ChatNow, type RowState } from './feedbackRowState'
import { t } from './i18n'
import { qk } from './queries'

/** 맡은 대화의 지금 (만드는 중 · PR): 대화 목록 하나로 모든 줄을 센다 */
export function useChatNow(): (e: FeedbackItem) => ChatNow | undefined {
  const list = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list() })
  return useMemo(() => {
    const chats = list.data?.app ? list.data.chats : []
    return (e: FeedbackItem) => {
      const c = chats.find((x) => x.feedback === e.key || !!x.bundle?.includes(e.key))
      return c && { running: isLive(c.state), ...(c.pr && { pr: c.pr.number }) }
    }
  }, [list.data])
}

const STATE_NAME: Record<RowState['state'], string> = {
  '진행 승인': t('진행 승인', 'Approve to build'), '일부 반영': t('일부 반영', 'Partly done'), '반영 확인': t('반영 확인', 'Check result'), '답 확인': t('답 확인', 'Check answer'), '답 필요': t('답 필요', 'Needs your answer'),
  '만드는 중': t('만드는 중', 'Building'), '에이전트 차례': t('에이전트 차례', 'Agent\'s turn'), 기다림: t('기다림', 'Waiting'), 끝남: t('끝남', 'Done'),
}

/** 상태 칸: 사용자 차례는 주황 점 + 이름, 에이전트 차례는 점 없이 흐리게, 뒤에 흐린 #PR */
export function StateCell({ row }: { row: RowState }) {
  return <span className={`fbp-st${row.mine ? ' mine' : row.state === '끝남' ? ' done' : ' agent'}`} title={row.stopped ? t('중단함', 'Stopped') : row.waits ? t(`PR #${row.waits}이 합쳐지면 자동으로 이어집니다`, `Carries on by itself once PR #${row.waits} is merged`) : undefined}>
    {row.mine && <span className={confirmOnly(row) ? 'turn-dot pale' : 'turn-dot'} role="img" aria-label={t('내 차례', 'Your turn')} />}{row.stopped ? t('중단', 'Stopped') : row.waits ? waitName(row.waits) : STATE_NAME[row.state]}{row.extra && <span className="fbp-st-x" title={row.state === '일부 반영' ? PASSED_TIP : undefined}>{row.extra}</span>}
  </span>
}
