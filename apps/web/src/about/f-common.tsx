import { mdSection } from './md'
import type { AboutPart } from './types'

const notesWritingKinds = mdSection('notes/writing-kinds')
const notesClaimNotes = mdSection('notes/claim-notes')
const notesCitations = mdSection('notes/citations')
const projectWorkAndRecords = mdSection('project/work-and-records')
const projectEdits = mdSection('project/edits')

// 소개 V2 › 공통 요소 기능 (#/about/f-common, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.

export const ko: AboutPart = {
  id: 'f-common', title: '공통 요소 기능',
  sub: '「공통 요소」에 속한 기능입니다. 구성요소: 글 · 기록 · 오른쪽 면 · 검색 · 알림.',
  sections: [notesWritingKinds.ko, notesClaimNotes.ko, notesCitations.ko, projectWorkAndRecords.ko, projectEdits.ko],
}

export const en: AboutPart = {
  id: 'f-common', title: 'Shared-part features',
  sub: 'Features that belong to Shared elements. Components: Writing · Records · Right panels · Search · Notices.',
  sections: [notesWritingKinds.en, notesClaimNotes.en, notesCitations.en, projectWorkAndRecords.en, projectEdits.en],
}
