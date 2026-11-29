import { expect, test } from 'vitest'
import { paneTabIn, paneTabsFor } from './agentPaneTab'

test('central and debate conversations have one view; review only when it can run', () => {
  expect(paneTabsFor({ single: true, review: true })).toEqual(['info'])
  expect(paneTabsFor({ single: false, review: true })).toEqual(['info', 'review', 'changes'])
  expect(paneTabsFor({ single: false, review: false })).toEqual(['info', 'changes'])
})

test('a remembered view this conversation does not have falls back to This conversation', () => {
  // 검토를 연 채 Codex 대화(검토 단추 없음)로 가면 머리줄 이름이 비지 않게 「이 대화」로
  expect(paneTabIn('review', paneTabsFor({ single: false, review: false }))).toBe('info')
  expect(paneTabIn('changes', paneTabsFor({ single: true, review: false }))).toBe('info')
  expect(paneTabIn('review', paneTabsFor({ single: false, review: true }))).toBe('review')
  expect(paneTabIn('changes', paneTabsFor({ single: false, review: false }))).toBe('changes')
  // 터미널을 연 것(null)은 그대로
  expect(paneTabIn(null, ['info'])).toBe(null)
})
