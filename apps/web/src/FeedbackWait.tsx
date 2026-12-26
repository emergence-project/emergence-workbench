// 다른 PR을 기다리는 피드백 (명세 145): 보고서의 첫 줄 · 「기다리는 PR」 줄 · 행동 줄. FeedbackReport.tsx가 길어 나눴다
import { useState } from 'react'
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import type { FeedbackWait } from '@rw/core/contract/feedback'
import { api } from './api'
import { agentChatsApi } from './api/agentChats'
import { stateName } from './AgentChats'
import { t } from './i18n'
import { Button, TextButton } from './parts/Button'
import { qk } from './queries'
import { href } from './router'

/** 기다리는 PR의 지금. waits가 없으면 읽지 않는다 */
export interface WaitState { key: string; query: UseQueryResult<FeedbackWait> }
export function useFeedbackWait(key: string, waits?: number): WaitState {
  return { key, query: useQuery({ queryKey: qk.feedbackWait(key), queryFn: () => api.feedbackWait(key), enabled: !!waits, staleTime: 60_000, retry: 1 }) }
}

/** 합치기를 요청할 수 있나: 이 컴퓨터의 대화가 만든 열려 있는 PR이고, 지금 커밋에 아직 요청하지 않았다. 주황 표시와 단추가 함께 쓴다 */
export const canAsk = ({ query: { data: w } }: WaitState): boolean => !!w?.chat && w.state === 'open' && !w.sent

export const WaitLead = ({ n, wait }: { n: number; wait: WaitState }) => (
  <p className="fbp-lead" data-ui="첫 줄 물음"><b className={canAsk(wait) ? undefined : 'pale'}>{t(`PR #${n}이 합쳐지기를 기다립니다.`, `Waiting for PR #${n} to merge.`)}</b> {t('합쳐지면 이 피드백은 자동으로 이어집니다.', 'This feedback carries on by itself once it does.')}</p>
)

const CI: Record<FeedbackWait['ci'], string> = {
  passed: t('검사 통과', 'Checks passed'), failed: t('검사 실패', 'Checks failed'), pending: t('검사 중', 'Checks running'), none: t('검사 없음', 'No checks'),
}

/** 「기다리는 PR」 줄: 번호와 제목, 그 아래 맡은 대화(이름을 누르면 열린다) · 검사 결과 · 내 허락이 필요한지. PR의 주소를 여는 링크는 앱의 대화가 만들지 않은 PR에만 둔다 (명세 145) */
export function WaitRow({ n, wait: { query } }: { n: number; wait: WaitState }) {
  const w = query.data
  const chats = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list() })
  if (!w) return <span className="fbp-wait-pr"><b>#{n}</b> {query.error ? <span className="error-text">{query.error.message}</span> : <span className="muted">{t('읽는 중', 'Loading')}</span>}</span>
  const chat = w.chat && chats.data?.chats.find((c) => c.id === w.chat!.id)
  const facts = [
    !w.chat && t('이 컴퓨터의 대화가 만든 PR이 아님', 'Not made by a conversation on this computer'),
    chat && stateName(chat),
    ...(w.state === 'open' ? [CI[w.ci], w.risk ? t('고위험이라 내 허락이 있어야 합쳐짐', 'High-risk: needs your permission to merge') : t('고위험이 아니라 합치기 설정대로 합쳐짐', 'Not high-risk: merges by your merge setting')]
      : [w.state === 'merged' ? t('합쳐짐 · 곧 이어집니다', 'Merged · carries on soon') : t('합쳐지지 않고 닫힘 · 곧 이어집니다', 'Closed without merging · carries on soon')]),
  ].filter(Boolean)
  return <>
    <span className="fbp-wait-pr">{w.chat ? <><b>#{w.number}</b> {w.title}</> : <TextButton inherit data-ui="기다리는 PR 열기" href={w.url} target="_blank" rel="noreferrer"><b>#{w.number}</b> {w.title}</TextButton>}</span>
    <span className="fbp-wait-facts">{w.chat && <>{t('맡은 대화', 'Conversation')} <TextButton inherit className="fbp-spot" data-ui="기다리는 PR의 대화 열기" href={href({ page: 'agent', id: w.chat.id })}>{w.chat.title}</TextButton> · </>}{facts.join(' · ')}</span>
  </>
}

/**
 * 행동 줄: 단추는 「합치기 요청」 하나 (12/26 사용자 결정). 요청해도 합쳐지는 것은 아니다: 고위험이면 그 대화가 여는 허락 카드에서 사용자가 허락해야 한다.
 * 같은 커밋에는 한 번만 보낸다(서버가 막는다). 보낸 뒤에는 단추 대신 「요청했습니다.」, 새 커밋이 올라오면 단추가 다시 보인다. 할 말은 보고서 아래 입력란에 적는다
 */
export function WaitFoot({ wait }: { wait: WaitState }) {
  const { key, query } = wait
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const w = query.data
  const asks = canAsk(wait)
  const asked = !!w?.sent && w.state === 'open'
  const request = () => {
    setBusy(true)
    void api.requestFeedbackMerge(key).then((r) => { client.setQueryData(qk.feedbackWait(key), r); setError(null) }, (err: Error) => setError(err.message)).finally(() => setBusy(false))
  }
  if (!asks && !asked && !error) return null
  return (
    <div className="fbp-foot">
      <span className="muted fbp-foot-hint" role="status">{asks ? t('바로 합쳐지지 않습니다.', 'It is not merged right away.') : asked && t('요청했습니다.', 'Requested.')}</span>
      <span className="sp" />
      {error && <span className="error-text" role="alert">{error}</span>}
      {asks && <Button type="button" primary data-ui="합치기 요청" disabled={busy} onClick={request}>{t('합치기 요청', 'Request merge')}</Button>}
    </div>
  )
}
