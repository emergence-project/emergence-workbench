/**
 * 돈이 드는 계정으로 바꾸자는 카드 (명세 140 「고침」 12/26, 승인 시안 acct-card, 서버 agentAccountCard.ts). 에이전트가 account_propose로 연다.
 * 1 이 계정으로 바꾸기 · 2 거절 · 이유 쓰기. 바꿀 계정은 제안한 것이 골라져 있고, 사용자가 그 에이전트의 다른 계정으로 바꿔 고를 수 있다.
 * 일하는 중에 누르면 한 줄로 접혀 「차례가 끝나면 바꿈」과 취소를 보인다. 에이전트와 중앙은 답하지 못한다. 에이전트의 글은 「에이전트의 설명」에만 꾸밈없이 두고, 계정과 금액은 서버가 정한 값이다.
 * 줄의 틀은 질문 카드의 선택지, 동그라미는 팝업 메뉴, 막대는 사용량 카드의 부품이다. 계정이 많으면 목록만 스크롤하고 단추는 남는다 (.ac-infocard).
 */
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { AccountCard as AccountCardItem } from '@rw/core/contract/accountCard'
import { agentChatsApi, type ChatItem, type ClaudeAccountRow } from './api'
import { ASK_FOCUS, askScope, AskFrame, Choices } from './AgentAskFrame'
import { AgentLogo } from './agentLogos'
import { AskBox, AskHead, AskWhy } from './AgentAskParts'
import { errorOf } from './AgentChatParts'
import { LimitBar, useAgentAccounts } from './ClaudeAccountsSettings'
import { spendPct, usd } from './ConsoleSpend'
import { t } from './i18n'
import { forgetKept } from './keptEdit'
import { Button } from './parts/Button'
import { CardActions, CardLabel } from './parts/Card'
import { Tag } from './parts/Tag'
import { qk } from './queries'
import type { RowChat } from './rowChat'

export type { AccountCardItem }
export const accountCardPending = (it: ChatItem): it is AccountCardItem => it.kind === 'account' && !it.answer && !it.later

type Named = { name: string; plan?: string }
/** 계정 이름 · 요금제 · 태그. 「이 컴퓨터」만으로는 어느 계정인지 모른다 */
const AccountName = ({ a, tag }: { a: Named; tag?: string }) => <span className="ac-acct-name"><b>{a.name}</b>{a.plan && a.plan !== a.name && <span className="muted">{a.plan}</span>}{tag && <Tag>{tag}</Tag>}</span>
/** 오른쪽 막대 하나: 월 한도를 적은 콘솔 계정은 그 한도, 구독 계정은 5시간 · 이번 주 가운데 높은 쪽. 모르면 비운다 */
function AccountBar({ a }: { a?: ClaudeAccountRow }) {
  const month = spendPct(a?.spend), five = a?.limits?.five, week = a?.limits?.week
  if (month !== undefined) return <LimitBar name={t('월 한도', 'Monthly limit')} w={{ used: month }} />
  if (five && (!week || five.used >= week.used)) return <LimitBar name={t('5시간', '5 hours')} w={five} />
  return week ? <LimitBar name={t('이번 주', 'This week')} w={week} /> : null
}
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

export function AccountCard({ chat, it, dock, pager }: { chat: RowChat; it: AccountCardItem; dock?: boolean; pager?: ReactNode }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [warn, setWarn] = useState('')
  const [picked, setPicked] = useState(it.to.id)
  const kind = chat.agent === 'codex' ? 'codex' : 'claude'
  const book = useAgentAccounts(kind, !it.answer && !it.later, !!chat.local).data
  const rows = book?.accounts ?? []
  // 제안한 계정이 맨 앞. 나머지는 입력란에서 고를 수 있는 것과 같이 로그인한 계정, 지금 계정은 뺀다
  const choices = [it.to, ...rows.filter((a) => a.login && a.id !== it.to.id && a.id !== it.from.id).map(choiceOf)]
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
    <AskFrame dock={dock} kind="permit" done={false} ui="돈 드는 계정 카드" className="ac-fbcard ac-infocard" top={<AskHead kind="permit" q={ask(!!to.cost)} src={t('이 대화에서만', 'This conversation only')} pager={pager} />}>
      <AskWhy><span data-ui="에이전트 설명">{t('에이전트의 설명', "Agent's description")}: {it.why}</span></AskWhy>
      <AskBox ui="바꿀 계정">
        <div className="ac-acct" data-ui="지금 계정">
          <span className="ac-acct-mark" aria-hidden><AgentLogo agent={kind === 'codex' ? 'codex' : 'claude-code'} /></span>
          <span className="ac-acct-text"><AccountName a={it.from} tag={t('지금', 'Now')} /></span>
          <AccountBar a={rows.find((a) => a.id === it.from.id)} />
        </div>
        <div role="radiogroup" aria-label={t('바꿀 계정 고르기', 'Pick the account')} data-ui="바꿀 계정 고르기">
          {choices.map((a) => (
            <label key={a.id} className={`ac-acct pick${a.id === to.id ? ' on' : ''}`} data-ui="바꿀 계정 줄" data-id={a.id}>
              <span className="ac-acct-mark"><input type="radio" className={`pop-menu-radio${a.id === to.id ? ' on' : ''}`} name={`acct-${it.id}`} value={a.id} checked={a.id === to.id} disabled={busy} onChange={() => setPicked(a.id)} /></span>
              <span className="ac-acct-text"><AccountName a={a} {...(a.id === it.to.id && choices.length > 1 && { tag: t('제안', 'Proposed') })} /><span className="muted">{costOf(a)}</span></span>
              <AccountBar a={rows.find((r) => r.id === a.id)} />
            </label>
          ))}
        </div>
      </AskBox>
      {problem && <p className="error-text ac-info-warn" role="alert" data-ui="돈 드는 계정 카드 알림">{problem}</p>}
      <Choices busy={busy}
        choices={[{ label: t('이 계정으로 바꾸기', 'Change to this account'), ui: '이 계정으로 바꾸기 버튼', run: () => tell('switch') }]}
        say={{ keep: askScope(chat.id, it.id), label: t('거절 · 이유 쓰기', 'Decline with a reason'), placeholder: t('바꾸지 않는 이유 (비워 두면 그냥 거절)', 'Why not? (empty = just decline)'), send: (note) => tell('refuse', note) }} />
    </AskFrame>
  )
}
