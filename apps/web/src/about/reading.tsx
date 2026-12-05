import { mdSection } from './md'
import type { AboutPart } from './types'

const referenceMaterials = mdSection('reading/reference-materials')
const paperLibrary = mdSection('reading/paper-library')
const readingPapers = mdSection('reading/reading-papers')
const figureLibrary = mdSection('reading/figure-library')
const askingWhileReading = mdSection('reading/asking-while-reading')

// 소개 › 참고 자료와 논문 읽기 (#/about/reading). 한국어(ko)와 영어(en)는 같은 모양으로 함께 고친다. 절은 같은 이름 폴더에 절마다 파일 하나다.

export const ko: AboutPart = {
  id: 'reading', title: '참고 자료와 논문 읽기',
  sub: '앱은 참고 자료, 논문, 그림을 보관합니다. 사용자는 읽으면서 코멘트와 질문을 남깁니다.',
  sections: [referenceMaterials.ko, paperLibrary.ko, readingPapers.ko, figureLibrary.ko, askingWhileReading.ko],
  left: ['사용자는 아직 코멘트를 노트로 끌어오지 못합니다.', '앱은 아직 Zotero와 연결하지 못합니다.'],
}

export const en: AboutPart = {
  id: 'reading', title: 'Reference materials and reading papers',
  sub: 'The app keeps reference materials, papers and figures. You leave comments and questions while you read.',
  sections: [referenceMaterials.en, paperLibrary.en, readingPapers.en, figureLibrary.en, askingWhileReading.en],
  left: ['You cannot pull comments into notes yet.', 'The app cannot connect to Zotero yet.'],
}
