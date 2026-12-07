import { mdSection } from './md'
import type { AboutPart } from './types'

const networkPeople = mdSection('network/people')
const networkPersonPage = mdSection('network/person-page')
const networkNewPapers = mdSection('network/new-papers')
const networkAuthorDetails = mdSection('network/author-details')

// 소개 V2 › 네트워크 기능 (#/about/f-network, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.

export const ko: AboutPart = {
  id: 'f-network', title: '네트워크 기능',
  sub: '「네트워크」에 속한 기능입니다. 구성요소: 사람 · 사람 페이지 · 내 저자 정보.',
  open: [{ label: '네트워킹 열기', to: { page: 'network' } }],
  sections: [networkPeople.ko, networkPersonPage.ko, networkNewPapers.ko, networkAuthorDetails.ko],
  left: ['공동 연구자들의 arXiv 새 논문 모아 보기는 나중입니다.'],
}

export const en: AboutPart = {
  id: 'f-network', title: 'Network features',
  sub: 'Features that belong to Network. Components: People · Person page · Your author details.',
  open: [{ label: 'Open Networking', to: { page: 'network' } }],
  sections: [networkPeople.en, networkPersonPage.en, networkNewPapers.en, networkAuthorDetails.en],
  left: ['Collecting new arXiv papers by the people the user researches with comes later.'],
}
