/**
 * 대화와 노트를 서로 잇는 링크 목록 (12/28 사용자 승인 시안 related-notes 1안 「사슬 보기에」):
 * 노트의 링크 칸(LinkPane.tsx)에는 그 노트를 고친 대화, 「이 대화」 칸의 링크 보기에는 그 대화가 고친 노트 · 그 대화의 작업 · 건넨 작업물.
 * 새 기록을 두지 않는다: 고친 파일은 대화의 changed, 작업은 담당 대화(v2.chat), 작업물은 건넨 대화에서 찾는다.
 * 읽기만 한 노트는 적어 두는 곳이 없어 보이지 않는다
 */
import { useSyncExternalStore, type ReactNode } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { APP_RID, CENTRAL_RID, DEBATE_RID, notesApi, type Chat, type ChatRow, type NoteRow, type OutputRow, type Task } from './api'
import { ChatStateMark, stateName, useChatList } from './AgentChatParts'
import { openChatInSidebar } from './agentPanelOpen'
import { shownState } from './agentSeen'
import { openBeside } from './chatOpen'
import { relativeTime } from './format'
import { t } from './i18n'
import { LinkGroup, MoreList, ViewTabs, type InfoViewTab } from './InfoViews'
import { Icon } from './icons'
import { tiny } from './noteScreen'
import { useOutputs } from './outputsView'
import { LinkChip } from './parts/LinkChip'
import { StatusDot } from './parts/StatusDot'
import { scanTasks } from './projectQueries'
import { qk } from './queries'
import { go } from './router'
import { store } from './store'
import { TASK_DOT, TASK_STATE_LABEL } from './taskView'

/** 한 줄: 링크 칩과 오른쪽 끝의 시각이나 상태 */
export const RelatedRow = ({ chip, meta }: { chip: ReactNode; meta?: ReactNode }) =>
  <div className="rel-row" data-ui="관련 줄">{chip}<span className="rel-meta">{meta}</span></div>

// ---------- 어느 것이 이어지는가 ----------

/** 대화가 적은 파일 이름을 프로젝트와 파일로: 다른 프로젝트의 노트는 「<프로젝트>:<파일>」로 적힌다 (서버 agentPolicy.ts) */
export function changedIn(chat: Pick<ChatRow, 'rid' | 'changed'>): { rid: string; file: string }[] {
  return chat.changed.map((x) => {
    const at = x.indexOf(':')
    return at > 0 && !x.slice(0, at).includes('/') ? { rid: x.slice(0, at), file: x.slice(at + 1) } : { rid: chat.rid, file: x }
  })
}
/** 노트를 다른 주제로 옮겨도 이어지게 노트 폴더 이름과 파일 이름으로 맞춘다 (수정 검토의 「고친 대화」와 같은 규칙) */
const tail = (f: string) => f.split('/').slice(-2).join('/')
const sameNote = (a: string, b: string) => a === b || tail(a) === tail(b)

/** 그 노트를 고친 대화, 최근 것부터 */
export const chatsOfNote = <C extends Pick<ChatRow, 'rid' | 'changed' | 'updated'>>(chats: readonly C[], rid: string, file: string): C[] =>
  chats.filter((c) => changedIn(c).some((x) => x.rid === rid && sameNote(x.file, file))).sort((a, b) => b.updated.localeCompare(a.updated))

/** 대화가 고친 노트, 마지막에 고친 것부터. 노트가 아닌 파일(코드 등)과 지운 노트는 뺀다. at = 마지막으로 고친 때 (줄이 잘린 긴 대화에서는 모를 수 있다) */
export function notesOfChat(chat: Pick<Chat, 'rid' | 'changed' | 'items'>, notes: (rid: string) => readonly NoteRow[]): { rid: string; note: NoteRow; at?: string }[] {
  const out: { rid: string; note: NoteRow; at?: string }[] = []
  for (const { rid, file } of changedIn(chat)) {
    const rows = notes(rid), note = rows.find((n) => n.file === file) ?? rows.find((n) => sameNote(n.file, file))
    if (!note || out.some((x) => x.rid === rid && x.note.file === note.file)) continue
    const at = chat.items.reduce<string | undefined>((last, i) => (i.kind === 'edit' && changedIn({ rid: chat.rid, changed: [i.file] }).some((x) => x.rid === rid && sameNote(x.file, file)) ? i.at : last), undefined)
    out.push({ rid, note, ...(at && { at }) })
  }
  return out.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
}

// ---------- 노트 쪽 ----------

/** 라이브러리의 글(개념노트)은 중앙 대화도 고친다: 모든 대화에서 찾는다 */
export function useChatsOfNote(rid: string, file: string): ChatRow[] {
  const shared = rid === LIBRARY_RID
  return chatsOfNote(useChatList(shared ? undefined : rid, !shared).data?.chats ?? [], rid, file)
}

/**
 * 이 노트를 고친 대화를 연다. rid = 노트 옆 오른쪽 사이드바에 있는 대화 칸의 프로젝트(프로젝트에서 연 개념노트면 그 프로젝트).
 * 그 칸은 제 프로젝트의 대화만 보인다: 다른 프로젝트 · 중앙 · 지식의 대화는 에이전트 화면에서 연다
 */
export function openRelatedChat(rid: string, c: Pick<ChatRow, 'id' | 'rid'>): void {
  if (c.rid === rid) openChatInSidebar(rid, c.id)
  else go({ page: 'agent', id: c.id })
}

/** 이 노트를 고친 대화 목록 */
export const RelatedChats = ({ rid, chats }: { rid: string; chats: ChatRow[] }) => <MoreList items={chats} empty={t('없음', 'None')} render={(c) => {
  const state = shownState(c)
  return <RelatedRow
    chip={<LinkChip kind="agent" title={c.title} data-ui="관련 대화 링크" onClick={(e) => { e.stopPropagation(); openRelatedChat(rid, c) }}>{c.title}</LinkChip>}
    meta={state === 'running' || state === 'waiting' || state === 'error' ? <ChatStateMark state={state} name={stateName(c)} label /> : relativeTime(Date.parse(c.updated))} />
}} />
export const RELATED_CHATS = { label: t('관련 대화', 'Related conversations'), hint: t('이 노트를 고친 대화', 'Conversations that changed this note'), ui: '관련 대화' }

// ---------- 대화 쪽 ----------

/** 「이 대화」 칸의 보기: 노트의 정보 칸처럼 마지막에 본 것을 기억한다 */
type ChatInfoView = 'info' | 'links'
const VIEW_KEY = 'rw-chat-info-view'
const chatView = tiny<ChatInfoView>(store.get<string>(VIEW_KEY, 'info') === 'links' ? 'links' : 'info')
const setChatView = (v: ChatInfoView) => { chatView.set(v); store.set(VIEW_KEY, v) }
const TABS: InfoViewTab<ChatInfoView>[] = [
  { v: 'info', icon: Icon.info, label: () => t('이 대화', 'This conversation'), ui: '이 대화 정보 보기' },
  { v: 'links', icon: Icon.link, label: () => t('링크 (관련 노트 · 작업 · 작업물)', 'Links (related notes, tasks, outputs)'), ui: '이 대화 링크 보기' },
]
export const ChatInfoTabs = () => <ViewTabs views={TABS} on={useChatInfoView()} onChoose={setChatView} />
const useChatInfoView = () => useSyncExternalStore(chatView.subscribe, chatView.get, chatView.get)

/** 노트 · 작업 · 작업물이 이어지는 대화: 연구 프로젝트의 대화만 */
const inProject = (rid: string | undefined): rid is string => !!rid && ![APP_RID, CENTRAL_RID, DEBATE_RID, LIBRARY_RID].includes(rid)

export interface ChatLinks { notes: { rid: string; note: NoteRow; at?: string }[]; tasks: Task[]; outputs: OutputRow[]; count: number }
/** 링크 보기에 있을 때 이 대화와 이어진 것. 보기를 쓰지 않는 대화(앱 고치기 · 중앙 · 토론 · 지식)는 null, 다른 보기면 undefined */
export function useChatLinks(chat: Chat | undefined, shown: boolean): ChatLinks | null | undefined {
  const usable = inProject(chat?.rid), on = useChatInfoView() === 'links' && usable && shown
  const rids = on ? [...new Set([chat!.rid, ...changedIn(chat!).map((x) => x.rid)])] : []
  const lists = useQueries({ queries: rids.map((rid) => ({ queryKey: qk.notes(rid), queryFn: () => notesApi(rid).list() })) })
  const tasks = useQuery({ queryKey: qk.tasks(chat?.rid ?? ''), queryFn: () => scanTasks(chat!.rid), enabled: on }).data?.tasks
  const outputs = useOutputs(chat?.rid ?? '', on).data?.outputs
  if (!usable || !shown) return null
  if (!on || !chat) return undefined
  const found = {
    notes: notesOfChat(chat, (rid) => lists[rids.indexOf(rid)]?.data ?? []),
    tasks: (tasks ?? []).filter((x) => x.v2?.chat === chat.id),
    outputs: (outputs ?? []).filter((o) => o.chat === chat.id || o.versions.some((v) => v.by === chat.id)).sort((a, b) => b.updated.localeCompare(a.updated)),
  }
  return { ...found, count: found.notes.length + found.tasks.length + found.outputs.length }
}

/** 이 대화의 링크 보기. 누르면 그것을 가운데에 열고 이 대화를 오른쪽 사이드바에 둔다 */
export function ChatLinksBody({ chat, links }: { chat: Chat; links: ChatLinks }) {
  const none = t('없음', 'None')
  if (!links.count) return <span className="muted ac-hint" data-ui="이 대화 링크 없음">{t('이 대화가 고친 노트나 이 대화의 작업 · 작업물이 아직 없습니다', 'This conversation has not changed a note and has no task or output yet')}</span>
  return <>
    <LinkGroup label={t('관련 노트', 'Related notes')} count={links.notes.length} hint={t('이 대화가 고친 노트', 'Notes this conversation changed')} ui="관련 노트">
      <MoreList items={links.notes} empty={none} render={({ rid, note, at }) => <RelatedRow
        chip={<LinkChip title={note.title} data-ui="관련 노트 링크" onClick={() => openBeside(rid, chat.id, { page: 'part', rid, file: note.file })}>{note.title}</LinkChip>}
        meta={at && relativeTime(Date.parse(at))} />} />
    </LinkGroup>
    <LinkGroup label={t('작업', 'Tasks')} count={links.tasks.length} hint={t('이 대화가 맡은 작업', 'Tasks this conversation works on')} ui="관련 작업">
      <MoreList items={links.tasks} empty={none} render={(x) => <RelatedRow
        chip={<LinkChip kind="task" title={x.title} data-ui="관련 작업 링크" onClick={() => openBeside(chat.rid, chat.id, { page: 'task', rid: chat.rid, task: x.id })}>{x.title}</LinkChip>}
        meta={<StatusDot s={TASK_DOT[x.state]} name={TASK_STATE_LABEL[x.state]} label />} />} />
    </LinkGroup>
    <LinkGroup label={t('작업물', 'Outputs')} count={links.outputs.length} hint={t('이 대화가 건넨 파일', 'Files this conversation handed over')} ui="관련 작업물">
      <MoreList items={links.outputs} empty={none} render={(o) => <RelatedRow
        chip={<LinkChip kind="file" title={o.name} data-ui="관련 작업물 링크" onClick={() => openBeside(chat.rid, chat.id, { page: 'output', rid: chat.rid, id: o.id })}>{o.name}</LinkChip>}
        meta={relativeTime(Date.parse(o.updated))} />} />
    </LinkGroup>
  </>
}
