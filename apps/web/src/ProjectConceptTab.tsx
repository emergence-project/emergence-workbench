import type { LibraryInfo } from './api'
import { ConceptNoteView } from './ConceptNotes'
import { LibraryNoteEditor } from './Library'
import { MissingConcept } from './MissingConcept'
import { isTexConcept } from './topicOf'
import { t } from './i18n'
import { EmptyBox } from './parts/Empty'

/**
 * 프로젝트 안의 개념노트 탭 (App.tsx renderTab). Markdown 개념노트는 읽기 화면(2026-10-04 재설계), 옛 LaTeX 노트는 예전 편집기.
 * 프로젝트 안에서는 메모·연결이 늘 앱의 맥락 칸에 있다: 맥락 칸을 끄면 숨는다 (10/4 19:17 "끄면 하단으로 가").
 * 없는 이름의 [[링크]]는 그 이름으로 탭이 열린다: 「아직 없는 노트」 화면 (11/30 결정 2 B). 다른 이름 · 방금 만든 노트면 그 노트를 그린다.
 */
export function ProjectConceptTab({ id, library, rid, project, tocOwner, onChanged, onSaved }: {
  id: string; library: LibraryInfo | null; rid: string; project: string; tocOwner: string | null; onChanged(): void; onSaved(msg: string): void
}) {
  const note = (x: string) => isTexConcept(library, x)
    ? <LibraryNoteEditor key={`concept/${x}`} kind="concept" id={x} info={library} rid={rid} project={project} onChanged={onChanged} onSaved={onSaved} />
    : <ConceptNoteView key={`md/${x}`} id={x} info={library} rid={rid} project={project} side="external" tocOwner={tocOwner} onChanged={onChanged} onSaved={onSaved} />
  // 라이브러리 목록을 받아야 어느 편집기인지 안다: 그 전에 예전 편집기를 띄우면 Markdown 노트를 LaTeX로 읽고 컴파일하려 든다
  if (!library) return <div className="ws-doc"><section className="pane"><EmptyBox center>{t('읽는 중…', 'Loading…')}</EmptyBox></section></div>
  if (!library.notes.some((n) => n.kind === 'concept' && n.id === id)) return <MissingConcept key={`missing/${id}`} name={id} info={library} rid={rid} onChanged={onChanged} renderNote={note} />
  return note(id)
}
