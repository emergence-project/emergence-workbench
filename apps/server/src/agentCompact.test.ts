// 대화를 열 때 넘길 자동 압축 창 (12/2): 대화 종류별 % × 이 대화 모델의 창
import type { ChatItem } from '@rw/core/contract/agentChats'
import { describe, expect, it } from 'vitest'
import { compactWindowOfChat, modelWindowOf } from './agentCompact.js'

const result = (window: number): ChatItem => ({ kind: 'result', at: '2026-12-02T10:00:00', ok: true, context: { used: 1_000, window, compactAt: 1 } })

describe('자동 압축 창', () => {
  it('모델 창은 마지막 차례 결과에서, 없으면 100만으로 본다', () => {
    expect(modelWindowOf([])).toBeUndefined()
    expect(modelWindowOf([result(200_000), { kind: 'result', at: '2026-12-02T10:01:00', ok: false }, result(1_000_000)])).toBe(1_000_000)
    expect(modelWindowOf([result(1_000_000), result(200_000)])).toBe(200_000)
  })
  it('중앙 대화는 중앙의 %, 그 밖의 대화는 그 밖의 %', () => {
    expect(compactWindowOfChat(undefined, true, [])).toBe(183_000)
    expect(compactWindowOfChat(undefined, false, [])).toBe(433_000)
    const limits = { compactCentralPct: 10, compactOtherPct: 50 }
    expect(compactWindowOfChat(limits, true, [])).toBe(133_000)
    expect(compactWindowOfChat(limits, false, [])).toBe(533_000)
    // 창이 20만인 모델을 쓴 대화: 40%는 11.3만 창, 30%는 9.3만 창이라 Claude Code가 받는 가장 작은 값 10만
    expect(compactWindowOfChat(undefined, false, [result(200_000)])).toBe(113_000)
    expect(compactWindowOfChat({ compactOtherPct: 30 }, false, [result(200_000)])).toBe(100_000)
  })
})
