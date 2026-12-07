import { mdSection } from './md'
import type { AboutPart } from './types'

const notesWritingKinds = mdSection('notes/writing-kinds')
const notesEditor = mdSection('notes/editor')
const notesNumbering = mdSection('notes/numbering')
const notesExport = mdSection('notes/export')
const notesClaimNotes = mdSection('notes/claim-notes')
const notesStatements = mdSection('notes/statements')
const notesCitations = mdSection('notes/citations')
const notesCitedPapers = mdSection('notes/cited-papers')
const projectWorkAndRecords = mdSection('project/work-and-records')
const projectRecordInput = mdSection('project/record-input')
const projectRecordCards = mdSection('project/record-cards')
const projectRecordAgents = mdSection('project/record-agents')
const projectInstructions = mdSection('project/instructions')
const projectRecordStorage = mdSection('project/record-storage')
const projectEdits = mdSection('project/edits')
const projectSuggestions = mdSection('project/suggestions')
const commonPanes = mdSection('common/panes')
const commonSearch = mdSection('common/search')
const commonNotices = mdSection('common/notices')

// 소개 V2 › 공통 요소 기능 (#/about/f-common, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.
// 차례는 정의 카드 layout/common의 구성요소 차례: 글 → 기록 → 수정 검토 → 탭과 패널 → 검색 → 알림 (오른쪽 면은 아직 기능 카드가 없다)

const sections = [
  notesWritingKinds, notesEditor, notesNumbering, notesExport, notesClaimNotes, notesStatements, notesCitations, notesCitedPapers,
  projectWorkAndRecords, projectRecordInput, projectRecordCards, projectRecordAgents, projectInstructions, projectRecordStorage,
  projectEdits, projectSuggestions,
  commonPanes, commonSearch, commonNotices,
]

export const ko: AboutPart = {
  id: 'f-common', title: '공통 요소 기능',
  sub: '「공통 요소」에 속한 기능입니다. 구성요소: 글 · 기록 · 수정 검토 · 오른쪽 면 · 탭과 패널 · 검색 · 알림.',
  sections: sections.map((s) => s.ko),
}

export const en: AboutPart = {
  id: 'f-common', title: 'Shared-part features',
  sub: 'Features that belong to Shared elements. Components: Writing · Records · Edit review · Right panels · Tabs and panes · Search · Notices.',
  sections: sections.map((s) => s.en),
}
