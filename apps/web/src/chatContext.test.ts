// 「이 대화」 › 모델 · 컨텍스트가 그리는 값 (12/2): 항목별 몫 · Claude의 쓴 양 / 압축 창 · Codex · Gemini의 쓴 양 / 창
import { describe, expect, it } from 'vitest'
import type { ChatItem, ContextBreakdown } from './api'
import { barSegments, contextView, pctName } from './chatContext'
import { contextName } from './agentTokens'

const AT = '2026-12-02T08:48:00.000Z'
const breakdown: ContextBreakdown = {
  at: AT, total: 86_000, window: 150_000, threshold: 117_000,
  parts: [
    { key: 'system-prompt', kind: 'used', tokens: 9_200 },
    { key: 'messages', kind: 'used', tokens: 56_000 },
    { key: 'memory', kind: 'used', tokens: 0 },
    { key: 'mcp-tools', kind: 'deferred', tokens: 41_000 },
    { key: 'free', kind: 'free', tokens: 31_000 },
    { key: 'buffer', kind: 'buffer', tokens: 33_000 },
  ],
}
const result = (x: Partial<Extract<ChatItem, { kind: 'result' }>>): ChatItem => ({ kind: 'result', at: AT, ok: true, ...x })

describe('contextView', () => {
  it('항목별 몫이 있으면 그 어림값: 0인 줄은 빼고 목록 차례로, 창 밖 줄은 따로', () => {
    const v = contextView([result({ context: { used: 85_000, window: 1_000_000, compactAt: 150_000 }, breakdown })])!
    expect(v).toMatchObject({ used: 86_000, window: 150_000, compactAt: 117_000 })
    expect(v.rows!.map((r) => r.key)).toEqual(['messages', 'system-prompt', 'buffer', 'free'])
    expect(v.deferred!.map((r) => r.key)).toEqual(['mcp-tools'])
    // 막대: 고정 몫 → 메시지 → 여유 → 끝에 버퍼
    expect(barSegments(v).map((s) => s.key)).toEqual(['system-prompt', 'messages', 'free', 'buffer'])
  })
  it('항목별 몫이 그 뒤 차례보다 오래됐으면 쓰지 않고 쓴 양 / 압축 창(압축 선 + 버퍼)', () => {
    const v = contextView([result({ context: { used: 50_000, window: 1_000_000, compactAt: 150_000 }, breakdown }), result({ context: { used: 90_000, window: 1_000_000, compactAt: 150_000 } })])!
    expect(v).toEqual({ used: 90_000, window: 183_000, share: 90_000 / 183_000, compactAt: 150_000 })
    expect(barSegments(v)).toEqual([{ key: 'used', pct: (90_000 / 183_000) * 100 }, { key: 'buffer', pct: (33_000 / 183_000) * 100 }])
  })
  it('Codex · Gemini (압축 선 없음): 쓴 양 / 그 에이전트가 알려 준 창, 막대 하나, 압축까지 없음', () => {
    const v = contextView([result({ context: { used: 48_000, window: 272_000 } })])!
    expect(v).toEqual({ used: 48_000, window: 272_000, share: 48_000 / 272_000 })
    expect(barSegments(v)).toEqual([{ key: 'used', pct: (48_000 / 272_000) * 100 }])
  })
  it('차례 끝이 없으면 undefined', () => {
    expect(contextView([])).toBeUndefined()
    expect(contextView([result({})])).toBeUndefined()
  })
})

describe('차례 끝 줄', () => {
  it('쓴 양 / 압축 창, 항목별 몫이 있으면 그 값, Codex는 쓴 양 / 창', () => {
    expect(contextName({ used: 86_000, window: 1_000_000, compactAt: 117_000 })).toBe('86k / 150k')
    expect(contextName({ used: 85_000, window: 1_000_000, compactAt: 117_000 }, breakdown)).toBe('86k / 150k')
    expect(contextName({ used: 48_000, window: 272_000 })).toBe('48k / 272k')
    // 모델 창이 압축 창보다 작으면 모델 창
    expect(contextName({ used: 60_000, window: 200_000, compactAt: 180_000 })).toBe('60k / 200k')
  })
  it('비율은 소수 한 자리, 아주 작아도 0.1%', () => {
    expect(pctName(56_000, 150_000)).toBe('37.3%')
    expect(pctName(10, 150_000)).toBe('0.1%')
  })
})
