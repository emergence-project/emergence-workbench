// Markdown 문헌노트의 정보 · 링크 칸 (12/28 사용자 결정 「노트들의 레일과 오른쪽 사이드바를 같게」). 인용한 논문은 본문 화면(PaperNoteMd.tsx)이 그린다
import { useEffect, useState } from 'react'
import { LIBRARY_RID } from '@rw/core'
import { conceptsApi, fileLastChange, type ConceptRow, type LibraryInfo, type LibraryUse } from './api'
import { BasicInfo, InfoFacts, useLastChange } from './DocInfo'
import { t } from './i18n'
import { InfoViews } from './InfoViews'
import { LinkPane, linkPaneCount, type NoteLink, type ProjectUse } from './LinkPane'
import { conceptLink } from './noteLinkState'
import { shortAuthors } from './Materials'
import { changedLink, NoteHistorySide, useNoteHistory } from './NoteHistory'
import { DescriptionText, ReviewState } from './noteInfoParts'
import { useInfoToolsOwner } from './noteScreen'
import { TextButton } from './parts/Button'
import { usePapers } from './projectQueries'
import { go } from './router'
import { SubjectNames, useSubjects } from './SubjectPicker'

/** 문헌노트 본문 파일 (라이브러리 저장소 기준) */
export const paperNoteFile = (id: string) => `papers/${id}.md`

/** 본문의 [[링크]] 이름, 처음 나온 차례 (수식 · 코드 · 그림은 뺀다) */
export function wikiNames(text: string): string[] {
  const plain = text.replace(/```[\s\S]*?```|`[^`\n]*`|\$\$[\s\S]*?\$\$|\$[^$\n]*\$|!\[\[[^\]\n]*\]\]/g, ' ')
  return [...new Set([...plain.matchAll(/\[\[([^\]|#\n]+)/g)].map((m) => m[1]!.split('/').pop()!.trim()).filter(Boolean))]
}

/** 요약 칸의 글: 본문의 첫 문단. 문헌노트는 「요약」 절로 시작한다 (서버 libraryNotes.ts의 PAPER_TEMPLATE) */
export const firstParagraph = (body: string): string =>
  body.split(/\n\s*\n/).map((p) => p.split('\n').filter((l) => !/^\s*#/.test(l)).join(' ').trim()).find(Boolean) ?? ''

/** 사용처를 프로젝트마다 묶는다. 노트가 없는 줄은 프로젝트 전체가 쓰는 것이다 */
export function usesByProject(uses: readonly LibraryUse[]): ProjectUse[] {
  const out = new Map<string, ProjectUse>()
  for (const u of uses) {
    const p = out.get(u.rid) ?? { rid: u.rid, project: u.project, notes: [] }
    if (u.file && !p.notes.some((n) => n.file === u.file)) p.notes.push({ file: u.file, title: u.noteTitle ?? u.file })
    out.set(u.rid, p)
  }
  return [...out.values()]
}

/** 본문의 [[링크]]가 가리키는 개념노트와 아직 없는 이름 */
function useWikiLinks(rid: string, body: string, info: LibraryInfo | null): { out: NoteLink[]; missing: NoteLink[] } {
  const names = wikiNames(body), key = names.join('\n')
  const [found, setFound] = useState<{ name: string; note: ConceptRow | null }[]>([])
  useEffect(() => {
    let live = true
    void Promise.all((key ? key.split('\n') : []).map((name) => conceptsApi.resolve(name).then((note) => ({ name, note: note ?? null })).catch(() => null)))
      .then((all) => { if (live) setFound(all.filter((x) => x !== null)) })
    return () => { live = false }
  }, [key, info])
  const open = (id: string) => () => go({ page: 'concept', rid, id })
  const notes = new Map(found.flatMap((x) => (x.note ? [[x.note.id, x.note] as const] : [])))
  return { out: [...notes.values()].map((c) => conceptLink(c, open(c.id))), missing: found.filter((x) => !x.note).map((x) => ({ key: x.name, title: x.name, kind: 'concept', missing: true, onClick: open(x.name) })) }
}

export function PaperNoteSide({ id, rid, info, status, body }: {
  id: string; rid: string; info: LibraryInfo | null
  /** 머리말의 status와 본문 */
  status: string; body: string
}) {
  const note = info?.notes.find((n) => n.kind === 'paper' && n.id === id)
  const history = useNoteHistory()
  useInfoToolsOwner({ history: true, edit: false })
  const file = paperNoteFile(id)
  const last = useLastChange(`${id}|${note?.hash ?? ''}`, () => fileLastChange(LIBRARY_RID, file))
  const paper = usePapers().data?.papers.find((p) => p.key === id)
  const { tree } = useSubjects()
  const subjects = tree?.enabled ? (paper?.subjects ?? []).filter((s) => tree.items.some((x) => x.id === s)) : []
  const links = { ...useWikiLinks(rid, body, info), back: [], projects: usesByProject(info?.usedBy[`paper:${id}`] ?? []) }
  const summary = firstParagraph(body)
  const name = [shortAuthors(note?.authors), note?.year].filter(Boolean).join(' ') || id
  const doc = history.on ? <NoteHistorySide key={id} rid={LIBRARY_RID} file={file} /> : (
    <div className="note-info" data-ui="노트 정보">
      <BasicInfo
        kind={t('문헌노트', 'Literature note')}
        // 확인 표시는 노트 머리줄의 단추로 한다: 정보 칸에는 연필이 없다
        state={<ReviewState review={status === 'reviewed' ? 'ok' : 'none'} locked={false} busy={false} onReview={() => {}} onLock={() => {}} />}
        summary={summary && <div title={t('본문 첫 문단입니다', 'The first paragraph of the note')}><DescriptionText text={summary} /></div>}
        file={<code title={`shared-library/${file}`}>{id}.md</code>}
        changed={changedLink(last)}
      />
      <InfoFacts label={t('문헌노트', 'Literature note')} ui="문헌노트 절" rows={[
        ['논문', t('논문', 'Paper'), <TextButton key="paper" className="in-text" data-ui="문헌노트의 논문 열기" title={t('논문 라이브러리에서 열기', 'Open in the paper library')} onClick={() => go({ page: 'shelf', open: id })}>{name}</TextButton>],
        ['분류', t('분류', 'Subject'), tree && subjects.length > 0 && <SubjectNames tree={tree} value={subjects} />],
      ]} />
    </div>
  )
  return <InfoViews links={linkPaneCount(links)} info={doc} linksBody={<LinkPane rid={rid} {...links} />} />
}
