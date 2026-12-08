/**
 * 에이전트 제안 플러그인의 화면 쪽 (12/2 사용자 결정). 피드백 화면의 「에이전트 제안」 갈래(Proposals.tsx)를 낸다.
 * 본체(피드백 화면 · 알림 종)는 이 파일을 직접 부르지 않고 등록부(plugins/index.tsx)의 usePluginFeedbackBranch로 부른다: 꺼져 있으면 갈래 단추가 없다
 */
import { PROPOSALS_MANIFEST } from '@rw/core/plugins/proposals'
import type { WebPlugin } from '..'
import { ProposalsPage, raisedCount, useProposals } from './Proposals'

/** 검수가 올려 사용자가 받거나 거절할 제안의 수 */
function useRaisedProposals(enabled: boolean): number {
  return raisedCount(useProposals(enabled).data)
}

export const proposalsWeb: WebPlugin = { manifest: PROPOSALS_MANIFEST, feedbackBranch: { useRaised: useRaisedProposals, Page: ProposalsPage } }
