import * as agentsTheRepositoryIsInCharge from './agents/the-repository-is-in-charge'
import * as agentsKeepingRealResearchSafe from './agents/keeping-real-research-safe'
import * as rulesRegistry from './rules/registry'
import * as rulesReview from './rules/review'
import { mdSection } from './md'
import type { AboutPart } from './types'

const agentsCommandSandbox = mdSection('agents/command-sandbox')
const agentsTrustNarrowing = mdSection('agents/trust-narrowing')
const agentsCentralRules = mdSection('agents/central-rules')
const buildingTechStack = mdSection('building/tech-stack')
const buildingManagement = mdSection('building/management')

// 소개 V2 › 약속 (#/about/promises, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.

export const ko: AboutPart = {
  id: 'promises', title: '안전과 운영',
  sub: '기능을 넘어 앱 전체가 지키는 안전과 운영의 원칙입니다.',
  sections: [agentsTheRepositoryIsInCharge.ko, agentsKeepingRealResearchSafe.ko, agentsCommandSandbox.ko, agentsTrustNarrowing.ko, agentsCentralRules.ko, buildingTechStack.ko, buildingManagement.ko, rulesRegistry.ko, rulesReview.ko],
}

export const en: AboutPart = {
  id: 'promises', title: 'Safety and operations',
  sub: 'Safety and operation principles the whole app keeps, beyond any one feature.',
  sections: [agentsTheRepositoryIsInCharge.en, agentsKeepingRealResearchSafe.en, agentsCommandSandbox.en, agentsTrustNarrowing.en, agentsCentralRules.en, buildingTechStack.en, buildingManagement.en, rulesRegistry.en, rulesReview.en],
}
