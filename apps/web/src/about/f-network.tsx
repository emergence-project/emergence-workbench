import * as networkPeople from './network/people'
import * as networkPersonPage from './network/person-page'
import * as networkAuthorDetails from './network/author-details'

import type { AboutPart } from './types'

// 소개 V2 › 네트워크 기능 (#/about/f-network, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.

export const ko: AboutPart = {
  id: 'f-network', title: '네트워크 기능',
  sub: '사람과 저자의 기능입니다.',
  open: [{ label: '네트워킹 열기', to: { page: 'network' } }],
  sections: [networkPeople.ko, networkPersonPage.ko, networkAuthorDetails.ko],
  left: ['공동 연구자들의 arXiv 새 논문 모아 보기는 나중입니다.'],
}

export const en: AboutPart = {
  id: 'f-network', title: 'Network features',
  sub: 'Features for people and authors.',
  open: [{ label: 'Open Networking', to: { page: 'network' } }],
  sections: [networkPeople.en, networkPersonPage.en, networkAuthorDetails.en],
  left: ['Collecting new arXiv papers by the people you research with comes later.'],
}
