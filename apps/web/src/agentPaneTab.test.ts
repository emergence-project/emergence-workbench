import { expect, test } from 'vitest'
import { paneTabIn, paneTabsFor } from './agentPaneTab'

test('every conversation has the same three views; central adds the debate log after them', () => {
  expect(paneTabsFor({ central: false, debate: false })).toEqual({ views: ['info', 'work', 'changes'], off: [] })
  expect(paneTabsFor({ central: true, debate: false })).toEqual({ views: ['info', 'work', 'changes', 'log'], off: [] })
  // 토론 대화는 고치지 않아 변경사항이 흐리다
  expect(paneTabsFor({ central: false, debate: true }).off).toEqual(['changes'])
  // 단체방 · 토론이 꺼져 있으면(12/2 새 설치) 중앙에도 토론 기록이 없다
  expect(paneTabsFor({ central: true, debate: false, room: false }).views).toEqual(['info', 'work', 'changes'])
  expect(paneTabIn('log', paneTabsFor({ central: true, debate: false, room: false }))).toBe('info')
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
