import type { LibraryInfo } from './api'
import { ConceptNoteView } from './ConceptNotes'
import { LibraryNote } from './Library'
import { MissingConcept } from './MissingConcept'
import { t } from './i18n'
import { EmptyBox } from './parts/Empty'

const FILE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

/**
 * 프로젝트 안의 개념노트 탭 (App.tsx renderTab). Markdown 개념노트는 읽기 화면(2026-10-04 재설계), 옛 LaTeX 노트는 예전 편집기.
 * 프로젝트 안에서는 메모·연결이 늘 앱의 맥락 칸에 있다: 맥락 칸을 끄면 숨는다 (10/4 19:17 "끄면 하단으로 가").
 * 없는 이름의 [[링크]]는 그 이름으로 탭이 열린다: 「아직 없는 노트」 화면 (11/30 결정 2 B). 다른 이름 · 방금 만든 노트면 그 노트를 그린다.
 */
export function ProjectConceptTab({ id, library, rid, project, tocOwner, onChanged, onSaved }: {
  id: string; library: LibraryInfo | null; rid: string; project: string; tocOwner: string | null; onChanged(): void; onSaved(msg: string): void
}) {
  const format = (x: string) => library?.notes.find((n) => n.kind === 'concept' && n.id === x)?.format
  const note = (x: string) => format(x) === 'md' || (library && format(x) === undefined)
    ? <ConceptNoteView key={`md/${x}`} id={x} info={library} rid={rid} project={project} side="external" tocOwner={tocOwner} onChanged={onChanged} onSaved={onSaved} />
    : <LibraryNote key={`concept/${x}`} kind="concept" id={x} info={library} rid={rid} project={project} onChanged={onChanged} onSaved={onSaved} />
  if (library && !library.notes.some((n) => n.kind === 'concept' && n.id === id)) return <MissingConcept key={`missing/${id}`} name={id} info={library} rid={rid} onChanged={onChanged} renderNote={note} />
  // 파일 id가 될 수 없는 이름(빈칸 등)은 라이브러리 목록을 받을 때까지 기다린다: 예전 편집기가 그 이름으로 읽다 400을 내지 않게
  if (!library && !FILE_ID.test(id)) return <div className="ws-doc"><section className="pane"><EmptyBox center>{t('읽는 중…', 'Loading…')}</EmptyBox></section></div>
  return note(id)
}
