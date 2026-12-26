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

export const WaitLead = ({ n }: { n: number }) => (
  <p className="fbp-lead" data-ui="첫 줄 물음"><b>{t(`PR #${n}이 합쳐지기를 기다립니다.`, `Waiting for PR #${n} to merge.`)}</b> {t('합쳐지면 이 피드백은 자동으로 이어집니다.', 'This feedback carries on by itself once it does.')}</p>
)

const CI: Record<FeedbackWait['ci'], string> = {
  passed: t('검사 통과', 'Checks passed'), failed: t('검사 실패', 'Checks failed'), pending: t('검사 중', 'Checks running'), none: t('검사 없음', 'No checks'),
}

/** 「기다리는 PR」 줄: 번호와 제목, 그 아래 맡은 대화 · 검사 결과 · 내 허락이 필요한지 */
export function WaitRow({ n, wait: { query } }: { n: number; wait: WaitState }) {
  const w = query.data
  const chats = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list() })
  if (!w) return <span className="fbp-wait-pr"><b>#{n}</b> {query.error ? <span className="error-text">{query.error.message}</span> : <span className="muted">{t('읽는 중', 'Loading')}</span>}</span>
  const chat = w.chat && chats.data?.chats.find((c) => c.id === w.chat!.id)
  const facts = [
    w.chat ? t(`맡은 대화 「${w.chat.title}」`, `Conversation "${w.chat.title}"`) : t('이 컴퓨터의 대화가 만든 PR이 아님', 'Not made by a conversation on this computer'),
    chat && stateName(chat),
    ...(w.state === 'open' ? [CI[w.ci], w.risk ? t('고위험이라 내 허락이 있어야 합쳐짐', 'High-risk: needs your permission to merge') : t('고위험이 아니라 합치기 설정대로 합쳐짐', 'Not high-risk: merges by your merge setting')]
      : [w.state === 'merged' ? t('합쳐짐 · 곧 이어집니다', 'Merged · carries on soon') : t('합쳐지지 않고 닫힘 · 곧 이어집니다', 'Closed without merging · carries on soon')]),
  ].filter(Boolean)
  return <>
    <span className="fbp-wait-pr"><TextButton inherit href={w.url} target="_blank" rel="noreferrer"><b>#{w.number}</b> {w.title}</TextButton></span>
    <span className="fbp-wait-facts">{facts.join(' · ')}</span>
  </>
}

/**
 * 행동 줄: 의견 보내기 · 맡은 대화 열기(앱의 대화가 만들지 않은 PR이면 PR 열기) · 합치기 준비 맡기기.
 * 준비를 맡겨도 합쳐지는 것은 아니다: 고위험이면 그 대화가 여는 허락 카드에서 사용자가 허락해야 한다. 같은 커밋에는 한 번만 보낸다(서버가 막는다)
 */
export function WaitFoot({ wait: { key, query }, onReply, talks }: { wait: WaitState; onReply(): void; talks: boolean }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const w = query.data
  const prepare = () => {
    setBusy(true)
    void api.prepareFeedbackWait(key).then((r) => { client.setQueryData(qk.feedbackWait(key), r); setError(null) }, (err: Error) => setError(err.message)).finally(() => setBusy(false))
  }
  const canPrepare = !!w?.chat && w.state === 'open'
  return (
    <div className="fbp-foot">
      <span className="muted fbp-foot-hint">{canPrepare && (w.risk
        ? t('맡은 대화가 합칠 준비를 하고 허락을 묻습니다. 바로 합쳐지지 않습니다.', 'That conversation gets the pull request ready and asks for your permission. It is not merged right away.')
        : t('맡은 대화가 합칠 준비를 합니다. 준비되면 합치기 설정대로 합쳐집니다.', 'That conversation gets the pull request ready. It then merges by your merge setting.'))}</span>
      <span className="sp" />
      {error && <span className="error-text" role="alert">{error}</span>}
      <Button type="button" data-ui="의견 남기기" disabled={talks} title={talks ? t('자동 처리를 켜서 아래 대화에 바로 말합니다', 'Auto handling is on: talk in the conversation below') : undefined} onClick={onReply}>{t('의견 보내기', 'Send a reply')}</Button>
      {w && (w.chat
        ? <Button data-ui="기다리는 PR의 대화 열기" href={href({ page: 'agent', id: w.chat.id })}>{t('맡은 대화 열기', 'Open its conversation')}</Button>
        : <Button data-ui="기다리는 PR 열기" href={w.url} target="_blank" rel="noreferrer">{t('PR 열기', 'Open the pull request')}</Button>)}
      {canPrepare && <Button type="button" primary data-ui="합치기 준비 맡기기" disabled={busy || w.sent} onClick={prepare}
        title={w.sent ? t('이 커밋에는 이미 맡겼습니다. 맡은 대화가 새 커밋을 올리면 다시 맡길 수 있습니다', 'Already asked for this commit. You can ask again after a new commit') : undefined}>{w.sent ? t('맡김', 'Asked') : t('합치기 준비 맡기기', 'Ask to get it ready')}</Button>}
    </div>
  )
}
