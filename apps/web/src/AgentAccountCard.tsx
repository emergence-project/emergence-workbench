/**
 * 돈이 드는 계정으로 바꾸자는 카드 (명세 140 「고침」 12/26, 승인 시안 acct-card, 서버 agentAccountCard.ts). 에이전트가 account_propose로 연다.
 * 1 이 계정으로 바꾸기 · 2 거절 · 이유 쓰기. 에이전트와 중앙은 답하지 못한다. 에이전트의 글은 「에이전트의 설명」에만 꾸밈없이 두고, 계정과 금액은 서버가 정한 값이다.
 */
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { AccountCard as AccountCardItem } from '@rw/core/contract/accountCard'
import { agentChatsApi, type Chat, type ChatItem } from './api'
import { ASK_FOCUS, askScope, AskFrame, Choices } from './AgentAskFrame'
import { AskBox, AskHead } from './AgentAskParts'
import { errorOf } from './AgentChatParts'
import { usd } from './ConsoleSpend'
import { t } from './i18n'
import { forgetKept } from './keptEdit'
import { CardLabel } from './parts/Card'
import { qk } from './queries'

export type { AccountCardItem }
export const accountCardPending = (it: ChatItem): it is AccountCardItem => it.kind === 'account' && !it.answer

const ask = () => t('이 대화를 돈 드는 계정으로 바꿀까요?', 'Change this conversation to a paid account?')
const DONE = { switched: () => t('계정을 바꿈', 'Account changed'), refused: () => t('거절함', 'Refused'), withdrawn: () => t('답하기 전에 닫힘', 'Closed before an answer') }

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 */
export function AccountCardSpot({ it }: { it: AccountCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{ask()} · {it.to.name}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

export function AccountCard({ chat, it, dock, pager }: { chat: Chat; it: AccountCardItem; dock?: boolean; pager?: ReactNode }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [warn, setWarn] = useState('')
  const tell = (answer: 'switch' | 'refuse', note?: string) => {
    setBusy(true); setWarn('')
    void agentChatsApi.accountCard(chat.id, it.id, answer, note).then((c) => {
      client.setQueryData(qk.agentChat(chat.id), c)
      forgetKept(askScope(chat.id, it.id))
    }).catch((e: unknown) => setWarn(errorOf(e))).finally(() => setBusy(false))
  }
  if (it.answer) {
    return <AskFrame dock={dock} kind="permit" done ui="돈 드는 계정 카드" className="ac-fbcard" top={<>
      <CardLabel>{DONE[it.answer]()}</CardLabel>
      <span className="kcard-m" title={it.why}>{it.from.name} → {it.to.name}{it.note && ` · ${it.note}`}</span>
    </>} />
  }
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="돈 드는 계정 카드" className="ac-fbcard" top={<AskHead kind="permit" q={ask()} src={t('계정 바꾸기', 'Change account')} pager={pager} />}>
      <AskBox label={t('에이전트의 설명', "Agent's description")} ui="에이전트 설명"><div className="ac-told">{it.why}</div></AskBox>
      <AskBox label={t('바꿀 계정', 'Account to change to')} ui="바꿀 계정">
        <div className="ac-acct">
          <span>{it.from.name}</span> <span className="muted">{t('(지금)', '(now)')}</span> → <b>{it.to.name}</b>
          <span className="muted"> · {it.to.usd !== undefined ? t(`이번 달 추정 ${usd(it.to.usd)}달러`, `$${usd(it.to.usd)} this month (est.)`) : it.to.cost} · {t('이 대화에서만', 'this conversation only')}</span>
        </div>
      </AskBox>
      {warn && <p className="error-text ac-info-warn" role="alert" data-ui="돈 드는 계정 카드 알림">{warn}</p>}
      <Choices busy={busy}
        choices={[{ label: t('이 계정으로 바꾸기', 'Change to this account'), ui: '이 계정으로 바꾸기 버튼', run: () => tell('switch') }]}
        say={{ keep: askScope(chat.id, it.id), label: t('거절 · 이유 쓰기', 'Decline with a reason'), placeholder: t('바꾸지 않는 이유 (비워 두면 그냥 거절)', 'Why not? (empty = just decline)'), send: (note) => tell('refuse', note) }} />
    </AskFrame>
  )
}
