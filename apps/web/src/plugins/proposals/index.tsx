/**
 * 에이전트 제안 플러그인의 화면 쪽 (12/2 사용자 결정). 피드백 화면의 「에이전트 제안」 갈래(Proposals.tsx)를 낸다.
 * 피드백 화면(FeedbackPage.tsx)만 이 파일을 부른다: 꺼져 있으면 갈래 단추가 없다
 */
import { PROPOSALS_MANIFEST } from '@rw/core/plugins/proposals'
import type { WebPlugin } from '..'

export const proposalsWeb: WebPlugin = { manifest: PROPOSALS_MANIFEST }

export { ProposalsPage, raisedCount, useProposals } from './Proposals'
