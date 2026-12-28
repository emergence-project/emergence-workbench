/**
 * 끝난 차례에 고친 노트 (12/28 피드백 10:47): 답 아래 「ㄴ 노트 n ▾ 칩 …」 한 줄. 앱이 대화 줄에서 찾아 붙이므로 에이전트는 토큰을 쓰지 않는다.
 * 처음에는 펼쳐 있고 그 자리에서 접는다. 어느 노트를 모으는지는 WorkLog.tsx의 chatLog
 */
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useContext, useState, type MouseEvent } from 'react'
import { conceptBaseName, LIBRARY_RID } from '@rw/core'
import { agentEditsApi, notesApi } from './api'
import { conceptsApi } from './api/concepts'
import { BesideContext } from './chatOpen'
import { t } from './i18n'
import { LinkChip } from './parts/LinkChip'
import { phoneNow } from './phoneLayout'
import { qk } from './queries'
import { openRight } from './rightSide'
import { go, href, type Route } from './router'
import { inReviewTarget, type ReviewTarget } from './suggestionView'
import { LIBRARY_SCOPE } from './SuggestionReview'
import type { TurnNote } from './WorkLog'

const folderOf = (file: string) => file.split('/').slice(-2)[0] ?? file

/** 그 노트에 검토할 고침이 남아 있으면 연 노트의 오른쪽에 「수정 검토」 칸을 연다. 읽지 못하면 노트만 둔다 */
async function openReviewOf(client: QueryClient, target: ReviewTarget, at: string) {
  const list = await client.fetchQuery({ queryKey: qk.agentEdits(target.scope), queryFn: () => agentEditsApi.list(target.scope) }).catch(() => null)
  const waits = list && [...list.reviews.filter((r) => r.changes > 0), ...list.suggestions].some((x) => inReviewTarget(target, x.target))
  // 읽는 사이 다른 화면으로 갔으면 열지 않는다
  if (waits && location.hash === at) openRight('review')
}

/** 가운데에 노트를 연다. 대화가 오른쪽 사이드바에 있으면 그 자리를 가리지 않게 「수정 검토」 칸을 열지 않는다 */
function useOpenNote(route: Route, target: ReviewTarget) {
  const client = useQueryClient()
  return (e: MouseEvent<HTMLElement>) => {
    const beside = !!e.currentTarget.closest('[data-ui="에이전트 패널"]')
    go(route)
    if (!beside && !phoneNow()) void openReviewOf(client, target, href(route))
  }
}

function NoteLink({ rid, file }: { rid: string; file: string }) {
  const notes = useQuery({ queryKey: qk.notes(rid), queryFn: () => notesApi(rid).list() }).data
  // 노트를 다른 주제로 옮겼으면 노트 폴더 이름으로 찾는다
  const note = notes?.find((n) => n.file === file) ?? notes?.find((n) => folderOf(n.file) === folderOf(file))
  const at = note?.file ?? file, title = note?.title ?? folderOf(file)
  return <LinkChip title={title} data-ui="고친 노트 링크" onClick={useOpenNote({ page: 'part', rid, file: at }, { scope: rid, file: at })}>{title}</LinkChip>
}

function ConceptLink({ id }: { id: string }) {
  // 프로젝트의 오른쪽 사이드바에서는 그 프로젝트 안에서 열어 대화가 그대로 남는다
  const beside = useContext(BesideContext)
  const title = useQuery({ queryKey: [...qk.library, 'concept-title', id], queryFn: () => conceptsApi.resolve(id).then((r) => r?.title ?? null) }).data ?? conceptBaseName(id)
  return <LinkChip kind="concept" title={title} data-ui="고친 노트 링크"
    onClick={useOpenNote(beside ? { page: 'concept', rid: beside, id } : { page: 'library', topic: id }, { scope: LIBRARY_SCOPE, concept: id })}>{title}</LinkChip>
}

/** 라이브러리 대화의 고친 줄은 파일 이름(concepts/<id>.md)이라 개념노트로 읽는다 */
export function TurnNotes({ rid, notes, start = true }: { rid: string; notes: TurnNote[]; start?: boolean }) {
  const [open, setOpen] = useState(start)
  return (
    <div className="kcard-thread-row ac-turn-notes" data-ui="차례에 고친 노트">
      <button type="button" className="kcard-thread-line" data-ui="고친 노트 접기" aria-expanded={open} onClick={() => setOpen(!open)}>{t(`노트 ${notes.length}`, `Notes ${notes.length}`)} {open ? '▾' : '›'}</button>
      {open && notes.map((n) => n.kind === 'concept' ? <ConceptLink key={`c:${n.id}`} id={n.id} />
        : (n.rid ?? rid) === LIBRARY_RID ? <ConceptLink key={n.file} id={n.file.replace(/^concepts\//, '').replace(/\.md$/, '')} />
          : <NoteLink key={n.file} rid={n.rid ?? rid} file={n.file} />)}
    </div>
  )
}
