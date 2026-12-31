/**
 * 프로젝트로 보내기 (12/15 사용자 결정 「대화 카드 모음」 정할 것 2, 서버 agentSendCard.ts):
 * 중앙이나 다른 대화에서 나눈 일이 다른 프로젝트의 것이면 그 프로젝트의 새 대화로 넘긴다. 기록이 필요하면 받은 대화가 만든다(보내는 쪽은 넘기기만).
 * 길은 카드 하나다(12/15 사용자: 글 고르기 메뉴의 바로 보내기는 뺌). 중앙이 project_send로 연다(「제안」 갈래).
 * 내용 상자에 받을 프로젝트(홈 목록 한 줄), 받을 대화(그 프로젝트의 열린 대화 · 새 대화에서 사용자가 고름, 12/15), 넘길 글. 보내기 · 수정(SendToProjectDialog 창) · 보내지 않기
 * 보내면 앱이 고른 대화에 넘기거나 새 대화를 열고, 카드는 「프로젝트로 보냄 · 이름 · 대화 열기」 한 줄로 접힌다.
 */
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, api, type ChatItem } from './api'
import { t } from './i18n'
import { MemoText } from './memo'
import { qk } from './queries'
import { href } from './router'
import { errorOf, useChatList } from './AgentChatParts'
import { ASK_FOCUS, AskFrame, Choices } from './AgentAskFrame'
import { AskBox, AskHead, AskWhy } from './AgentAskParts'
import { kindName, PROJECT_KIND_LABEL } from './projectProfile'
import { ProjectMain } from './ProjectRowMain'
import { CardActions, CardLabel } from './parts/Card'
import { Button, TextButton } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { VoiceArea } from './parts/VoiceArea'
import { Select } from './parts/Select'
import type { RowChat } from './rowChat'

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

/** 받을 대화로 고를 수 있는 것: 그 프로젝트의 이 컴퓨터 열린 대화 (보관 · 다른 컴퓨터 대화는 뺀다) */
const useReceivers = (rid: string) => (useChatList(rid).data?.chats ?? []).filter((c) => c.rid === rid && !c.archived && !c.machine).sort((a, b) => Number(!!b.main) - Number(!!a.main))

/** 내용 상자: 받을 프로젝트를 홈 목록 한 줄 모양으로, 받을 대화 고르기, 그 아래 넘길 글 */
function Preview({ rid, title, text, to, onTo }: { rid: string; title: string; text: string; to: string; onTo(v: string): void }) {
  const r = useProjectList()?.find((x) => x.id === rid)
  const chats = useReceivers(rid)
  return (
    <AskBox label={t('받을 곳', 'To')} ui="보낼 곳과 글">
      {/* 받을 대화 고르기는 프로젝트 줄 오른쪽 (12/15 사용자 그림 코멘트) */}
      <div className="ac-send-head"><div className="hp-row ac-proj-row"><ProjectMain id={rid} title={r?.title ?? title} path={r?.path} kind={r ? kindName(r) : PROJECT_KIND_LABEL.research} /></div>
      <label className="ac-send-to"><span className="muted">{t('받을 대화', 'Conversation')}</span>
        <Select value={to} data-ui="받을 대화" onChange={(e) => onTo(e.target.value)}>
          <option value="">{t('새 대화', 'New conversation')}</option>
          {chats.map((c) => <option key={c.id} value={c.id}>{c.main ? t(`${c.title} · 주 대화`, `${c.title} · main`) : c.title}</option>)}
        </Select></label></div>
      <div className="ac-send-text" data-ui="보낼 글"><MemoText text={text} /></div>
    </AskBox>
  )
}

/**
 * 프로젝트로 보내는 창 (카드의 「수정」): 받을 프로젝트와 글을 고치고 「보내기」.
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
      <p className="muted ac-send-hint">{t('받을 대화는 카드에서 고릅니다. 프로젝트를 바꾸면 새 대화가 받습니다. 남길 것이 있으면 받은 대화가 기록합니다.', 'Pick the receiving conversation on the card. If you change the project, a new conversation receives it. The receiving conversation records whatever should be kept.')}</p>
      <label className="field"><span>{t('프로젝트', 'Project')}</span>
        <Select value={rid} data-ui="보낼 프로젝트" onChange={(e) => setRid(e.target.value)}>
          {!rid && <option value="">{t('프로젝트 고르기', 'Pick a project')}</option>}
          {projects?.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
        </Select></label>
      <label className="field"><span>{t('보낼 글', 'Text')}</span>
        <VoiceArea rows={6} autoFocus aria-label={t('보낼 글', 'Text')} value={text} maxLength={4000} data-ui="보낼 글 칸" onText={setText} /></label>
    </Dialog>, document.body)
}

export function SendCard({ chat, it, onError, dock, pager }: { chat: RowChat; it: SendCardItem; onError(m: string): void; dock?: boolean; pager?: ReactNode }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  // 받을 대화의 기본값은 그 프로젝트의 주 대화, 없으면 새 대화 (12/15 사용자)
  const main = useReceivers(it.send.rid).find((c) => c.main)?.id
  const [picked, setTo] = useState<string | null>(null)
  const to = picked ?? main ?? ''
  const answer = async (a: 'send' | 'drop', edit?: { rid: string; text: string }) => {
    setBusy(true)
    // 수정 창에서 프로젝트를 바꾸면 고른 대화는 그 프로젝트의 것이 아니니 새 대화로
    const into = a === 'send' && to && (!edit || edit.rid === it.send.rid) ? to : undefined
    try { client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.sendCard(chat.id, it.id, a, edit, into)) } finally { setBusy(false) }
  }
  const run = (a: 'send' | 'drop') => () => void answer(a).catch((e: unknown) => onError(errorOf(e)))

  if (it.answer) {
    const sent = it.answer === 'sent'
    return (
      <AskFrame dock={dock} kind="permit" done ui="보내기 카드" className="ac-fbcard ac-sendcard"
        top={<>
          <CardLabel>{sent ? (it.edited ? t('고쳐서 프로젝트로 보냄', 'Edited and sent to the project') : it.into ? t('프로젝트 대화로 보냄', 'Sent into a project conversation') : t('프로젝트로 보냄', 'Sent to the project')) : it.answer === 'withdrawn' ? t('에이전트가 거둠', 'Withdrawn by the agent') : t('보내지 않음', 'Not sent')}</CardLabel>
          <a className="kcard-m" data-ui="받은 프로젝트 보기" href={href({ page: 'overview', rid: it.send.rid })}>{it.send.title}</a>
          {sent && it.kid && <CardActions><TextButton data-ui="받은 대화 열기" href={href({ page: 'agent', id: it.kid })}>{t('대화 열기', 'Open the conversation')}</TextButton></CardActions>}
        </>} />
    )
  }
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="보내기 카드" className="ac-fbcard ac-sendcard"
      top={<AskHead kind="offer" q={t('프로젝트로 보낼까요?', 'Send this to the project?')} pager={pager} />}>
      {it.send.why && <AskWhy>{it.send.why}</AskWhy>}
      <Preview rid={it.send.rid} title={it.send.title} text={it.send.text} to={to} onTo={setTo} />
      <Choices busy={busy}
        choices={[
          { label: t('보내기', 'Send'), ui: '프로젝트로 보내기 버튼', run: run('send') },
          // 수정은 「프로젝트로 보내기」 창을 이 카드의 글로 채워 연다
          { label: t('수정', 'Edit'), ui: '보내기 수정 버튼', left: true, run: () => setEditing(true) },
          { label: t('보내지 않기', 'Do not send'), ui: '보내지 않기 버튼', run: run('drop') },
        ]} />
      {editing && <SendToProjectDialog rid={it.send.rid} text={it.send.text} onClose={() => setEditing(false)} send={(rid, text) => answer('send', { rid, text })} />}
    </AskFrame>
  )
}
