import { mdSection } from './md'
import type { AboutPart } from './types'

const buildingCoreAndExtensions = mdSection('building/core-and-extensions')
const layoutFeedback = mdSection('layout/feedback')
const extFlow = mdSection('ext/flow')
const extProposals = mdSection('ext/proposals')
const extVerification = mdSection('ext/verification')
const extStudy = mdSection('ext/study')
const extGroupRoom = mdSection('ext/group-room')

// 소개 V2 › 확장 (#/about/extensions, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.

export const ko: AboutPart = {
  id: 'extensions', title: '확장',
  sub: '꺼도 앱이 도는 것입니다. 단계(본체 · 기본 확장 · 선택 확장)와, 확장마다 붙는 자리와 끄면 달라지는 것입니다.',
  sections: [buildingCoreAndExtensions.ko, layoutFeedback.ko, extFlow.ko, extProposals.ko, extVerification.ko, extStudy.ko, extGroupRoom.ko],
}

export const en: AboutPart = {
  id: 'extensions', title: 'Extensions',
  sub: 'What the app runs without. The tiers (core, default extension, optional extension), and for each extension where it attaches and what changes when it is off.',
  sections: [buildingCoreAndExtensions.en, layoutFeedback.en, extFlow.en, extProposals.en, extVerification.en, extStudy.en, extGroupRoom.en],
}
