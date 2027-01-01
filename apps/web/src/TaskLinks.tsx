// 작업 문서(형식 2)의 「링크」 칸 (12/28 사용자 승인 시안): 노트와 같은 부품(LinkPane.tsx) · 같은 묶음 · 같은 상태 표시. 저장하지 않고 작업 파일과 노트의 출처 링크에서 센다
import { useQuery } from '@tanstack/react-query'
import { appLinkTarget, markdownHrefs, pathLinkTarget, type NoteLinkTarget } from '@rw/core'
import type { ClaimNotes } from '@rw/core/contract/claimNotes'
import type { TaskV2 } from '@rw/core/contract/tasks'
import { ChatStateMark, stateName, useChatList } from './AgentChatParts'
import { shownState } from './agentSeen'
import { notesApi, type Task } from './api'
import { t as tr } from './i18n'
import type { LinkPaneProps, NoteLink } from './LinkPane'
import { projectNoteLink, taskLink } from './noteLinkState'
import { LinkChip } from './parts/LinkChip'
import { qk } from './queries'
import { openRelatedChat, RelatedRow } from './RelatedLinks'
import { go } from './router'
import { useClaimNotesQuery } from './taskDocData'
import { useWikiLinks } from './wikiLinks'
import { useTasks } from './WorkTasks'

/** 글에 그대로 적은 파일 경로 (코드 표시 안의 것도). 저장소 맨 위 기준으로 읽는다 */
const BARE = /[^\s`'"()<>[\],;:#]+\/[^\s`'"()<>[\],;:#]+\.(?:md|tex)/g

/**
 * 작업 글이 가리키는 이 프로젝트의 노트 파일과 작업 id: 링크가 먼저, 그다음 그대로 적은 경로. 링크를 푸는 규칙은 노트와 같은 core note-links.ts이고, 작업은 경로를 그대로 적는 일이 많아 그것도 센다.
 * 없는 노트, 다른 프로젝트의 것, 이 작업 자신은 세지 않는다
 */
export function taskRefs(rid: string, task: Pick<Task, 'id' | 'file'>, text: string, notes: readonly string[]): { notes: string[]; tasks: string[] } {
  const found = { notes: new Set<string>(), tasks: new Set<string>() }
  const add = (at: NoteLinkTarget | null | undefined) => {
    if (at?.kind === 'note' && at.rid === rid && notes.includes(at.file)) found.notes.add(at.file)
    if (at?.kind === 'task' && at.rid === rid && at.task !== task.id) found.tasks.add(at.task)
  }
  const top = (path: string) => pathLinkTarget(rid, '', path, notes)
  for (const to of markdownHrefs(text)) {
    const at = appLinkTarget(to) ?? pathLinkTarget(rid, task.file, to, notes)
    add(at?.kind === 'file' ? top(to) : at)
  }
  for (const [path] of text.matchAll(BARE)) if (!path.startsWith('.') && !path.startsWith('//')) add(top(path))
  return { notes: [...found.notes], tasks: [...found.tasks] }
}

/** 주장이 든 노트마다 한 줄과 그 주장들의 번호 */
export function claimsByNote(rows: readonly Pick<ClaimNotes['notes'][number], 'file' | 'title' | 'claim'>[]): { file: string; title: string; claims: string[] }[] {
  const by = new Map<string, { file: string; title: string; claims: string[] }>()
  for (const { file, title, claim } of rows) {
    const at = by.get(file) ?? { file, title, claims: [] }
    if (!at.claims.includes(claim)) at.claims.push(claim)
    by.set(file, at)
  }
  return [...by.values()].map((x) => ({ ...x, claims: x.claims.sort() }))
}

/** 이 작업을 맡은 대화의 줄. 이 컴퓨터에 없는 대화는 번호만 보이고 열 수 없다 */
function Holder({ rid, id }: { rid: string; id: string }) {
  const list = useChatList(rid).data, chat = list?.chats.find((c) => c.id === id)
  if (!chat) return <RelatedRow chip={<span className="muted">{id}</span>} meta={list && !list.partial && tr('이 컴퓨터에 없음', 'Not on this computer')} />
  const state = shownState(chat)
  return <RelatedRow
    chip={<LinkChip kind="agent" title={chat.title} data-ui="관련 대화 링크" onClick={() => openRelatedChat(rid, chat)}>{chat.title}</LinkChip>}
    meta={state === 'running' || state === 'waiting' || state === 'error' ? <ChatStateMark state={state} name={stateName(chat)} label />
      : chat.archived ? tr('담당 · 보관됨', 'Holder · archived') : tr('담당', 'Holder')} />
}

/** 작업의 링크 칸이 보일 것 (LinkPane의 속성) */
export function useTaskLinks(rid: string, t: Task, v2: TaskV2): LinkPaneProps {
  const s = v2.sections
  const text = [s?.plan, s?.summary, s?.process, s?.issues, s?.opinion, ...t.references].filter(Boolean).join('\n\n')
  const notes = useQuery({ queryKey: qk.notes(rid), queryFn: () => notesApi(rid).list() }).data ?? []
  const tasks = useTasks(rid).tasks
  const claims = useClaimNotesQuery(rid, t.id)
  const wiki = useWikiLinks(rid, text, null)
  const refs = taskRefs(rid, t, text, notes.map((n) => n.file))
  /** 주장 번호를 노트의 상태 이름 앞에 적는다. 노트 목록을 아직 읽지 못했으면 번호만 */
  const usedIn = ({ file, title, claims }: { file: string; title: string; claims: string[] }): NoteLink => {
    const row = notes.find((n) => n.file === file), link = row && projectNoteLink(rid, row)
    const text = [...claims, link?.state].filter(Boolean).join(' · ')
    return { key: file, title, onClick: () => go({ page: 'part', rid, file }), ...link, state: <span title={text}>{text}</span> }
  }
  return {
    rid,
    out: [...wiki.out, ...refs.notes.flatMap((f) => notes.filter((n) => n.file === f)).map((n) => projectNoteLink(rid, n)),
      ...refs.tasks.flatMap((id) => tasks.filter((x) => x.id === id)).map((x) => taskLink(rid, { id: x.id, title: x.title }))],
    back: claimsByNote(claims.data ?? []).map(usedIn),
    error: claims.error?.message,
    missing: wiki.missing,
    task: { holder: v2.chat ? <Holder rid={rid} id={v2.chat} /> : null },
  }
}
