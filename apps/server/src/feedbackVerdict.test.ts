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
  it('모든 조건이 PR에서 통과했거나 앱에서 확인됐으면 승인을 받는다. 완료 조건이 없는 옛 처리도 받는다', () => {
    expect(feedbackVerdictError(fixed({ pr: true }), '승인', undefined, 'screen')).toBeNull()
    expect(feedbackVerdictError(fixed({ app: '2026-12-23T10:00' }), '승인', undefined, 'screen')).toBeNull()
    expect(feedbackVerdictError({ status: { state: '반영' } }, '승인', undefined, 'screen')).toBeNull()
  })
})
