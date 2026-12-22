import { mdSection } from './md'
import type { AboutPart } from './types'

const feedbackLeavingFeedback = mdSection('feedback/leaving-feedback')
const feedbackSendToMaintainer = mdSection('feedback/send-to-maintainer')
const feedbackFromChat = mdSection('feedback/from-chat')
const feedbackOverview = mdSection('feedback/overview')
const feedbackWorkSpec = mdSection('feedback/work-spec')
const feedbackAnswers = mdSection('feedback/answers')
const feedbackHandlingAndShipping = mdSection('feedback/handling-and-shipping')
const feedbackAutoHandling = mdSection('feedback/auto-handling')
const feedbackOutsideAgents = mdSection('feedback/outside-agents')
const feedbackAboutReview = mdSection('feedback/about-review')
const projectFlow = mdSection('project/flow')
const projectFlowPastWork = mdSection('project/flow-past-work')
const projectFlowExceptions = mdSection('project/flow-exceptions')
const projectVerification = mdSection('project/verification')
const feedbackProposals = mdSection('feedback/proposals')
const knowledgeStudy = mdSection('knowledge/study')
const agentsGroupRoom = mdSection('agents/group-room')
const agentsDebate = mdSection('agents/debate')
const researchExperiments = mdSection('research/experiments')

// 소개 V2 › 확장 기능 (#/about/f-ext, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.
// 절은 확장 쪽(extensions)의 확장 차례(피드백 · 흐름 · 에이전트 제안 · 공부 · 단체방 · 토론)로 두고, 확장에 속하지 않는 실험과 판정은 맨 끝에 둔다.

export const ko: AboutPart = {
  id: 'f-ext', title: '확장 기능',
  sub: '확장에 속한 기능입니다. 확장: 피드백 · 흐름 · 에이전트 제안 · 기계 검증 · 공부 · 단체방 · 토론.',
  open: [{ label: '피드백 모아 보기 열기', to: { page: 'feedback' } }],
  sections: [feedbackLeavingFeedback.ko, feedbackSendToMaintainer.ko, feedbackFromChat.ko, feedbackOverview.ko, feedbackWorkSpec.ko, feedbackAnswers.ko, feedbackHandlingAndShipping.ko, feedbackAutoHandling.ko, feedbackOutsideAgents.ko, feedbackAboutReview.ko, projectFlow.ko, projectFlowPastWork.ko, projectFlowExceptions.ko, feedbackProposals.ko, projectVerification.ko, knowledgeStudy.ko, agentsGroupRoom.ko, agentsDebate.ko, researchExperiments.ko],
}

export const en: AboutPart = {
  id: 'f-ext', title: 'Extension features',
  sub: 'Features that belong to extensions. Extensions: Feedback · Flow · Agent proposals · Machine verification · Study · Group room and debate.',
  open: [{ label: 'Open feedback overview', to: { page: 'feedback' } }],
  sections: [feedbackLeavingFeedback.en, feedbackSendToMaintainer.en, feedbackFromChat.en, feedbackOverview.en, feedbackWorkSpec.en, feedbackAnswers.en, feedbackHandlingAndShipping.en, feedbackAutoHandling.en, feedbackOutsideAgents.en, feedbackAboutReview.en, projectFlow.en, projectFlowPastWork.en, projectFlowExceptions.en, feedbackProposals.en, projectVerification.en, knowledgeStudy.en, agentsGroupRoom.en, agentsDebate.en, researchExperiments.en],
}
