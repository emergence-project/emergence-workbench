/**
 * 대화끼리 주고받은 말의 화면 (명세 111, 12/23 사용자 승인 시안 다섯 장. 서버 agentTalk.ts):
 * 보낸 말은 옅은 한 줄(TalkNote), 받은 말은 「중앙이 전함」과 같은 말풍선의 머리(TalkHead), 차례를 다 쓰면 카드(TurnsCard)다. 카드는 사용자만 답한다.
 */
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { TALK_TURNS, TALK_WAIT_MIN, type HelpResult, type TalkFrom, type TalkLine, type TurnsCard as TurnsCardItem } from '@rw/core/contract/agentTalk'
import { agentChatsApi, type ChatItem } from './api'
import { hm } from './AgentAskCards'
import { ASK_FOCUS, AskFrame, Choices } from './AgentAskFrame'
import { AskBox, AskHead, AskWhy } from './AgentAskParts'
import { errorOf } from './AgentChatParts'
import { agentName } from './AgentPick'
import { agentOf } from './agentKind'
import { t } from './i18n'
import { qk } from './queries'
import { href } from './router'
import { CardLabel } from './parts/Card'
import { TextButton } from './parts/Button'
import { Tag } from './parts/Tag'
import type { RowChat } from './rowChat'

export type { TurnsCardItem }
export const turnsCardPending = (it: ChatItem): it is TurnsCardItem => it.kind === 'turns' && !it.answer

const ChatLink = ({ id, title }: { id: string; title: string }) => <TextButton className="in-text" data-ui="상대 대화 열기" href={href({ page: 'agent', id })}>{title}</TextButton>

/** 받은 말풍선의 머리: 어느 대화의 부탁 · 답 · 알림인지 */
export function TalkHead({ from, at }: { from: TalkFrom; at: string }) {
  const what = { ask: t('의 부탁', ' asks'), answer: from.late ? t('의 늦은 답', ' answered late') : t('의 답', ' answered'), tell: t('의 알림', ' notes'), open: t('의 첫 지시', ' handed this over') }[from.what]
  return <><ChatLink id={from.id} title={from.title} />{what} · {hm(at)}</>
}

/** 보낸 쪽의 한 줄 */
export function TalkNote({ it }: { it: TalkLine }) {
  if (it.what === 'review') return <ReviewNote it={it} />
  if (it.what !== 'ask' && it.what !== 'answer' && it.what !== 'tell' && it.what !== 'open') return <HelpNote it={it} what={it.what} />
  const gone = it.state === 'gone', none = it.state === 'none', time = hm(it.at)
  const why = it.why && { archived: t('보관한 대화', 'archived conversation'), missing: t('없는 대화', 'no such conversation'), unopened: t('아직 열지 않은 주 대화', 'main conversation not opened yet') }[it.why]
  const what = gone ? { ask: t('에 부탁하지 못함', ': request not sent'), answer: t('에 답하지 못함', ': answer not sent'), tell: t('에 알리지 못함', ': notice not sent'), open: '' }[it.what]
    : { ask: t('에 부탁함', ': asked'), answer: t('에 답함', ': answered'), tell: t('에 알림', ': notified'), open: t('에 일을 맡김', ': handed work over') }[it.what]
  const tail = gone ? why : none ? t(`${TALK_WAIT_MIN}분 안에 답이 오지 않음`, `no answer within ${TALK_WAIT_MIN} minutes`) : it.state === 'wait' ? t('답을 기다림', 'waiting for the answer') : undefined
  return (
    <li className="ac-note muted" data-ui="대화에 보낸 말" title={`${new Date(it.at).toLocaleString()}\n${it.text}`}>
      {(gone || none) && <Tag caution>{gone ? t('받을 대화 없음', 'No receiver') : t('답 없음', 'No answer')}</Tag>}
      <span>{it.why === 'missing' ? it.to.title : <ChatLink id={it.to.id} title={it.to.title} />}{what} · {time}{tail && ` · ${tail}`}</span>
    </li>
  )
}

/** 이 주 대화가 연 하위 대화의 검토가 끝난 한 줄 (명세 168): 검토자와 「고칠 것」 · 「볼 것」의 수. 검토 글은 그 대화의 카드에 있다 */
function ReviewNote({ it }: { it: TalkLine }) {
  const rs = it.reviews ?? [], fix = rs.reduce((n, r) => n + r.fix, 0), look = rs.reduce((n, r) => n + r.look, 0), failed = rs.filter((r) => r.failed).length
  const found = [fix && t(`고칠 것 ${fix}`, `${fix} to fix`), look && t(`볼 것 ${look}`, `${look} to check`)].filter(Boolean).join(' · ')
  const odd = rs.filter((r) => r.odd).length
  const none = failed + odd < rs.length && !found && t('고칠 것 없음', 'Nothing to fix')
  return (
    <li className="ac-note debate-line" data-ui="하위 대화의 검토 줄" title={new Date(it.at).toLocaleString()}>
      <span className="debate-tag">{t('검토', 'Review')}</span>
      <span className="debate-q" title={it.to.title}>{t(`하위 대화 「${it.to.title}」`, `Conversation "${it.to.title}"`)}<span className="muted"> — {rs.map((r) => agentName(agentOf(r.by))).join(' · ')}</span></span>
      {(found || none) && <Tag>{found || none}</Tag>}
      {!!odd && <Tag>{t(`세지 못함 ${odd}`, `${odd} not counted`)}</Tag>}
      {!!failed && <Tag caution>{t(`검토 못 함 ${failed}`, `${failed} failed`)}</Tag>}
      <TextButton sm data-ui="검토한 대화 열기" href={href({ page: 'agent', id: it.to.id })}>{t('열기 ›', 'Open ›')}</TextButton>
    </li>
  )
}

/** 중앙에 보낸 요청의 결과 한 줄 (12/18 피드백 「중앙대화 요청」): 읽음 · 맡음 · 완료됨 · 맡지 않음 · 보관함, 일을 맡은 대화(없으면 중앙) 링크 */
function HelpNote({ it, what }: { it: TalkLine; what: HelpResult }) {
  const took = t('중앙이 요청을 맡음', 'Central took the request')
  const head = { read: t('중앙이 요청을 읽음', 'Central read the request'), held: took, taken: took, done: t('중앙에 보낸 요청이 완료됨', 'The request to Central is finished'), declined: t('중앙이 요청을 맡지 않음', 'Central declined the request'), archived: t('요청을 맡은 대화를 보관함', 'The conversation that took the request was archived') }[what]
  const tail = what === 'read' ? t('아직 맡기지 않음', 'not handed over yet') : what === 'held' ? t('자리가 나면 대화를 엶', 'opens a conversation when there is room') : it.text
  return (
    <li className="ac-note muted" data-ui="대화에 보낸 말" title={`${new Date(it.at).toLocaleString()}${it.text && `\n${it.text}`}`}>
      <span>{head} · <ChatLink id={it.to.id} title={it.to.title} /> · {hm(it.at)}{tail && ` · ${tail}`}</span>
    </li>
  )
}

const ASKS = () => t('대화끼리 더 주고받게 할까요?', 'Let the conversations go on?')

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 */
export function TurnsCardSpot({ it }: { it: TurnsCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{ASKS()}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

export function TurnsCard({ chat, it, onError, dock, pager }: { chat: RowChat; it: TurnsCardItem; onError(m: string): void; dock?: boolean; pager?: ReactNode }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const run = (answer: 'more' | 'stop') => () => {
    setBusy(true)
    void agentChatsApi.turnsCard(chat.id, it.id, answer).then((c) => client.setQueryData(qk.agentChat(chat.id), c), (e: unknown) => onError(errorOf(e))).finally(() => setBusy(false))
  }
  if (it.answer) {
    return <AskFrame dock={dock} kind="permit" done ui="차례 카드" className="ac-fbcard"
      top={<CardLabel>{{ more: t(`대화끼리 ${TALK_TURNS}차례 더 주고받게 함`, `Allowed ${TALK_TURNS} more turns between conversations`), stop: t('대화끼리 주고받기를 멈춤', 'Stopped the exchange between conversations'), spoke: t('새로 말해 이어 감', 'Went on with a new message') }[it.answer]}</CardLabel>} />
  }
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="차례 카드" className="ac-fbcard" top={<AskHead kind="permit" q={ASKS()} pager={pager} />}>
      <AskWhy>{t(`마지막 지시 뒤로 대화끼리 ${TALK_TURNS}차례를 다 썼습니다. 이 대화에 새로 말해도 이어집니다.`, `The conversations used all ${TALK_TURNS} turns since your last message. A new message here also lets them go on.`)}</AskWhy>
      <AskBox label={t(`보내지 못한 부탁 ${it.blocked.length}개`, `${it.blocked.length} not sent`)} ui="보내지 못한 부탁">
        {it.blocked.map((b, i) => <div key={i}>{b.to ? t(`「${b.title}」에게: `, `To "${b.title}": `) : t(`새 대화 「${b.title}」: `, `New conversation "${b.title}": `)}{b.text}</div>)}
      </AskBox>
      <Choices busy={busy} choices={[
        { label: t(`${TALK_TURNS}차례 더`, `${TALK_TURNS} more turns`), ui: '차례 더 주기', run: run('more') },
        { label: t('여기서 멈춤', 'Stop here'), ui: '여기서 멈춤', run: run('stop') },
      ]} />
    </AskFrame>
  )
}
