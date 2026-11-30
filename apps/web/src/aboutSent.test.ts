import { describe, expect, it } from 'vitest'
import { sentNotes, sentTarget } from './aboutSent'
import type { FeedbackItem } from './api'

const target = sentTarget('프로젝트 화면', '화면의 짜임')
const item = (time: string, text: string, extra: Partial<FeedbackItem> = {}): FeedbackItem =>
  ({ date: '2026-11-30', time, kind: '미분류', target, text, n: 1, key: `2026-11-30 ${time} ${target}`, ...extra })

describe('소개 이력 카드에서 보낸 의견 (11/30 피드백 10:12)', () => {
  const whole = item('08:51', '소개 이력의 업데이트 #819(목록 · 목차)에 답함 (화면의 짜임).\n\n질문: 이 업데이트가 바꾼 것이 맞는지\n\n답: 버튼이 늘면 ⋯로')
  const line = item('08:52', '소개 이력의 업데이트 #819(목록 · 목차)이 바꾼 것 가운데 한 문장에 답함 (화면의 짜임).\n\n문장: 머리줄 높이를 맞춘다\n\n고칠 점: 높이가 다르다\n둘째 줄',
    { status: { state: '답변', note: '답변: 있음', handled_at: '2026-11-30T10:00', by: 'claude' } })
  const other = item('08:53', '소개 이력의 업데이트 #812(라이브러리)에 답함 (화면의 짜임).\n\n질문: 맞는지\n\n답: 아니요')
  const elsewhere = { ...whole, target: sentTarget('프로젝트 화면', '다른 절'), key: 'x' }

  it('그 절 · 그 업데이트로 보낸 것만, 카드 전체와 한 문장을 가려서', () => {
    const got = sentNotes([other, line, elsewhere, whole], target, 819)
    expect(got.map((s) => s.key)).toEqual([whole.key, line.key])
    expect(got[0]).toMatchObject({ text: '버튼이 늘면 ⋯로', state: '대기', mine: false })
    expect(got[0]!.line).toBeUndefined()
    expect(got[1]).toMatchObject({ line: '머리줄 높이를 맞춘다', text: '높이가 다르다\n둘째 줄', state: '답변' })
  })

  it('답이 와서 사용자 차례면 mine', () => {
    const asked = item('09:00', whole.text, { status: { state: '확인 필요', note: '확인 필요', ask: '안 B로 할까요?', handled_at: '2026-11-30T10:00', by: 'claude' } })
    expect(sentNotes([asked], target, 819)[0]).toMatchObject({ state: '확인 필요', mine: true })
  })

  it('모르는 모양의 글은 건너뛴다', () => {
    expect(sentNotes([item('09:01', '소개 이력의 업데이트 #819(제목) 그냥 글')], target, 819)).toEqual([])
  })
})
