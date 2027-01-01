// 「수정 검토」의 답글 칸과 받을 대화 고르기 (12/28 사용자 결정, 시안 comment-receiver-3). 고르기 알약은 고른 글의 첨부 칸(PickBox.tsx)과 같은 모양이다
import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { agentEditsApi, type ChatRow, type CommentTo, type EditTarget, type NoteChats } from './api'
import { useChat, useChatList, useProjects } from './AgentChatParts'
import { useAgentPrefs } from './AgentPick'
import { AgentLogo } from './agentLogos'
import { agentOf } from './agentKind'
import { archiveErrorText } from './CentralChat'
import { answerOnly, firstReceiver, menuOf, placeName, receiverUnsure, restedLine, restedMs, ridOf, takers, working, type Receiver } from './commentTo'
import { relativeTime } from './format'
import { t } from './i18n'
import { Icon } from './icons'
import { TextButton } from './parts/Button'
import { ComposeBox } from './parts/Conversation'
import { FindBox } from './parts/FindBox'
import { PopButton } from './parts/PopButton'
import { qk } from './queries'
import { useStart } from './TaskStart'

const NEW = () => t('새 대화', 'New conversation')

/** 답글 칸: 받을 대화가 늘 보이고, 고른 것은 이 댓글 하나에만 쓴다. onSend의 to가 없으면 대화를 쓸 수 없는 곳이라 전처럼 보낸다 */
export function ReplyBox({ scope, editKey, target, value, onChange, focus, stop, picked, onPick, onSend }: {
  scope: string; editKey: string; target: EditTarget; value: string; onChange(v: string): void; focus: boolean; stop: boolean
  /** 사용자가 고른 것. 없으면 처음 값 */
  picked: Receiver | null; onPick(to: Receiver): void; onSend(to?: CommentTo): void
}) {
  const list = useChatList(), known = useQuery({ queryKey: qk.noteChats(scope, editKey), queryFn: () => agentEditsApi.noteChats(editKey) })
  const localOnly = !!useAgentPrefs()?.place, projects = useProjects()
  const { pick, start } = useStart(ridOf(target))
  const rows = list.data?.chats ?? [], chats: NoteChats = known.data ?? {}
  const first = firstReceiver(rows, target, chats, localOnly)
  // 고른 대화가 그사이 보관되거나 없어졌으면 처음 값으로
  const chosen = picked && picked !== 'new' ? takers(rows, localOnly).find((c) => c.id === picked.chat) : undefined
  // 노트를 만든 대화가 아직 받지 못한 보관함에 있을 수 있으면 기다린다 (chatArchive.ts). 사용자가 고르면 기다리지 않는다
  const unsure = !!list.data?.partial && !chosen && picked !== 'new' && receiverUnsure(rows, chats)
  const ready = !list.isPending && !known.isPending && !unsure
  const chat = picked === 'new' ? undefined : chosen ?? first.chat
  const name = !ready ? t('불러오는 중…', 'Loading…') : chat ? chat.title : NEW()
  const send = () => onSend(list.isError ? undefined : chat ? { chat: chat.id } : { new: start })
  return <div>
    <div data-ui="제안 의견 칸"><ComposeBox value={value} onChange={onChange} focus={focus} placeholder={t('에이전트에게 답하기', 'Answer the agent')}
      start={list.isError ? undefined : <>
        <PopButton ui="받을 대화" tip={t(`받을 대화: ${name}`, `Goes to: ${name}`)} pill down start label={<>{!ready ? null : chat ? <AgentLogo agent={agentOf(chat.agent)} /> : <span className="pick-chat-ico ico" aria-hidden>{Icon.plus}</span>}<span className="ac-pick-name">{name}</span> ▾</>}>
          {(close) => <ChatMenu rows={rows} target={target} known={chats} localOnly={localOnly} projects={projects} now={chat?.id} onPick={(to) => { close(); onPick(to) }} />}
        </PopButton>
        {ready && !chat && pick}
      </>}
      send={{ onSend: send, disabled: stop || !ready || !value.trim() }} /></div>
    {unsure && list.data?.failed !== undefined && <p className="t-meta cr-under error-text" role="alert">{archiveErrorText(list.data.failed)}</p>}
    {ready && !list.isError && <Under why={chosen || picked === 'new' ? undefined : first.why} chat={chat} target={target} projects={projects} onNew={() => onPick('new')} />}
  </div>
}

type Projects = ReturnType<typeof useProjects>

function ChatMenu({ rows, target, known, localOnly, projects, now, onPick }: { rows: readonly ChatRow[]; target: EditTarget; known: NoteChats; localOnly: boolean; projects: Projects; now?: string; onPick(to: Receiver): void }) {
  const [q, setQ] = useState('')
  const m = menuOf(rows, target, known, { localOnly, q, projects })
  const row = (c: ChatRow, sub: string) => <button key={c.id} type="button" role="menuitemradio" aria-checked={c.id === now} className={`ac-pop-item${c.id === now ? ' on' : ''}`} title={c.title} onClick={() => onPick({ chat: c.id })}>
    <AgentLogo agent={agentOf(c.agent)} /><span className="pick-chat-t">{c.title}</span><span className="muted">{sub}</span></button>
  const busy = (c: ChatRow, sub: string) => (working(c) ? `${sub} · ${t('일하는 중', 'busy')}` : sub)
  const when = (c: ChatRow) => (working(c) ? t('일하는 중', 'busy') : relativeTime(Date.parse(c.updated)))
  const group = (name: string, list: ChatRow[], sub: (c: ChatRow) => string) => list.length > 0 && <div role="group" aria-label={name}><div className="ac-sub-h">{name}<span className="n">{list.length}</span></div>{list.map((c) => row(c, sub(c)))}</div>
  return <div className="cr-menu">
    <FindBox slash={false} autoFocus value={q} aria-label={t('모든 대화에서 찾기', 'Find in all conversations')} placeholder={t('모든 대화에서 찾기', 'Find in all conversations')} onChange={(e) => setQ(e.target.value)} />
    <div className="pick-chats">
      {m.made && row(m.made, busy(m.made, t('노트를 만든 대화', 'Made this note')))}
      {m.main && row(m.main, busy(m.main, t('주 대화', 'Main')))}
      {!q.trim() && <button type="button" role="menuitemradio" aria-checked={!now} className={`ac-pop-item pick-chat-new${now ? '' : ' on'}`} onClick={() => onPick('new')}><span className="pick-chat-ico ico" aria-hidden>{Icon.plus}</span><span className="pick-chat-t">{NEW()}</span></button>}
      {group(target.kind === 'concept' ? t('지식', 'Knowledge') : t('이 프로젝트', 'This project'), m.here, when)}
      {group(t('다른 대화', 'Other conversations'), m.others, (c) => `${placeName(c.rid, projects)} · ${when(c)}`)}
      {!!q.trim() && !m.made && !m.main && !m.here.length && !m.others.length && <p className="muted cr-none">{t('찾은 대화가 없습니다', 'No conversation found')}</p>}
    </div>
  </div>
}

/** 칸 아래 한 줄: 왜 이 대화인지 · 답만 하는 대화 · 오래 쉰 대화 */
function Under({ why, chat, target, projects, onNew }: { why?: string; chat?: ChatRow; target: EditTarget; projects: Projects; onNew(): void }) {
  const only = chat && answerOnly(chat, target, projects), rested = chat ? restedMs(chat) : 0
  return <>
    {why && <p className="t-meta cr-under" data-ui="받을 대화의 까닭">{why}</p>}
    {only && <p className="t-meta cr-under" data-ui="답만 하는 대화">{only}</p>}
    {chat && rested > 0 && <Rested id={chat.id} ms={rested} onNew={onNew} />}
  </>
}
function Rested({ id, ms, onNew }: { id: string; ms: number; onNew(): void }) {
  const { data, isPending } = useChat(id)
  const last = data && [...data.items].reverse().find((it) => it.kind === 'result' && it.context)
  if (isPending) return null
  return <p className="t-meta cr-under" data-ui="오래 쉰 대화">{restedLine(ms, last?.kind === 'result' ? last.context?.used : undefined)} <TextButton type="button" sm onClick={onNew}>{t('새 대화로 바꾸기', 'Use a new conversation')}</TextButton></p>
}

/** 받은 대화가 아직 읽지 않은 댓글: 기다리는 까닭과, 이 댓글만 새 대화로 바꾸기 */
export function WaitingLine({ name, disabled, onSwitch, link }: { name?: string; disabled: boolean; onSwitch(): void; link: ReactNode }) {
  return <p className="t-meta cr-wait" data-ui="기다리는 댓글" role="status">{name ? t(`기다리는 중 · 「${name}」의 차례가 끝나면 답합니다.`, `Waiting: “${name}” answers when its turn ends.`) : t('기다리는 중 · 그 대화의 차례가 끝나면 답합니다.', 'Waiting: that conversation answers when its turn ends.')}{' '}
    <TextButton type="button" sm disabled={disabled} data-ui="새 대화로 바꾸기" onClick={onSwitch}>{t('새 대화로 바꾸기', 'Use a new conversation')}</TextButton> {link}</p>
}
