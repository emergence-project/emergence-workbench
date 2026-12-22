import { describe, expect, it } from 'vitest'
import { commentAs } from './FeedbackViewer'
import type { FeedbackItem } from './api'

const item = (state: string, extra: object = {}): FeedbackItem =>
  ({ key: 'k', date: '2026-12-20', time: '20:38', target: '피드백', n: 1, text: '', kind: '제안', status: { state, note: '', ...extra } }) as unknown as FeedbackItem

describe('피드백 그림에 단 댓글 (명세 122)', () => {
  it('시안에는 논의, 전후 그림에는 질문. 진행 · 승인으로는 가지 않는다', () => {
    expect(commentAs(item('확인 필요', { ask: '이대로 할까요?' }), 'mockup')).toBe('논의')
    expect(commentAs(item('반영'), 'after')).toBe('코멘트')
    expect(commentAs(item('반영'), 'before')).toBe('코멘트')
  })
})
