import { mdSection } from './md'
import type { AboutPart } from './types'

const homeFirstRun = mdSection('home/first-run')
const homeRegisterAndRemove = mdSection('home/register-and-remove')
const settingsSeveralDevices = mdSection('settings/several-devices')
const buildingPullRequests = mdSection('building/pull-requests')
const buildingGeneratedCommands = mdSection('building/generated-commands')
const feedbackFeedbackRules = mdSection('feedback/feedback-rules')

// 소개 V2 › 절차 (#/about/procedures, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.

export const ko: AboutPart = {
  id: 'procedures', title: '절차',
  sub: '정해진 차례로 하는 일입니다: 시작하기, 기기, PR, 피드백 처리.',
  sections: [homeFirstRun.ko, homeRegisterAndRemove.ko, settingsSeveralDevices.ko, feedbackFeedbackRules.ko, buildingPullRequests.ko, buildingGeneratedCommands.ko],
}

export const en: AboutPart = {
  id: 'procedures', title: 'Procedures',
  sub: 'Things done in a set order: getting started, devices, PRs, handling feedback.',
  sections: [homeFirstRun.en, homeRegisterAndRemove.en, settingsSeveralDevices.en, feedbackFeedbackRules.en, buildingPullRequests.en, buildingGeneratedCommands.en],
}
