import { enc, json, req, send } from './http'
import type { ConceptCreated } from '@rw/core/contract/library'
import type { TrashedNote, TrashList } from '@rw/core/contract/research'
import type { NewStudyBookBody, NewStudyNoteBody, SaveStudyBookBody, StudyBook, StudyBooks, StudyCheckBody, StudyCreated, StudyStateBody } from '@rw/core/contract/study'
import type { StudyTalk, StudyTalkBody, StudyTalks } from '@rw/core/contract/studyCard'
export type { StudyAbout, StudyRef, StudyBook, StudyBookRow, StudyChapter, StudyConcept, StudyKind, StudyRead, StudyState, StudyTodo } from '@rw/core/contract/study'
export { STUDY_STATES } from '@rw/core'
/** 공부 주제 (라이브러리 study/<id>.yaml, 11/10) */
export const studyApi = {
  list: () => req('/api/library/study').then((r) => json<StudyBooks>(r)),
  get: (id: string) => req(`/api/library/study/${enc(id)}`).then((r) => json<StudyBook>(r)),
  create: (body: NewStudyBookBody) => req('/api/library/study', send('POST', body)).then((r) => json<StudyCreated>(r)),
  /** 장에 적어 둔 노트를 공부 노트로 만든다 (명세 175) */
  makeNote: (id: string, concept: string) => req(`/api/library/study/${enc(id)}/note`, send('POST', { concept } satisfies NewStudyNoteBody)).then((r) => json<ConceptCreated>(r)),
  save: (id: string, body: SaveStudyBookBody) => req(`/api/library/study/${enc(id)}`, send('PUT', body)).then((r) => json<StudyBook>(r)),
  check: (id: string, body: StudyCheckBody) => req(`/api/library/study/${enc(id)}/check`, send('POST', body)).then((r) => json<StudyBook>(r)),
  state: (id: string, body: StudyStateBody) => req(`/api/library/study/${enc(id)}/state`, send('POST', body)).then((r) => json<StudyBook>(r)),
  archive: (id: string, archived: boolean) => req(`/api/library/study/${enc(id)}/archive`, send('POST', { archived })).then((r) => json<StudyBook>(r)),
  /** 삭제: 휴지통에 15일 */
  trash: (id: string) => req(`/api/library/study/${enc(id)}`, { method: 'DELETE' }).then((r) => json<TrashedNote>(r)),
  trashed: () => req('/api/library/study-trash').then((r) => json<TrashList>(r)),
  restore: (trash: string) => req(`/api/library/study-trash/${enc(trash)}/restore`, send('POST', {})).then((r) => json<StudyCreated>(r)),
  /** 에이전트와 정하거나 조율하는 중인 것 (명세 181 PR 2) */
  talks: () => req('/api/library/study-talks').then((r) => json<StudyTalks>(r)),
  talk: (body: StudyTalkBody) => req('/api/library/study-talks', send('POST', body)).then((r) => json<StudyTalk>(r)),
  quit: (chat: string) => req(`/api/library/study-talks/${enc(chat)}`, { method: 'DELETE' }).then((r) => json<StudyTalks>(r)),
}
