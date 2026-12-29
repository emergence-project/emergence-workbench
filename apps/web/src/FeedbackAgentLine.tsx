// 피드백 항목의 「에이전트에게 맡기기」와 맡은 대화 찾기. FeedbackPage.tsx가 길어 나눴다
import { agentTurns, centralUnconfirmed } from '@rw/core'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type FeedbackItem } from './api'
import { agentChatsApi, type ChatRow } from './api/agentChats'
import { isLive } from './AgentChats'
import { Icon } from './icons'
import { HERE, t } from './i18n'
import { qk } from './queries'
import { IconButton } from './parts/Button'

/** 피드백 항목을 맡은 대화와 그 상태. 사용자가 그 뒤에 답했으면(승인 · 수정 · 진행 · 중단) 지난 대화는 보이지 않는다(show) */
export function useFeedbackChat(e: FeedbackItem) {
  const list = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list() })
  const chat: ChatRow | undefined = list.data?.chats.find((c) => c.feedback === e.key || !!c.bundle?.includes(e.key))
  const live = !!chat && isLive(chat.state)
  const answeredAfter = !!chat && !!e.review && new Date(e.review.at).getTime() > new Date(chat.updated).getTime()
  return { list: list.data, chat, live, show: !!list.data?.app && !!chat && (live || !answeredAfter) }
}

/**
 * 맡은 대화가 아직 마치지 않아 「이대로 진행」을 누르지 못하는 까닭 (12/26 피드백 21:49). 마쳤거나 대화가 없으면 undefined.
 * 그동안 누른 진행은 대화가 마친 뒤에야 닿고, 그 사이 보고서가 새 판이 될 수 있다. 대화에 말하는 것은 막지 않는다
 */
export function goHold(state: ChatRow['state'] | undefined): string | undefined {
  if (!state || !isLive(state)) return undefined
  return state === 'waiting' ? t('에이전트가 대화에서 답을 기다립니다. 먼저 대화에서 답해 주세요.', 'The agent is waiting for your answer in the conversation. Answer there first.')
    : t('에이전트가 일하는 중입니다. 마치면 진행할 수 있습니다.', 'The agent is working. You can go ahead when it finishes.')
}

/**
 * 자동 처리를 켠 항목은 의견을 보내는 대신 맡은 대화와 이야기한다 (12/23 피드백 「자동 처리면 대화, 아니면 의견 보내기」): 종류 고르기가 없다.
 * 확인 전인 중앙 대화의 글은 빼고: 그 확인(진행 · 논의 · 중단)은 사용자가 화면에서만 한다 (규약 6절 0)
 */
export const talksNow = (e: FeedbackItem, app: boolean, mode: string | undefined): boolean => app && mode === 'instant' && !centralUnconfirmed(e)

/** 화면에 그대로 띄울 수 있는 맡은 대화: 이 컴퓨터(서버)의 것이고 여러 항목을 묶은 옛 대화가 아니다 */
export const ownTalk = (c: Pick<ChatRow, 'machine' | 'bundle'>): boolean => !c.machine && (c.bundle?.length ?? 0) < 2

/**
 * 자동 처리를 켠 항목인지(on)와 그대로 띄울 대화(chat). chat이 없으면 첫 글이 대화를 연다 (저장하는 순간 서버가 맡긴다).
 * off: 켤 수 있는데 꺼 둔 것 (스위치가 없는 앱 · 확인 전인 중앙 대화의 글은 아님)
 */
export function useFeedbackAuto(e: FeedbackItem): { on: boolean; off: boolean; chat?: ChatRow } {
  const { list, chat } = useFeedbackChat(e)
  const settings = useQuery({ queryKey: qk.agentSettings, queryFn: api.agentSettings, staleTime: 5 * 60_000 })
  const on = talksNow(e, !!list?.app, settings.data?.feedback)
  return { on, off: !!list?.app && !!settings.data && settings.data.feedback !== 'instant' && !centralUnconfirmed(e), ...(on && chat && ownTalk(chat) && { chat }) }
}

/**
 * 「에이전트에게 맡기기」 (2단계 나, 10/21 "앱 안 대화", 10/22 "권한 넓히기"): 맡은 대화가 없거나 끝난 뒤 다시 에이전트 차례가 되면.
 * 앱 저장소가 있는 맥에서만 보인다. 항목 머리 줄 오른쪽 (10/28 07:38). 맡은 대화 자체는 주고받은 대화 옆에 (FeedbackChat.tsx, 11/23)
 */
export function AgentLine({ e }: { e: FeedbackItem }) {
  const client = useQueryClient()
  const { list, live } = useFeedbackChat(e)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!list?.app) return null
  const turn = agentTurns(e).length > 0
  if (!(turn && !live && list.handOff)) return null
  const handOff = async () => {
    setBusy(true); setError('')
    try {
      await agentChatsApi.handOff(e.key)
      await client.invalidateQueries({ queryKey: qk.agentChats })
    } catch (err) { setError(err instanceof Error ? err.message : String(err)) } finally { setBusy(false) }
  }
  return (
    <>
      {error && <span className="error-text fbp-agent-error" role="alert">{error}</span>}
      {/* 고치기 · 지우기처럼 마우스를 올릴 때만 보이는 아이콘 (10/28 20:08 반려) */}
      <IconButton type="button" className="fbp-hand hover-actions" data-ui="에이전트에게 맡기기" disabled={busy} aria-label={t('에이전트에게 맡기기', 'Hand to agent')} title={t(`에이전트에게 맡기기: 이 피드백을 ${HERE.ko}의 Claude에게 맡깁니다. 따로 둔 작업 폴더에서 고치고 시험한 뒤 PR을 엽니다`, `Hand to agent: Claude on ${HERE.en} fixes and tests it in a separate work folder, then opens a PR`)} onClick={() => void handOff()}>{Icon.spark}</IconButton>
    </>
  )
}
