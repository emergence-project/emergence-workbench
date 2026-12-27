// 앱이 정하는 값 › 자동 압축 기준 (12/2 사용자 결정 「대화 종류별로, 모델 창의 %로」, 시안 i-pct)
import { describe, expect, it } from 'vitest'
import { COMPACT_DEFAULTS, COMPACT_PCTS, compactAtOf, compactPctOf, compactWindowFor, normalizeAgentSettings, pctFromOldWindow } from './agent-settings.js'

describe('자동 압축 기준', () => {
  it('처음 값은 중앙 15% · 그 밖의 대화 40% (12/27, 전에는 30%)', () => {
    const s = normalizeAgentSettings({})
    expect(s.limits).toBeUndefined()
    expect(compactPctOf(s.limits, true)).toBe(15)
    expect(compactPctOf(s.limits, false)).toBe(40)
    expect(COMPACT_DEFAULTS).toEqual({ central: 15, other: 40 })
    // 처음 값은 고를 수 있는 값이다
    for (const p of Object.values(COMPACT_DEFAULTS)) expect(COMPACT_PCTS).toContain(p)
  })

  it('직접 고른 값은 처음 값이 바뀌어도 그대로 두고, 40%도 고를 수 있다', () => {
    const picked = normalizeAgentSettings({ limits: { compactOtherPct: 30 } })
    expect(picked.limits).toEqual({ compactOtherPct: 30 })
    expect(compactPctOf(picked.limits, false)).toBe(30)
    expect(normalizeAgentSettings({ limits: { compactCentralPct: 40 } }).limits).toEqual({ compactCentralPct: 40 })
  })

  it('% → Claude Code의 창: 응답 몫을 더해 모델 창의 정확히 그 %에서 요약하고, 모델 창을 넘지 않고 10만보다 작지 않다', () => {
    expect(compactWindowFor(15)).toBe(183_000)
    expect(compactWindowFor(30)).toBe(333_000)
    expect(compactAtOf(compactWindowFor(15), 1_000_000)).toBe(150_000)
    expect(compactAtOf(compactWindowFor(30), 1_000_000)).toBe(300_000)
    // 창이 20만인 모델: 50%는 13.3만 창(10만에서 요약), 10%는 Claude Code가 받는 가장 작은 값 10만
    expect(compactWindowFor(50, 200_000)).toBe(133_000)
    expect(compactWindowFor(10, 200_000)).toBe(100_000)
    // 잘린 창의 실제 요약 자리 (화면의 「약 n 토큰에서」가 쓰는 값): 20만 창 모델의 15%는 3만이 아니라 6.7만에서
    expect(compactWindowFor(15, 200_000)).toBe(100_000)
    expect(compactAtOf(compactWindowFor(15, 200_000), 200_000)).toBe(67_000)
    // 100만 창에서는 잘리지 않아 모든 고르기가 정확히 그 %
    for (const p of COMPACT_PCTS) expect(compactAtOf(compactWindowFor(p), 1_000_000)).toBe(p * 10_000)
    // 모델 창보다 크지 않다
    for (const p of COMPACT_PCTS) expect(compactWindowFor(p, 120_000)).toBeLessThanOrEqual(120_000)
  })

  it('옛 토큰 창은 가장 가까운 %로 (요약하던 선 W − 3.3만을 100만 창의 %로, 같은 거리면 높은 쪽)', () => {
    expect(pctFromOldWindow(100_000)).toBe(10) // 6.7%
    expect(pctFromOldWindow(150_000)).toBe(10) // 11.7%
    expect(pctFromOldWindow(200_000)).toBe(15) // 16.7%
    expect(pctFromOldWindow(300_000)).toBe(30) // 26.7%
    expect(pctFromOldWindow(500_000)).toBe(50) // 46.7% (40%보다 50%가 가깝다)
    // 같은 거리(12.5%: 10과 15 사이 가운데)면 높은 쪽
    expect(pctFromOldWindow(158_000)).toBe(15)
  })

  it('직접 고른 옛 값 limits.compact가 있는 맥은 두 줄 모두 그 자리 그대로, 고르지 않은 맥은 새 처음 값', () => {
    // 옛 설정 파일 (12/2 첫 판): 30만을 골랐다
    const old = normalizeAgentSettings({ limits: { chats: 2, compact: 300_000 } })
    expect(old.limits).toEqual({ chats: 2, compactCentralPct: 30, compactOtherPct: 30 })
    expect(normalizeAgentSettings({ limits: { compact: 500_000 } }).limits).toEqual({ compactCentralPct: 50, compactOtherPct: 50 })
    // 고르지 않았으면 (첫 판은 처음 값 20만을 적지 않았다) 칸이 없어 새 처음 값
    expect(normalizeAgentSettings({ limits: { chats: 2 } }).limits).toEqual({ chats: 2 })
    // 옮긴 뒤 한 줄만 바꾸면 다른 줄은 옛 자리 그대로, 처음 값으로 되돌리면 칸을 지운다
    const one = normalizeAgentSettings({ limits: { compactCentralPct: 15 } }, old)
    expect(one.limits).toEqual({ chats: 2, compactCentralPct: 15, compactOtherPct: 30 })
    expect(normalizeAgentSettings({ limits: { compactOtherPct: null } }, one).limits).toEqual({ chats: 2, compactCentralPct: 15 })
  })

  it('고를 수 없는 값은 버리고, 옛 버전의 맥이 보낸 compact도 두 줄의 %로 받는다', () => {
    expect(normalizeAgentSettings({ limits: { compactCentralPct: 42, compactOtherPct: '30', compact: 123_456 } }).limits).toBeUndefined()
    const base = normalizeAgentSettings({ limits: { compactCentralPct: 20 } })
    expect(normalizeAgentSettings({ limits: { compact: 200_000 } }, base).limits).toEqual({ compactCentralPct: 15, compactOtherPct: 15 })
    expect(normalizeAgentSettings({ limits: { compact: null } }, base).limits).toBeUndefined()
  })
})
