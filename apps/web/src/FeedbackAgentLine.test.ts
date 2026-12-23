import { describe, expect, it } from 'vitest'
import type { FeedbackItem } from './api'
import { ownTalk, talksNow } from './FeedbackAgentLine'

const item = (extra: Partial<FeedbackItem> = {}): FeedbackItem => ({ key: 'k', date: '2026-12-23', time: '09:30', target: '피드백', n: 1, text: '', kind: '제안', ...extra })

describe('자동 처리면 대화, 아니면 의견 보내기 (12/23)', () => {
  it('자동 처리를 켠 앱의 항목은 대화로 이야기한다', () => {
    expect(talksNow(item(), true, 'instant')).toBe(true)
    expect(talksNow(item(), true, 'manual')).toBe(false)
    expect(talksNow(item(), true, 'off')).toBe(false)
    expect(talksNow(item(), true, undefined)).toBe(false)
    // 앱 저장소가 없는 앱에는 맡길 대화가 없다
    expect(talksNow(item(), false, 'instant')).toBe(false)
  })
  it('확인 전인 중앙 대화의 글은 켜져 있어도 진행 · 논의 · 중단을 고른다. 확인한 뒤에는 대화', () => {
    expect(talksNow(item({ by: 'central' }), true, 'instant')).toBe(false)
    expect(talksNow(item({ by: 'central', review: { verdict: '진행', at: '2026-12-23T10:00' } }), true, 'instant')).toBe(true)
  })
  it('다른 컴퓨터의 대화와 옛 묶음 대화는 그대로 띄우지 않는다', () => {
    expect(ownTalk({})).toBe(true)
    expect(ownTalk({ bundle: ['k'] })).toBe(true)
    expect(ownTalk({ machine: 'studio' })).toBe(false)
    expect(ownTalk({ bundle: ['k', 'k2'] })).toBe(false)
  })
})
