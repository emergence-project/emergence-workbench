import { enc, json, req, send } from './http'
import type { FileSaved } from '@rw/core/contract/history'
import type { ConceptCreated } from '@rw/core/contract/library'
import type { TrashedNote, TrashList } from '@rw/core/contract/research'
import type { NewStudyBookBody, NewStudyNoteBody, SaveStudyBookBody, StudyBook, StudyBooks, StudyCheckBody, StudyCopySeenBody, StudyCreated, StudyStateBody } from '@rw/core/contract/study'
import type { DocOk } from '@rw/core/contract/docs'
import type { AddStudyProblemsBody, SaveStudyProblemBody, StudyProblems, StudySet, StudyTryBody } from '@rw/core/contract/studyProblems'
import type { StudyTalk, StudyTalkBody, StudyTalks } from '@rw/core/contract/studyCard'
export type { StudyAbout, StudyRef, StudyBook, StudyBookRow, StudyChapter, StudyConcept, StudyKind, StudyRead, StudyState, StudyTodo } from '@rw/core/contract/study'
export { STUDY_STATES } from '@rw/core'
/** 공부 주제 (라이브러리 study/<id>.yaml, 11/10) */
export const studyApi = {
  list: () => req('/api/library/study').then((r) => json<StudyBooks>(r)),
  get: (id: string) => req(`/api/library/study/${enc(id)}`).then((r) => json<StudyBook>(r)),
  /** 저장본이 언제 · 누가 · 어느 커밋과 브랜치의 것인지 (병합 편집기) */
  saved: (id: string) => req(`/api/library/study/${enc(id)}/saved`).then((r) => json<FileSaved>(r)),
  create: (body: NewStudyBookBody) => req('/api/library/study', send('POST', body)).then((r) => json<StudyCreated>(r)),
  /** 장에 적어 둔 노트를 공부 노트로 만든다 (명세 175) */
  makeNote: (id: string, concept: string) => req(`/api/library/study/${enc(id)}/note`, send('POST', { concept } satisfies NewStudyNoteBody)).then((r) => json<ConceptCreated>(r)),
  /** 장에 적힌 개념노트를 고칠 사본 (명세 175). 이미 있으면 그것을 준다 */
  copyNote: (id: string, concept: string) => req(`/api/library/study/${enc(id)}/copy`, send('POST', { concept } satisfies NewStudyNoteBody)).then((r) => json<ConceptCreated>(r)),
  copySeen: (body: StudyCopySeenBody) => req('/api/library/study-copy/seen', send('POST', body)).then((r) => json<DocOk>(r)),
  /** 장에 파일을 올린다: 파일은 주제가 가진다. title = 보고 있던 장의 제목 (그새 목차가 바뀌었으면 서버가 거절한다) */
  upload: (id: string, chapter: number, title: string, file: File) => req(`/api/library/study/${enc(id)}/files?name=${enc(file.name)}&chapter=${chapter}&title=${enc(title)}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: file }).then((r) => json<StudyBook>(r)),
  save: (id: string, body: SaveStudyBookBody) => req(`/api/library/study/${enc(id)}`, send('PUT', body)).then((r) => json<StudyBook>(r)),
  check: (id: string, body: StudyCheckBody) => req(`/api/library/study/${enc(id)}/check`, send('POST', body)).then((r) => json<StudyBook>(r)),
  state: (id: string, body: StudyStateBody) => req(`/api/library/study/${enc(id)}/state`, send('POST', body)).then((r) => json<StudyBook>(r)),
  archive: (id: string, archived: boolean) => req(`/api/library/study/${enc(id)}/archive`, send('POST', { archived })).then((r) => json<StudyBook>(r)),
  /** 삭제: 휴지통에 15일 */
  trash: (id: string) => req(`/api/library/study/${enc(id)}`, { method: 'DELETE' }).then((r) => json<TrashedNote>(r)),
  trashed: () => req('/api/library/study-trash').then((r) => json<TrashList>(r)),
  restore: (trash: string) => req(`/api/library/study-trash/${enc(trash)}/restore`, send('POST', {})).then((r) => json<StudyCreated>(r)),
  /** 문제와 복습 (명세 181 PR 4) */
  problems: (id: string) => req(`/api/library/study/${enc(id)}/problems`).then((r) => json<StudyProblems>(r)),
  addProblems: (id: string, body: AddStudyProblemsBody) => req(`/api/library/study/${enc(id)}/problems`, send('POST', body)).then((r) => json<{ set: StudySet; added: number; problems: StudyProblems }>(r)),
  saveProblem: (id: string, problem: string, body: SaveStudyProblemBody) => req(`/api/library/study/${enc(id)}/problems/${enc(problem)}`, send('PUT', body)).then((r) => json<StudyProblems>(r)),
  dropProblem: (id: string, problem: string) => req(`/api/library/study/${enc(id)}/problems/${enc(problem)}`, { method: 'DELETE' }).then((r) => json<StudyProblems>(r)),
  renameSet: (id: string, set: string, title: string) => req(`/api/library/study/${enc(id)}/sets/${enc(set)}`, send('PUT', { title })).then((r) => json<StudyProblems>(r)),
  dropSet: (id: string, set: string) => req(`/api/library/study/${enc(id)}/sets/${enc(set)}`, { method: 'DELETE' }).then((r) => json<StudyProblems>(r)),
  tried: (id: string, body: StudyTryBody) => req(`/api/library/study/${enc(id)}/try`, send('POST', body)).then((r) => json<{ next: string; problems: StudyProblems }>(r)),
  /** 에이전트와 정하거나 조율하는 중인 것 (명세 181 PR 2) */
  talks: () => req('/api/library/study-talks').then((r) => json<StudyTalks>(r)),
  talk: (body: StudyTalkBody) => req('/api/library/study-talks', send('POST', body)).then((r) => json<StudyTalk>(r)),
  quit: (chat: string) => req(`/api/library/study-talks/${enc(chat)}`, { method: 'DELETE' }).then((r) => json<StudyTalks>(r)),
}
