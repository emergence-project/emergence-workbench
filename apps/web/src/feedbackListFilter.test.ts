import { describe, expect, it } from 'vitest'
import type { FeedbackItem } from './api'
import { byTurn, filterFeedback, stateKey, turnRank, typeKey } from './feedbackListFilter'

const NOW = new Date('2026-10-31T12:00').getTime()
const entry = (key: string, time: string, overrides: Partial<FeedbackItem> = {}): FeedbackItem => ({
  key, date: '2026-10-31', time, kind: '제안', target: '피드백', text: key, n: 1, ...overrides,
})

describe('피드백 한 목록 (11/30 사용자 결정 안 B)', () => {
  const asked = entry('물음', '09:00', { status: { state: '확인 필요', ask: '나눌까요?', handled_at: '2026-10-31T11:00' } })
  const fixed = entry('반영', '10:00', { kind: '수정', status: { state: '반영', note: '수정 완료 (#1)', handled_at: '2026-10-31T11:00' } })
  const waiting = entry('대기', '11:00', { kind: '질문' })
  const done = entry('끝', '08:00', { kind: '디자인', status: { state: '반영', note: '수정 완료 (#2)', handled_at: '2026-10-31T11:00' }, review: { verdict: '승인', at: '2026-10-31T11:30' } })

  it('차례: 결정 필요 → 확인만 → 에이전트 차례 → 끝남', () => {
    expect([asked, fixed, waiting, done].map((e) => turnRank(e, NOW))).toEqual([0, 1, 2, 3])
    expect(byTurn([done, waiting, fixed, asked], true, NOW).map((e) => e.key)).toEqual(['물음', '반영', '대기', '끝'])
  })
  it('같은 차례 안에서는 시각 순서를 따른다', () => {
    const later = entry('나중 물음', '10:30', { status: { state: '동의', note: '의견에 동의 (작음)', handled_at: '2026-10-31T11:00' } })
    expect(byTurn([asked, later], true, NOW).map((e) => e.key)).toEqual(['나중 물음', '물음'])
    expect(byTurn([asked, later], false, NOW).map((e) => e.key)).toEqual(['물음', '나중 물음'])
  })
  it('처리 상태는 표의 상태 칸과 같은 값, 유형은 수정 · 질문 · 제안(없으면 없음)', () => {
    expect([asked, fixed, waiting, done].map(stateKey)).toEqual(['확인 필요', '반영', '대기', '끝남'])
    expect([asked, fixed, waiting, done].map(typeKey)).toEqual(['제안', '수정', '질문', '없음'])
  })
  it('필터 메뉴에서 끈 상태 · 유형을 뺀다', () => {
    const all = [asked, fixed, waiting, done]
    expect(filterFeedback(all, new Set(['반영']), new Set()).map((e) => e.key)).toEqual(['물음', '대기', '끝'])
    expect(filterFeedback(all, new Set(), new Set(['질문', '없음'])).map((e) => e.key)).toEqual(['물음', '반영'])
  })
})
