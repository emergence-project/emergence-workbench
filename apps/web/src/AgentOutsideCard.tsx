/**
 * 앱 밖 에이전트의 말로 시작하는 일의 허락 카드 (명세 195 PR 3, 승인 시안 2027-01-02, 서버 outsideCard.ts).
 * 그 말이 온 뒤 사용자가 중앙에 말하기 전에 중앙이 대화를 열거나 전하려 하면 뜬다. 허락하면 보이는 글 그대로 한 번 하고, 할 말을 쓰면 하지 않고 중앙에 그 말을 한다.
 */
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { OutsideCard as OutsideCardItem } from '@rw/core/contract/outsideCard'
import { agentChatsApi, type ChatItem } from './api'
import { ASK_FOCUS, AskFrame, askScope, Choices } from './AgentAskFrame'
import { AskBox, AskHead, AskWhy } from './AgentAskParts'
import { errorOf } from './AgentChatParts'
import { forgetKept } from './keptEdit'
import { t } from './i18n'
import { MemoText } from './memo'
import { CardActions, CardLabel } from './parts/Card'
import { TextButton } from './parts/Button'
import { qk } from './queries'
import { href } from './router'
import type { RowChat } from './rowChat'

export type { OutsideCardItem }
export const outsideCardPending = (it: ChatItem): it is OutsideCardItem => it.kind === 'outside' && !it.answer

const ask = (it: OutsideCardItem) => it.open ? t('새 대화를 열까요?', 'Open a new conversation?') : t('이 대화에 전할까요?', 'Send to this conversation?')
const ROLE = { app: () => t('앱 고치기', 'App work'), project: () => t('프로젝트', 'Project'), feedback: () => t('피드백 처리', 'Feedback') }
function toOf(it: OutsideCardItem): string {
  if (!it.open) return t(`받을 곳 · ${it.to ?? it.send?.id ?? ''}`, `To · ${it.to ?? it.send?.id ?? ''}`)
  const at = [ROLE[it.open.role](), it.to].filter(Boolean).join(' ')
  return t(`받을 곳 · ${at}, 새 대화`, `To · ${at}, new conversation`)
}
/** 허락하면 함께 정해지는 것: 글에 없으므로 따로 보인다 */
const moreOf = ({ open: o }: OutsideCardItem): string => !o ? '' : [
  o.agent, o.model, o.effort && t(`생각 깊이 ${o.effort}`, `effort ${o.effort}`), o.urgent && t('먼저 하기', 'urgent'),
  o.feedbacks && o.feedbacks.length > 1 && o.feedbacks.join(', '), o.files?.length && t(`고칠 파일: ${o.files.join(', ')}`, `files: ${o.files.join(', ')}`), o.overlapOk && t('겹쳐도 엶', 'overlap allowed'),
].filter(Boolean).join(' · ')
const doneOf = (it: OutsideCardItem) => it.answer === 'refused' ? t('거절함', 'Refused') : it.answer === 'withdrawn' ? t('답하기 전에 닫힘', 'Closed before an answer')
  : !it.open ? t('전함', 'Sent') : it.held !== undefined ? t('허락함 · 자리가 나면 엶', 'Allowed · opens when there is room') : t('대화를 엶', 'Opened')

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 */
export function OutsideCardSpot({ it }: { it: OutsideCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{ask(it)} · {it.open?.title ?? it.to}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

export function OutsideCard({ chat, it, dock, pager }: { chat: RowChat; it: OutsideCardItem; dock?: boolean; pager?: ReactNode }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [warn, setWarn] = useState('')
  const tell = (answer: 'allow' | 'refuse', note?: string) => {
    setBusy(true); setWarn('')
    void agentChatsApi.outsideCard(chat.id, it.id, answer, note).then((c) => { client.setQueryData(qk.agentChat(chat.id), c); forgetKept(askScope(chat.id, it.id)) }).catch((e: unknown) => setWarn(errorOf(e))).finally(() => setBusy(false))
  }
  if (it.answer) {
    return <AskFrame dock={dock} kind="permit" done ui="앱 밖 에이전트 허락 카드" className="ac-fbcard" top={<>
      <CardLabel>{doneOf(it)}</CardLabel>
      <span className="kcard-m" title={it.text}>{it.open?.title ?? it.to}</span>
      {it.kid && <CardActions><TextButton data-ui="받은 대화 열기" href={href({ page: 'agent', id: it.kid })}>{t('대화 열기', 'Open the conversation')}</TextButton></CardActions>}
    </>} />
  }
  const more = moreOf(it)
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="앱 밖 에이전트 허락 카드" className="ac-fbcard" top={<AskHead kind="permit" q={ask(it)} pager={pager} />}>
      <AskWhy>{t(`앱 밖 에이전트(${it.by})가 전한 말로 시작하는 일입니다.`, `This started from what an agent outside the app (${it.by}) said.`)}</AskWhy>
      <AskBox label={toOf(it)} ui="보낼 곳과 글">
        {it.open && <b>{it.open.title}</b>}
        <div className="ac-send-text" data-ui="보낼 글"><MemoText text={it.text} /></div>
      </AskBox>
      {more && <AskWhy>{more}</AskWhy>}
      {warn && <p className="error-text ac-info-warn" role="alert">{warn}</p>}
      <Choices busy={busy} choices={[
        { label: t('허락', 'Allow'), ui: '앱 밖 에이전트의 일 허락', run: () => tell('allow') },
        { label: t('거절', 'Refuse'), ui: '앱 밖 에이전트의 일 거절', run: () => tell('refuse') },
      ]} say={{ keep: askScope(chat.id, it.id), label: t('아니요, 할 말 쓰기', 'No, write a note'), placeholder: t('중앙에 할 말을 씁니다 (비워 두면 그냥 거절)', 'What to tell Central (empty = just refuse)'), send: (note) => tell('refuse', note || undefined) }} />
    </AskFrame>
  )
}
