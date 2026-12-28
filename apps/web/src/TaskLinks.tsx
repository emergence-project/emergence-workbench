// 작업 문서(형식 2)의 「링크」 칸 (12/28 사용자 승인 시안): 노트와 같은 부품(LinkPane.tsx) · 같은 묶음 이름. 저장하지 않고 작업 파일과 노트의 출처 링크에서 센다
import { useQuery } from '@tanstack/react-query'
import { sameNoteFile } from '@rw/core'
import type { ClaimNotes } from '@rw/core/contract/claimNotes'
import type { TaskV2 } from '@rw/core/contract/tasks'
import { ChatStateMark, stateName, useChatList } from './AgentChatParts'
import { shownState } from './agentSeen'
import { notesApi, type NoteRow, type Task } from './api'
import { t as tr } from './i18n'
import type { LinkPaneProps, NoteLink } from './LinkPane'
import { noteLinkRoute } from './noteLinks'
import { LinkChip } from './parts/LinkChip'
import { qk } from './queries'
import { openRelatedChat, RelatedRow } from './RelatedLinks'
import { go } from './router'
import { useClaimNotesQuery } from './taskDocData'
import { useWikiLinks } from './wikiLinks'

/** 작업 글의 [이름](경로) 링크와 그대로 적은 파일 경로가 가리키는 이 프로젝트의 노트, 처음 나온 차례. 이름만 적은 것과 없는 노트는 세지 않는다 */
export function notesInTask<N extends Pick<NoteRow, 'file'>>(rid: string, file: string, text: string, notes: readonly N[]): N[] {
  const files = notes.map((n) => n.file), found = new Set<string>()
  for (const [, link, bare] of text.matchAll(/\]\(\s*<?([^()<>\s]+)|([^\s`'"()<>[\],;:#]+\/[^\s`'"()<>[\],;:#]+\.(?:md|tex))/g)) {
    const to = link && noteLinkRoute(rid, file, link, files)
    // 그대로 적은 경로와, 저장소 맨 위에서 적은 링크도 받는다
    const at = to && to.page === 'part' ? to.file : files.find((f) => sameNoteFile(f, (link ?? bare!).replace(/#.*$/, '')))
    if (at) found.add(at)
  }
  return [...found].map((f) => notes.find((n) => n.file === f)!)
}

/** 주장이 든 노트마다 한 줄, 오른쪽 끝에 그 주장들의 번호 */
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
  const chats = useChatList(rid).data?.chats
  const chat = chats?.find((c) => c.id === id)
  if (!chat) return <RelatedRow chip={<span className="muted">{id}</span>} meta={chats && tr('이 컴퓨터에 없음', 'Not on this computer')} />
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
  const notes = useQuery({ queryKey: qk.notes(rid), queryFn: () => notesApi(rid).list() })
  const claims = useClaimNotesQuery(rid, t.id)
  const wiki = useWikiLinks(rid, text, null)
  const link = (file: string, title: string, state?: string): NoteLink => ({ key: file, title, state, onClick: () => go({ page: 'part', rid, file }) })
  return {
    rid,
    out: [...wiki.out, ...notesInTask(rid, t.file, text, notes.data ?? []).map((n) => link(n.file, n.title))],
    back: claimsByNote(claims.data ?? []).map((n) => link(n.file, n.title, n.claims.join(' · '))),
    error: claims.error?.message,
    missing: wiki.missing,
    task: { holder: v2.chat ? <Holder rid={rid} id={v2.chat} /> : null },
  }
}
