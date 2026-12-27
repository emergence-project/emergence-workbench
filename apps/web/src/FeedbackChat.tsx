// 피드백 항목을 맡은 에이전트 대화 (11/23 "피드백 옆에 대화" → 12/2 「이대로 만들기」: 주고받은 글과 한 줄기로, FeedbackConversation.tsx)
import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { FeedbackItem } from './api'
import { agentChatsApi, type ChatItem, type ChatRow } from './api/agentChats'
import { ChatStateMark, ChatView, stateName as chatStateName, useChat } from './AgentChats'
import { useFeedbackChat } from './FeedbackAgentLine'
import { moveUnsent } from './FeedbackAnswer'
import { FeedbackTalk } from './FeedbackConversation'
import { feedbackChatPart } from './feedbackChatPart'
import { feedbackConversation } from './feedbackThread'
import { plural, t } from './i18n'
import { qk } from './queries'
import { href } from './router'
import { TextButton } from './parts/Button'
import { toolName } from './ToolName'

/** 맡은 대화의 한 줄: 내 지시 · 에이전트 글 · 오류는 말풍선, 도구를 쓴 묶음은 앞 말풍선 아래 「바뀐 것」 줄 */
export type ChatLine = { kind: 'me' | 'text' | 'error'; at: string; text: string } | { kind: 'steps'; at: string; n: number; last: string; answer?: string }

export function chatLines(items: readonly ChatItem[], key: string): ChatLine[] {
  const out: ChatLine[] = []
  for (const it of items) {
    if (it.kind === 'user' && !it.auto) out.push({ kind: 'me', at: it.at, text: it.text })
    else if (it.kind === 'text' && !it.sub && it.text.trim()) out.push({ kind: 'text', at: it.at, text: it.text })
    else if (it.kind === 'error') out.push({ kind: 'error', at: it.at, text: it.text })
    else if (it.kind === 'step' && !it.sub) {
      const prev = out[out.length - 1]
      const answer = it.tool === 'feedback_answer' ? it.summary.replace(`${key} · `, '') : undefined
      const summary = `${toolName(it.tool)} ${it.summary}`.trim()
      if (prev?.kind === 'steps' && !prev.answer && !answer) { prev.n++; prev.last = summary } else out.push({ kind: 'steps', at: it.at, n: 1, last: summary, answer })
    }
  }
  return out
}

/**
 * 맡은 대화와 그 대화의 이 항목 몫 (묶음 대화면 feedbackChatPart가 고른 몫만). 사용자가 그 뒤에 답했으면 지난 대화는 보이지 않는다(useFeedbackChat의 show)
 */
export function useFeedbackTalkChat(e: FeedbackItem): { chat: ChatRow | null; live: boolean; lines: ChatLine[]; bundle?: number } {
  const { chat, live, show } = useFeedbackChat(e)
  const full = useChat(chat?.id ?? '', !!chat && show).data
  if (!show || !chat) return { chat: null, live: false, lines: [] }
  const bundle = chat.bundle && chat.bundle.length > 1 ? chat.bundle : undefined
  const part = full && feedbackChatPart(full.items, e.key, bundle)
  return { chat, live, lines: part ? chatLines(part.items, e.key) : [], ...(bundle && { bundle: bundle.length }) }
}

/** 글은 두고 커서만 입력란에 둔다 */
const CURSOR = { n: 1 }

/**
 * 자동 처리를 켠 항목의 대화 (12/23): 맡은 대화를 여느 에이전트 대화와 같은 모양 · 같은 입력란으로 보고서 아래에 둔다.
 * 피드백 화면에서 주고받은 옛 기록(처리 · 답 · 마지막 답 되돌리기)은 위에 접어 둔다. 맡은 대화도 마지막 두 글만 보이고 앞은 「이전 n개 ›」로 접는다(fold, 12/25).
 * 답할 카드와 입력란은 접지 않고, 전문은 펼치거나 「대화 화면에서 열기」로 본다
 */
export function OwnTalk({ e, chat }: { e: FeedbackItem; chat: ChatRow }) {
  // 보고서 아래에서 답을 쓰는 중에 대화가 생겼으면 쓰던 글과 커서를 그 대화의 입력란으로 옮긴다. 처음 그릴 때는 앞의 입력란이 아직 화면에 있다
  const [typing] = useState(() => {
    const at = document.activeElement
    return !!at?.closest('[data-ui="코멘트 입력란"]') && !at.closest('[data-ui="그림 크게 보기"]')
  })
  const toEnd = useRef(typing)
  useEffect(() => moveUnsent(e.key, chat.id), [e.key, chat.id])
  const n = feedbackConversation(e).filter((s) => s.kind !== '대기').length
  return <>
    {n > 0 && (
      <details className="fbp-earlier">
        <summary>{t(`보고서에 남은 처리와 답 ${n}개`, `${plural(n, 'handling or answer', 'handlings and answers')} kept with the report`)}</summary>
        <FeedbackTalk e={e} chatWaiting />
      </details>
    )}
    <div className="fbp-own" onFocus={(ev) => {
      // 옮겨 온 글의 끝에서 이어 쓰게 (글이 든 채로 처음 뜬 입력란은 커서가 맨 앞이다)
      if (!toEnd.current || !(ev.target instanceof HTMLTextAreaElement)) return
      toEnd.current = false
      ev.target.setSelectionRange(ev.target.value.length, ev.target.value.length)
    }}>
      <ChatView id={chat.id} head={false} fold fillIn={typing ? CURSOR : undefined} onDeleted={() => undefined} onSaved={() => undefined} />
    </div>
  </>
}

/** 대화 머리 오른쪽: 맡은 대화의 상태 · PR · 대화 화면에서 열기 · 일하는 중이면 멈추기 */
export function TalkChatHead({ chat, live, bundle }: { chat: ChatRow; live: boolean; bundle?: number }) {
  const client = useQueryClient()
  const [error, setError] = useState('')
  const stop = () => void agentChatsApi.stop(chat.id).then(() => client.invalidateQueries({ queryKey: qk.agentChats }), (err: Error) => setError(err.message))
  return <>
    <ChatStateMark state={chat.state} label name={chat.state === 'running' ? t('답하는 중', 'Replying') : chatStateName(chat)} />
    {bundle && <span className="muted">{t(`묶음 ${bundle}건 중 이 항목 몫`, `This item's part of ${bundle} bundled`)}</span>}
    <span className="sp" />
    {error && <span className="error-text fbp-agent-error">{error}</span>}
    {chat.pr && <TextButton data-ui="대화 PR" href={chat.pr.url} target="_blank" rel="noreferrer">PR #{chat.pr.number}</TextButton>}
    {live && <TextButton type="button" data-ui="대화 멈추기" onClick={stop}>{t('멈추기', 'Stop')}</TextButton>}
    <TextButton data-ui="대화 보기" href={href({ page: 'agent', id: chat.id })}>{t('대화 화면에서 열기', 'Open in conversations')}</TextButton>
  </>
}
