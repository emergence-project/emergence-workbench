/**
 * 검토나 토론을 해 보자는 카드 (명세 168, 승인 시안 「에이전트가 검토를 제안함」, 서버 agentProposeCard.ts). 에이전트가 review_propose로 연다.
 * 1 검토하기(토론 열기) · 2 하지 않기. 누르기 전에는 아무도 부르지 않는다. 에이전트의 글은 까닭과 토론의 물음이고, 검토자와 참가자는 서버가 정한 값이다.
 */
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { ProposeCard as ProposeCardItem } from '@rw/core/contract/proposeCard'
import { agentChatsApi, type ChatItem } from './api'
import { ASK_FOCUS, AskFrame, Choices } from './AgentAskFrame'
import { AskBox, AskHead, AskWhy } from './AgentAskParts'
import { errorOf } from './AgentChatParts'
import { agentName } from './AgentPick'
import { agentOf } from './agentKind'
import { t } from './i18n'
import { CardLabel } from './parts/Card'
import { qk } from './queries'
import type { RowChat } from './rowChat'

export type { ProposeCardItem }
export const proposeCardPending = (it: ChatItem): it is ProposeCardItem => it.kind === 'propose' && !it.answer

const ask = (it: ProposeCardItem) => it.what === 'review' ? t('검토할까요?', 'Run a review?') : t('토론할까요?', 'Open a debate?')
const whoOf = (it: ProposeCardItem) => `${it.what === 'review' ? t('검토자', 'Reviewers') : t('참가자', 'Participants')}: ${it.by.map(agentName).join(' · ')}`
const doneOf = (it: ProposeCardItem) => it.answer === 'started' ? (it.what === 'review' ? t('검토를 맡김', 'Review started') : t('토론을 엶', 'Debate opened'))
  : it.answer === 'refused' ? (it.what === 'review' ? t('검토하지 않음', 'No review') : t('토론하지 않음', 'No debate')) : t('답하기 전에 닫힘', 'Closed before an answer')

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 */
export function ProposeCardSpot({ it }: { it: ProposeCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{ask(it)} · {it.q ?? it.why}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

export function ProposeCard({ chat, it, dock, pager }: { chat: RowChat; it: ProposeCardItem; dock?: boolean; pager?: ReactNode }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [warn, setWarn] = useState('')
  const tell = (answer: 'start' | 'refuse') => {
    setBusy(true); setWarn('')
    void agentChatsApi.proposeCard(chat.id, it.id, answer).then((c) => client.setQueryData(qk.agentChat(chat.id), c)).catch((e: unknown) => setWarn(errorOf(e))).finally(() => setBusy(false))
  }
  if (it.answer) {
    return <AskFrame dock={dock} kind="permit" done ui="검토 · 토론 제안 카드" className="ac-fbcard" top={<>
      <CardLabel>{doneOf(it)}</CardLabel>
      <span className="kcard-m" title={it.why}>{it.q ?? it.why}</span>
    </>} />
  }
  const name = agentName(agentOf(chat.agent))
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="검토 · 토론 제안 카드" className="ac-fbcard" top={<AskHead kind="offer" q={ask(it)} src={t(`${name}의 제안`, `Proposed by ${name}`)} pager={pager} />}>
      <div className="ac-why">{it.why}</div>
      {it.q && <AskBox ui="토론의 물음" label={t('물음', 'Question')}>{it.q}</AskBox>}
      <AskWhy>{whoOf(it)}</AskWhy>
      {warn && <p className="error-text ac-info-warn" role="alert">{warn}</p>}
      <Choices busy={busy} choices={[
        { label: it.what === 'review' ? t('검토하기', 'Review') : t('토론 열기', 'Open debate'), ui: '제안대로 시작', run: () => tell('start') },
        { label: t('하지 않기', 'Not now'), ui: '제안 하지 않기', run: () => tell('refuse') },
      ]} />
    </AskFrame>
  )
}
