import { mdSection } from './md'
import type { AboutPart } from './types'

const projectScreenLayout = mdSection('project/screen-layout')
const projectOverview = mdSection('project/overview')
const projectProjectInfo = mdSection('project/project-info')
const notesManuscriptScreen = mdSection('notes/manuscript-screen')
const notesTopicScreen = mdSection('notes/topic-screen')
const notesNoteScreen = mdSection('notes/note-screen')
const notesMap = mdSection('notes/map')
const projectOutputs = mdSection('project/outputs')

// 소개 V2 › 프로젝트 기능 (#/about/f-project, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.

export const ko: AboutPart = {
  id: 'f-project', title: '프로젝트 기능',
  sub: '「프로젝트」에 속한 기능입니다. 구성요소: 현황판 · 프로젝트 정보 · 주제 · 노트 · 원고 · 작업물.',
  sections: [projectScreenLayout.ko, projectOverview.ko, projectProjectInfo.ko, notesManuscriptScreen.ko, notesTopicScreen.ko, notesNoteScreen.ko, notesMap.ko, projectOutputs.ko],
  left: ['노트 편집기에는 아직 \\ref 자동완성과 그림 끌어다 넣기가 없습니다. [@ 인용 찾기는 있습니다.'],
}

export const en: AboutPart = {
  id: 'f-project', title: 'Project features',
  sub: 'Features that belong to Project. Components: Dashboard · Project info · Topics · Notes · Manuscript · Outputs.',
  sections: [projectScreenLayout.en, projectOverview.en, projectProjectInfo.en, notesManuscriptScreen.en, notesTopicScreen.en, notesNoteScreen.en, notesMap.en, projectOutputs.en],
  left: ['The note editor does not have \\ref autocomplete or dragging in figures yet. It has [@ citation search.'],
}
