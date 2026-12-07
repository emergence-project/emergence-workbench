import { mdSection } from './md'
import type { AboutPart } from './types'

const projectScreenLayout = mdSection('project/screen-layout')
const projectSync = mdSection('project/sync')
const projectOverview = mdSection('project/overview')
const projectToCheck = mdSection('project/to-check')
const projectProjectInfo = mdSection('project/project-info')
const projectStatus = mdSection('project/status')
const projectChanges = mdSection('project/changes')
const projectRules = mdSection('project/rules')
const notesTopicScreen = mdSection('notes/topic-screen')
const notesNoteScreen = mdSection('notes/note-screen')
const notesNoteStatus = mdSection('notes/note-status')
const notesNoteInfo = mdSection('notes/note-info')
const notesNoteHistory = mdSection('notes/note-history')
const notesNoteRecords = mdSection('notes/note-records')
const notesNoteEditReview = mdSection('notes/note-edit-review')
const notesCompile = mdSection('notes/compile')
const notesPdfRecords = mdSection('notes/pdf-records')
const notesMap = mdSection('notes/map')
const notesManuscriptScreen = mdSection('notes/manuscript-screen')
const projectOutputs = mdSection('project/outputs')
const projectOutputsToLibrary = mdSection('project/outputs-to-library')
const projectFiles = mdSection('project/files')

// 소개 V2 › 프로젝트 기능 (#/about/f-project, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.
// 절 차례는 정의 카드 layout/project의 구성요소 차례다 (화면의 짜임은 맨 앞, 나중에 따로 지운다).

export const ko: AboutPart = {
  id: 'f-project', title: '프로젝트 기능',
  sub: '「프로젝트」에 속한 기능입니다. 구성요소: 저장소 · 현황판 · 프로젝트 정보 · 주제 · 노트 · 진술 · 원고 · 참고 자료 · 작업물 · 파일.',
  sections: [projectScreenLayout.ko, projectSync.ko, projectOverview.ko, projectToCheck.ko, projectProjectInfo.ko, projectStatus.ko, projectChanges.ko, projectRules.ko, notesTopicScreen.ko, notesNoteScreen.ko, notesNoteStatus.ko, notesNoteInfo.ko, notesNoteHistory.ko, notesNoteRecords.ko, notesNoteEditReview.ko, notesCompile.ko, notesPdfRecords.ko, notesMap.ko, notesManuscriptScreen.ko, projectOutputs.ko, projectOutputsToLibrary.ko, projectFiles.ko],
  left: ['노트 편집기에는 아직 \\ref 자동완성과 그림 끌어다 넣기가 없습니다. [@ 인용 찾기는 있습니다.'],
}

export const en: AboutPart = {
  id: 'f-project', title: 'Project features',
  sub: 'Features that belong to Projects. Components: Repository · Dashboard · Project info · Topic · Note · Statement · Manuscript · Reference materials · Outputs · Files.',
  sections: [projectScreenLayout.en, projectSync.en, projectOverview.en, projectToCheck.en, projectProjectInfo.en, projectStatus.en, projectChanges.en, projectRules.en, notesTopicScreen.en, notesNoteScreen.en, notesNoteStatus.en, notesNoteInfo.en, notesNoteHistory.en, notesNoteRecords.en, notesNoteEditReview.en, notesCompile.en, notesPdfRecords.en, notesMap.en, notesManuscriptScreen.en, projectOutputs.en, projectOutputsToLibrary.en, projectFiles.en],
  left: ['The note editor does not have \\ref autocomplete or dragging in figures yet. It has [@ citation search.'],
}
