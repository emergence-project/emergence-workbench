import { mdSection } from './md'
import type { AboutPart } from './types'

const knowledgeWhereTheyLive = mdSection('knowledge/where-they-live')
const knowledgeOrganizingRules = mdSection('knowledge/organizing-rules')
const knowledgeNewConcept = mdSection('knowledge/new-concept')
const knowledgeFinding = mdSection('knowledge/finding')
const knowledgeCheck = mdSection('knowledge/check')
const knowledgeReview = mdSection('knowledge/review')
const knowledgeReadingAndEditing = mdSection('knowledge/reading-and-editing')
const knowledgeSuggestions = mdSection('knowledge/suggestions')
const knowledgeRecords = mdSection('knowledge/records')
const knowledgeMissingNotes = mdSection('knowledge/missing-notes')
const knowledgeMap = mdSection('knowledge/map')
const readingPaperLibrary = mdSection('reading/paper-library')
const readingPaperSearch = mdSection('reading/paper-search')
const readingPaperRecommend = mdSection('reading/paper-recommend')
const readingReadingPapers = mdSection('reading/reading-papers')
const readingPaperRecords = mdSection('reading/paper-records')
const readingPdfFolders = mdSection('reading/pdf-folders')
const readingAskingWhileReading = mdSection('reading/asking-while-reading')
const readingReferenceMaterials = mdSection('reading/reference-materials')
const readingFigureLibrary = mdSection('reading/figure-library')
const knowledgeSubjects = mdSection('knowledge/subjects')

// 소개 V2 › 라이브러리 기능 (#/about/f-library, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.

export const ko: AboutPart = {
  id: 'f-library', title: '라이브러리 기능',
  sub: '「라이브러리」에 속한 기능입니다. 구성요소: 지식 · 논문 · 작업물 · 분류.',
  open: [{ label: '지식 열기', to: { page: 'library' } }, { label: '지식 지도 열기', to: { page: 'kmap' } }],
  sections: [knowledgeWhereTheyLive.ko, knowledgeOrganizingRules.ko, knowledgeNewConcept.ko, knowledgeFinding.ko, knowledgeCheck.ko, knowledgeReview.ko, knowledgeReadingAndEditing.ko, knowledgeSuggestions.ko, knowledgeRecords.ko, knowledgeMissingNotes.ko, knowledgeMap.ko, readingPaperLibrary.ko, readingPaperSearch.ko, readingPaperRecommend.ko, readingReadingPapers.ko, readingPaperRecords.ko, readingPdfFolders.ko, readingAskingWhileReading.ko, readingReferenceMaterials.ko, readingFigureLibrary.ko, knowledgeSubjects.ko],
  left: ['교과서·강의 장별 노트(48개)와 논문 노트는 나중에 옮깁니다.', '개념노트 그림(tikz, 양자 회로)과 손그림 붙이기, LaTeX 내보내기는 개념노트 작업의 다음 단계입니다.', '라이브러리를 여럿이 함께 쓰게 되면 메모마다 작성자 · 공개 범위 칸을 둡니다. 모두가 볼 기록(고칠 곳 · 열린 질문)은 라이브러리 메모에, 사용자만 볼 메모 · 할 일은 개인 저장소에 개념 ID로 두고 앱이 함께 보여 줍니다.', '사용자는 아직 코멘트를 노트로 끌어오지 못합니다.', '앱은 아직 Zotero와 연결하지 못합니다.'],
}

export const en: AboutPart = {
  id: 'f-library', title: 'Library features',
  sub: 'Features that belong to Library. Components: Knowledge · Papers · Outputs · Subjects.',
  open: [{ label: 'Open Knowledge', to: { page: 'library' } }, { label: 'Open knowledge map', to: { page: 'kmap' } }],
  sections: [knowledgeWhereTheyLive.en, knowledgeOrganizingRules.en, knowledgeNewConcept.en, knowledgeFinding.en, knowledgeCheck.en, knowledgeReview.en, knowledgeReadingAndEditing.en, knowledgeSuggestions.en, knowledgeRecords.en, knowledgeMissingNotes.en, knowledgeMap.en, readingPaperLibrary.en, readingPaperSearch.en, readingPaperRecommend.en, readingReadingPapers.en, readingPaperRecords.en, readingPdfFolders.en, readingAskingWhileReading.en, readingReferenceMaterials.en, readingFigureLibrary.en, knowledgeSubjects.en],
  left: ['Chapter notes for textbooks and lectures (48) and paper notes will be moved later.', 'Figures in concept notes (tikz, quantum circuits), attaching hand drawings, and LaTeX export are the next step for concept notes.', 'When several people share a library, each memo gets an author and visibility field. Records for every reader (corrections, open questions) stay in the library memo; personal memos and to-dos go in the user\'s personal repository under the concept ID, and the app shows both together.', 'The user cannot pull comments into notes yet.', 'The app cannot connect to Zotero yet.'],
}
