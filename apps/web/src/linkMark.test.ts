import { describe, expect, it } from 'vitest'
import { routeMark } from './AppLinkText'
import { linkChipClass, linkFamily } from './linkMark'
import { parseRoute } from './router'

const familyOf = (hash: string) => linkFamily(routeMark(parseRoute(hash)))

describe('글 속 링크의 색 가족 (12/22 시안 가′)', () => {
  it('대화 · 피드백은 소통', () => {
    expect(familyOf('#/agent/2026-12-01-abcd1234')).toBe('talk')
    expect(familyOf('#/feedback')).toBe('talk')
  })
  it('소개 · 설정은 무채색', () => {
    expect(familyOf('#/about')).toBe('plain')
    expect(familyOf('#/settings')).toBe('plain')
  })
  it('원고 · 노트 · 파일은 연구 글, 지시 · 기록 · 흐름은 일', () => {
    expect(familyOf('#/papers/open/sample2004')).toBe('research')
    for (const k of ['manuscript', 'concept', 'paper', 'file'] as const) expect(linkChipClass(k)).toBe('link-chip lc-research')
    for (const k of ['task', 'records', 'flow'] as const) expect(linkChipClass(k)).toBe('link-chip lc-work')
  })
})
