import { mdSection } from './md'
import type { AboutPart } from './types'

const writingKinds = mdSection('notes/writing-kinds')
const manuscriptScreen = mdSection('notes/manuscript-screen')
const topicScreen = mdSection('notes/topic-screen')
const noteScreen = mdSection('notes/note-screen')
const claimNotes = mdSection('notes/claim-notes')
const map = mdSection('notes/map')
const citations = mdSection('notes/citations')

// 소개 › 노트 (#/about/notes). 한국어(ko)와 영어(en)는 같은 모양으로 함께 고친다. 절은 같은 이름 폴더에 절마다 파일 하나다.

export const ko: AboutPart = {
  id: 'notes', title: '노트',
  sub: '사용자는 왼쪽 사이드바의 주제와 노트 나무에서 노트를 엽니다. 개념노트와 지식 지도는 레일의 「지식」에 있고, 문헌노트는 레일의 「논문」에 있습니다.',
  sections: [writingKinds.ko, manuscriptScreen.ko, topicScreen.ko, noteScreen.ko, claimNotes.ko, map.ko, citations.ko],
  left: ['노트 편집기에는 아직 \\ref 자동완성과 그림 끌어다 넣기가 없습니다. [@ 인용 찾기는 있습니다.'],
}

export const en: AboutPart = {
  id: 'notes', title: 'Notes',
  sub: 'Open notes from the topic and note tree in the left sidebar. Concept notes and the knowledge map are under "Knowledge" on the rail, and literature notes are under "Papers".',
  sections: [writingKinds.en, manuscriptScreen.en, topicScreen.en, noteScreen.en, claimNotes.en, map.en, citations.en],
  left: ['The note editor does not have \\ref autocomplete or dragging in figures yet. It has [@ citation search.'],
}
