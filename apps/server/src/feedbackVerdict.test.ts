import { describe, expect, it } from 'vitest'
import { feedbackVerdictError } from './feedbackVerdict.js'

describe('완료 조건이 남은 반영의 판정 (12/23 피드백)', () => {
  const fixed = (second: { pr?: true; app?: string }) => ({ status: { state: '반영' as const, done_when: [{ text: 'ㄱ', pr: true as const },{ text: 'ㄴ', ...second }] } })
  it('남은 조건이 있으면 승인을 받지 않고, 진행 · 반려는 받는다', () => {
    expect(feedbackVerdictError(fixed({}), '승인', undefined, 'screen')).toContain('2개 가운데 1개')
    expect(feedbackVerdictError(fixed({}), '승인', undefined, 'agent')).toContain('2개 가운데 1개')
    expect(feedbackVerdictError(fixed({}), '진행', undefined, 'screen')).toBeNull()
    expect(feedbackVerdictError(fixed({}), '반려', '다시', 'screen')).toBeNull()
  })
  it('남은 것이 「내가 확인」뿐이면 전체 승인도, 통과한 조건만 승인도 받는다. 에이전트가 할 조건이 남으면 받지 않는다 (12/28)', () => {
    const user = { status: { state: '반영' as const, done_when: [{ text: 'ㄱ', pr: true as const }, { text: 'ㄴ', user: true as const }] } }
    expect(feedbackVerdictError(user, '승인', undefined, 'screen')).toBeNull()
    expect(feedbackVerdictError(user, '승인', undefined, 'screen', true)).toBeNull()
    const both = { status: { state: '반영' as const, done_when: [{ text: 'ㄱ' }, { text: 'ㄴ', user: true as const }] } }
    expect(feedbackVerdictError(both, '승인', undefined, 'screen')).toContain('1개 가운데 1개')
  })
  it('모든 조건이 PR에서 통과했거나 앱에서 확인됐으면 승인을 받는다. 완료 조건이 없는 옛 처리도 받는다', () => {
    expect(feedbackVerdictError(fixed({ pr: true }), '승인', undefined, 'screen')).toBeNull()
    expect(feedbackVerdictError(fixed({ app: '2026-12-23T10:00' }), '승인', undefined, 'screen')).toBeNull()
    expect(feedbackVerdictError({ status: { state: '반영' } }, '승인', undefined, 'screen')).toBeNull()
  })
})
