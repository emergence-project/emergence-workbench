import * as researchExperiments from './research/experiments'
import * as feedbackLeavingFeedback from './feedback/leaving-feedback'
import * as feedbackAnswers from './feedback/answers'
import * as feedbackHandlingAndShipping from './feedback/handling-and-shipping'
import * as feedbackOverview from './feedback/overview'
import * as feedbackThisAboutPage from './feedback/this-about-page'
import * as knowledgeStudy from './knowledge/study'
import { mdSection } from './md'
import type { AboutPart } from './types'

const projectFlow = mdSection('project/flow')
const feedbackProposals = mdSection('feedback/proposals')

// 소개 V2 › 확장 기능 (#/about/f-ext, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.

export const ko: AboutPart = {
  id: 'f-ext', title: '확장 기능',
  sub: '확장에 속한 기능입니다. 확장: 흐름 · 피드백 · 에이전트 제안 · 공부.',
  open: [{ label: '피드백 모아 보기 열기', to: { page: 'feedback' } }],
  sections: [projectFlow.ko, researchExperiments.ko, feedbackLeavingFeedback.ko, feedbackAnswers.ko, feedbackHandlingAndShipping.ko, feedbackOverview.ko, feedbackProposals.ko, feedbackThisAboutPage.ko, knowledgeStudy.ko],
}

export const en: AboutPart = {
  id: 'f-ext', title: 'Extension features',
  sub: 'Features that belong to extensions. Extensions: Flows · Feedback · Agent proposals · Study.',
  open: [{ label: 'Open feedback overview', to: { page: 'feedback' } }],
  sections: [projectFlow.en, researchExperiments.en, feedbackLeavingFeedback.en, feedbackAnswers.en, feedbackHandlingAndShipping.en, feedbackOverview.en, feedbackProposals.en, feedbackThisAboutPage.en, knowledgeStudy.en],
}
