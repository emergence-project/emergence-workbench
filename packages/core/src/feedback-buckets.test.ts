import { describe, expect, it } from 'vitest'
import type { FeedbackItem } from './contract/feedback.js'
import { agentTurnReasons, feedbackBucket } from './feedback-buckets.js'

const NOW = new Date('2026-10-07T12:00').getTime()
const entry = (key: string, overrides: Partial<FeedbackItem> = {}): FeedbackItem => ({
  key, date: '2026-10-06', time: '10:29', kind: '수정', target: '피드백 › 머리줄', text: key, n: 1, ...overrides,
})

describe('agentTurnReasons (pnpm agent:feedback)', () => {
  it('에이전트 차례인 항목에만 이유를 붙인다', () => {
    expect(agentTurnReasons(entry('새'), NOW)).toEqual(['새 항목 · 수정'])
    expect(agentTurnReasons(entry('반려', { status: { state: '반영' }, review: { verdict: '반려', at: '2026-10-06T14:00' } }), NOW)).toEqual(['수정 요청 (2026-10-06T14:00) — 다시 처리 (에이전트 규칙 4) · revised에 miss와 lesson'])
    expect(agentTurnReasons(entry('진행', { status: { state: '동의' }, review: { verdict: '진행', at: '2026-10-06T14:00' } }), NOW)).toEqual(['진행 (2026-10-06T14:00) — 물은 대로, 적은 글이 있으면 그대로 처리 (에이전트 규칙 4)'])
    // 일부만 된 반영에 진행: 남은 조건을 마저 하라고 알린다 (12/23)
    expect(agentTurnReasons(entry('일부', { status: { state: '반영', done_when: [{ text: 'ㄱ', pr: true }, { text: 'ㄴ' }] }, review: { verdict: '진행', at: '2026-10-06T14:00' } }), NOW)[0]).toContain('일부 반영(완료 조건 1/2)')
    expect(agentTurnReasons(entry('논의', { status: { state: '반영' }, review: { verdict: '논의', at: '2026-10-06T14:00', note: '시안 먼저' } }), NOW)).toEqual(['논의 (2026-10-06T14:00) — 고치지 말고 시안 · 물음으로 답 (에이전트 규칙 4)'])
    expect(agentTurnReasons(entry('고친 반려', { status: { state: '반영', rework: '2026-10-06T14:00', handled_at: '2026-10-06T15:00' }, review: { verdict: '반려', at: '2026-10-06T14:00', edited: '2026-10-06T16:00' } }), NOW))
      .toEqual(['처리 뒤에 고친 반려 글 (2026-10-06T16:00) — 다시 읽고 처리'])
    expect(agentTurnReasons(entry('코멘트', { status: { state: '반영' }, review: { verdict: '승인', at: '2026-10-06T14:00' }, comments: [{ at: '2026-10-06T15:00', note: '왜?' }] }), NOW)).toEqual(['답 없는 코멘트 1개 (에이전트 규칙 5: 답만 한다)'])
    // 자동 처리를 켠 앱이 맡길 때: 종류를 고르지 않은 말 (12/23)
    expect(agentTurnReasons(entry('코멘트', { status: { state: '반영' }, comments: [{ at: '2026-10-06T15:00', note: '이대로 해 줘' }] }), NOW, true)[0]).toMatch(/^종류를 고르지 않은 말 1개/)
    expect(agentTurnReasons(entry('묻지 않은 보류', { status: { state: '보류' } }), NOW)).toEqual(['보류 (물음 없음)'])
    // 사용자 차례 · 끝난 항목
    expect(agentTurnReasons(entry('물은 보류', { status: { state: '보류', ask: '어떻게?' } }), NOW)).toEqual([])
    expect(agentTurnReasons(entry('승인', { status: { state: '반영' }, review: { verdict: '승인', at: '2026-10-06T14:00' } }), NOW)).toEqual([])
  })
})

describe('rework를 다른 값으로 적은 다시 처리 (12/1)', () => {
  const discussed = (status: FeedbackItem['status']) => entry('논의 뒤 반영', { kind: '제안', status, review: { verdict: '논의', at: '2026-10-06T12:18' } })
  it('처리 시각이 논의보다 뒤면 rework가 달라도 에이전트 차례가 아니고 사용자가 확인할 차례다', () => {
    const e = discussed({ state: '반영', rework: '2026-10-06T17:40', handled_at: '2026-10-06T18:10' })
    expect(agentTurnReasons(e, NOW)).toEqual([])
    expect(feedbackBucket(e, NOW)).toBe('확인 필요')
  })
  it('처리 시각이 논의보다 앞이거나 같은 분이면 아직 에이전트 차례다', () => {
    expect(feedbackBucket(discussed({ state: '반영', handled_at: '2026-10-06T11:00' }), NOW)).toBe('대기')
    expect(feedbackBucket(discussed({ state: '반영', handled_at: '2026-10-06T12:18' }), NOW)).toBe('대기')
  })
})
