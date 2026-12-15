/**
 * 프로젝트로 보내기 (12/15 사용자 결정 「대화 카드 모음」 정할 것 2, 서버 agentSendCard.ts):
 * 중앙이나 다른 대화에서 나눈 일이 다른 프로젝트의 것이면 그 프로젝트의 새 대화로 넘긴다. 기록이 필요하면 받은 대화가 만든다(보내는 쪽은 넘기기만).
 * 길은 둘이고 같은 창(SendToProjectDialog)을 쓴다:
 * - 카드: 중앙이 project_send로 연다(「제안」 갈래). 내용 상자에 받을 프로젝트(홈 목록 한 줄)와 넘길 글. 보내기 · 수정(창) · 보내지 않기
 * - 답의 글을 골라 「프로젝트로」(ChatQuote.tsx): 창에서 프로젝트를 고르고 보낸다
 * 보내면 앱이 그 프로젝트의 새 대화를 열고, 카드는 「프로젝트로 보냄 · 이름 · 대화 열기」 한 줄로 접힌다.
 */
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, api, type Chat, type ChatItem } from './api'
import { t } from './i18n'
import { MemoText } from './memo'
import { qk } from './queries'
import { href } from './router'
import { errorOf } from './AgentChatParts'
import { ASK_FOCUS, AskFrame, Choices } from './AgentChatItems'
import { AskBox, AskHead, AskWhy } from './AgentAskParts'
import { ProjectMain } from './ProjectRowMain'
import { CardActions, CardLabel } from './parts/Card'
import { Button, TextButton } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { ListArea } from './parts/ListArea'
import { Select } from './parts/Select'

export type SendCardItem = Extract<ChatItem, { kind: 'send' }>

/** 아직 답할 보내기 카드 */
export const sendCardPending = (it: ChatItem): it is SendCardItem => it.kind === 'send' && !it.answer

const useProjectList = () => useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 (ProjectCardSpot과 같은 꼴) */
export function SendCardSpot({ it }: { it: SendCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{t('프로젝트로 보낼까요?', 'Send to the project?')} · {it.send.title}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

/** 내용 상자: 받을 프로젝트를 홈 목록 한 줄 모양으로, 그 아래 넘길 글 (받은 대화의 첫 지시가 된다) */
function Preview({ rid, title, text }: { rid: string; title: string; text: string }) {
  const r = useProjectList()?.find((x) => x.id === rid)
  return (
    <AskBox label={t('받을 곳 › 새 대화', 'To › a new conversation')} ui="보낼 곳과 글">
      <div className="hp-row ac-proj-row"><ProjectMain id={rid} title={r?.title ?? title} path={r?.path} kind={r?.kind ?? 'research'} /></div>
      <div className="ac-send-text" data-ui="보낼 글"><MemoText text={text} /></div>
    </AskBox>
  )
}

/**
 * 프로젝트로 보내는 창 (카드의 「수정」과 답의 글 고르기가 함께 쓴다): 받을 프로젝트와 글을 고치고 「보내기」.
 * send는 보낸 뒤 열린 대화 id를 돌려주거나 실패를 던진다
 */
export function SendToProjectDialog({ rid: first, text: firstText, onClose, send }: { rid?: string; text: string; onClose(): void; send(rid: string, text: string): Promise<unknown> }) {
  const projects = useProjectList()?.filter((r) => r.available)
  const [rid, setRid] = useState(first ?? '')
  const [text, setText] = useState(firstText)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const go = async () => {
    setBusy(true); setError(null)
    try { await send(rid, text.trim()); onClose() } catch (e) { setError(errorOf(e)); setBusy(false) }
  }
  return createPortal(
    <Dialog title={t('프로젝트로 보내기', 'Send to a project')} ui="프로젝트로 보내기" onClose={onClose} footer={<>
      {error && <span className="error-text">{error}</span>}
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary data-ui="프로젝트로 보내기 버튼" disabled={busy || !rid || !text.trim()} onClick={() => void go()}>{t('보내기', 'Send')}</Button>
    </>}>
      <p className="muted ac-send-hint">{t('그 프로젝트의 새 대화가 이 글을 받아 이어 갑니다. 남길 것이 있으면 그 대화가 기록합니다.', 'A new conversation in that project picks this up. It records whatever should be kept.')}</p>
      <label className="field"><span>{t('프로젝트', 'Project')}</span>
        <Select value={rid} data-ui="보낼 프로젝트" onChange={(e) => setRid(e.target.value)}>
          {!rid && <option value="">{t('프로젝트 고르기', 'Pick a project')}</option>}
          {projects?.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
        </Select></label>
      <label className="field"><span>{t('보낼 글', 'Text')}</span>
        <ListArea rows={6} autoFocus value={text} maxLength={4000} data-ui="보낼 글 칸" onText={setText} /></label>
    </Dialog>, document.body)
}

export function SendCard({ chat, it, onError, dock, pager }: { chat: Chat; it: SendCardItem; onError(m: string): void; dock?: boolean; pager?: ReactNode }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const answer = async (a: 'send' | 'drop', edit?: { rid: string; text: string }) => {
    setBusy(true)
    try { client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.sendCard(chat.id, it.id, a, edit)) } finally { setBusy(false) }
  }
  const run = (a: 'send' | 'drop') => () => void answer(a).catch((e: unknown) => onError(errorOf(e)))

  if (it.answer) {
    const sent = it.answer === 'sent'
    return (
      <AskFrame dock={dock} kind="permit" done ui="보내기 카드" className="ac-fbcard ac-sendcard"
        top={<>
          <CardLabel>{sent ? (it.edited ? t('고쳐서 프로젝트로 보냄', 'Edited and sent to the project') : t('프로젝트로 보냄', 'Sent to the project')) : it.answer === 'withdrawn' ? t('에이전트가 거둠', 'Withdrawn by the agent') : t('보내지 않음', 'Not sent')}</CardLabel>
          <a className="kcard-m" data-ui="받은 프로젝트 보기" href={href({ page: 'overview', rid: it.send.rid })}>{it.send.title}</a>
          {sent && it.kid && <CardActions><TextButton data-ui="받은 대화 열기" href={href({ page: 'agent', id: it.kid })}>{t('대화 열기', 'Open the conversation')}</TextButton></CardActions>}
        </>} />
    )
  }
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="보내기 카드" className="ac-fbcard ac-sendcard"
      top={<AskHead kind="offer" q={t('프로젝트로 보낼까요?', 'Send this to the project?')} pager={pager} />}>
      {it.send.why && <AskWhy>{it.send.why}</AskWhy>}
      <Preview rid={it.send.rid} title={it.send.title} text={it.send.text} />
      <Choices busy={busy}
        choices={[
          { label: t('보내기', 'Send'), ui: '프로젝트로 보내기 버튼', run: run('send') },
          // 수정은 「프로젝트로 보내기」 창을 이 카드의 글로 채워 연다 (답의 글 고르기와 같은 창)
          { label: t('수정', 'Edit'), ui: '보내기 수정 버튼', left: true, run: () => setEditing(true) },
          { label: t('보내지 않기', 'Do not send'), ui: '보내지 않기 버튼', run: run('drop') },
        ]} />
      {editing && <SendToProjectDialog rid={it.send.rid} text={it.send.text} onClose={() => setEditing(false)} send={(rid, text) => answer('send', { rid, text })} />}
    </AskFrame>
  )
}
