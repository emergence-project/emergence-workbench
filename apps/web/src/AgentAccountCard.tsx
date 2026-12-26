/**
 * 돈이 드는 계정으로 바꾸자는 카드 (명세 140 「고침」 12/26, 승인 시안 acct-card, 서버 agentAccountCard.ts). 에이전트가 account_propose로 연다.
 * 1 이 계정으로 바꾸기 · 2 거절 · 이유 쓰기. 바꿀 계정은 제안한 것이 골라져 있고, 사용자가 그 에이전트의 다른 계정으로 바꿔 고를 수 있다.
 * 일하는 중에 누르면 한 줄로 접혀 「차례가 끝나면 바꿈」과 취소를 보인다. 에이전트와 중앙은 답하지 못한다. 에이전트의 글은 「에이전트의 설명」에만 꾸밈없이 두고, 계정과 금액은 서버가 정한 값이다.
 */
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { AccountCard as AccountCardItem } from '@rw/core/contract/accountCard'
import { agentChatsApi, type Chat, type ChatItem, type ClaudeAccountRow } from './api'
import { ASK_FOCUS, askScope, AskFrame, Choices } from './AgentAskFrame'
import { AskBox, AskHead } from './AgentAskParts'
import { errorOf } from './AgentChatParts'
import { useAgentAccounts } from './ClaudeAccountsSettings'
import { usd } from './ConsoleSpend'
import { t } from './i18n'
import { forgetKept } from './keptEdit'
import { Button } from './parts/Button'
import { CardActions, CardLabel } from './parts/Card'
import { Select } from './parts/Select'
import { qk } from './queries'

export type { AccountCardItem }
export const accountCardPending = (it: ChatItem): it is AccountCardItem => it.kind === 'account' && !it.answer && !it.later

type Named = { name: string; plan?: string }
/** 계정 이름과 요금제: 「이 컴퓨터」만으로는 어느 계정인지 모른다 */
const named = (a: Named) => a.plan && a.plan !== a.name ? `${a.name} · ${a.plan}` : a.name
/** 고른 계정에 드는 돈: 이번 달 추정, 없으면 돈이 드는 이유 */
const costOf = (a: { cost?: string; usd?: number }) => a.usd !== undefined ? t(`이번 달 추정 ${usd(a.usd)}달러`, `$${usd(a.usd)} this month (est.)`) : a.cost ?? t('추가로 돈이 들지 않음', 'No extra cost')
const choiceOf = (a: ClaudeAccountRow) => ({ id: a.id, name: a.name, ...(a.plan && { plan: a.plan }), ...(a.cost && { cost: a.cost }), ...(a.spend && { usd: a.spend.usd }) })

const ask = (paid = true) => paid ? t('이 대화를 돈 드는 계정으로 바꿀까요?', 'Change this conversation to a paid account?') : t('이 대화의 계정을 바꿀까요?', 'Change the account of this conversation?')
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
  const [picked, setPicked] = useState(it.to.id)
  const book = useAgentAccounts(chat.agent === 'codex' ? 'codex' : 'claude', !it.answer && !it.later, !!chat.local).data
  // 제안한 계정이 맨 앞. 나머지는 입력란에서 고를 수 있는 것과 같이 로그인한 계정, 지금 계정은 뺀다
  const choices = [it.to, ...(book?.accounts ?? []).filter((a) => a.login && a.id !== it.to.id && a.id !== it.from.id).map(choiceOf)]
  const to: { id: string; cost?: string; usd?: number } & Named = choices.find((a) => a.id === picked) ?? it.to
  const tell = (answer: 'switch' | 'refuse' | 'cancel', note?: string) => {
    setBusy(true); setWarn('')
    void agentChatsApi.accountCard(chat.id, it.id, answer, { ...(note && { note }), ...(answer === 'switch' && to.id !== it.to.id && { account: to.id }) }).then((c) => {
      client.setQueryData(qk.agentChat(chat.id), c)
      forgetKept(askScope(chat.id, it.id))
    }).catch((e: unknown) => setWarn(errorOf(e))).finally(() => setBusy(false))
  }
  if (it.answer) {
    return <AskFrame dock={dock} kind="permit" done ui="돈 드는 계정 카드" className="ac-fbcard" top={<>
      <CardLabel>{DONE[it.answer]()}</CardLabel>
      <span className="kcard-m" title={it.why}>{it.from.name} → {(it.picked ?? it.to).name}{it.note && ` · ${it.note}`}</span>
    </>} />
  }
  if (it.later) {
    return <AskFrame dock={dock} kind="permit" done ui="돈 드는 계정 카드" className="ac-fbcard" top={<>
      <CardLabel>{t('차례가 끝나면 바꿈', 'Changes after this turn')}</CardLabel>
      <span className="kcard-m" title={it.why}>{it.from.name} → {it.later.name}</span>
      {warn && <span className="error-text" role="alert">{warn}</span>}
      <CardActions><Button data-ui="계정 바꾸기 취소" disabled={busy} onClick={() => tell('cancel')}>{t('취소', 'Cancel')}</Button></CardActions>
    </>} />
  }
  const problem = warn || it.fail
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="돈 드는 계정 카드" className="ac-fbcard" top={<AskHead kind="permit" q={ask(!!to.cost)} src={t('계정 바꾸기', 'Change account')} pager={pager} />}>
      <AskBox label={t('에이전트의 설명', "Agent's description")} ui="에이전트 설명"><div className="ac-told">{it.why}</div></AskBox>
      <AskBox label={t('바꿀 계정', 'Account to change to')} ui="바꿀 계정">
        <div className="ac-acct">
          <span>{named(it.from)} <span className="muted">{t('(지금)', '(now)')}</span> →</span>
          <Select mini value={to.id} disabled={busy} aria-label={t('바꿀 계정 고르기', 'Pick the account')} data-ui="바꿀 계정 고르기" onChange={(e) => setPicked(e.target.value)}>
            {choices.map((a) => <option key={a.id} value={a.id}>{named(a)}{a.id === it.to.id && choices.length > 1 ? t(' (제안)', ' (proposed)') : ''}</option>)}
          </Select>
        </div>
        <div className="muted ac-acct-cost" data-ui="바꿀 계정의 돈">{costOf(to)} · {t('이 대화에서만', 'this conversation only')}</div>
      </AskBox>
      {problem && <p className="error-text ac-info-warn" role="alert" data-ui="돈 드는 계정 카드 알림">{problem}</p>}
      <Choices busy={busy}
        choices={[{ label: t('이 계정으로 바꾸기', 'Change to this account'), ui: '이 계정으로 바꾸기 버튼', run: () => tell('switch') }]}
        say={{ keep: askScope(chat.id, it.id), label: t('거절 · 이유 쓰기', 'Decline with a reason'), placeholder: t('바꾸지 않는 이유 (비워 두면 그냥 거절)', 'Why not? (empty = just decline)'), send: (note) => tell('refuse', note) }} />
    </AskFrame>
  )
}
