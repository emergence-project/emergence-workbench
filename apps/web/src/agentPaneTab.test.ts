import { expect, test } from 'vitest'
import { paneTabIn, paneTabsFor } from './agentPaneTab'

test('every conversation has the same three views; central adds the debate log under ⋯', () => {
  expect(paneTabsFor({ central: false, debate: false })).toEqual({ main: ['info', 'work', 'changes'], more: [], off: [] })
  expect(paneTabsFor({ central: true, debate: false })).toEqual({ main: ['info', 'work', 'changes'], more: ['log'], off: [] })
  // 토론 대화는 고치지 않아 변경사항이 흐리다
  expect(paneTabsFor({ central: false, debate: true }).off).toEqual(['changes'])
})

test('a remembered view this conversation does not have falls back to This conversation', () => {
  const plain = paneTabsFor({ central: false, debate: false })
  expect(paneTabIn('work', plain)).toBe('work')
  expect(paneTabIn('log', plain)).toBe('info')
  expect(paneTabIn('log', paneTabsFor({ central: true, debate: false }))).toBe('log')
  expect(paneTabIn('changes', paneTabsFor({ central: false, debate: true }))).toBe('info')
  // 옛 「검토」 칸은 변경사항 안으로
  expect(paneTabIn('review', plain)).toBe('changes')
  // 터미널을 연 것(null)은 그대로
  expect(paneTabIn(null, plain)).toBe(null)
})
