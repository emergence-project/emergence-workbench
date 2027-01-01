import { expect, test } from 'vitest'
import { paneTabIn, paneTabsFor } from './agentPaneTab'

test('every conversation has the same views; central adds the debate log and a debate has its own view instead of changes', () => {
  expect(paneTabsFor({ central: false, debate: false })).toEqual(['info', 'work', 'changes'])
  expect(paneTabsFor({ central: true, debate: false })).toEqual(['info', 'work', 'changes', 'log'])
  // 토론 대화는 고치지 않아 변경사항 단추가 없다 (12/27: 흐리게 두지 않는다)
  expect(paneTabsFor({ central: false, debate: true })).toEqual(['info', 'work', 'debate'])
  // 단체방 · 토론이 꺼져 있으면(12/2 새 설치) 토론도 토론 기록도 없다
  expect(paneTabsFor({ central: true, debate: false, room: false })).toEqual(['info', 'work', 'changes'])
  expect(paneTabsFor({ central: false, debate: true, room: false })).toEqual(['info', 'work'])
})

test('links and records come right after This conversation, where the conversation has them (12/28)', () => {
  const project = paneTabsFor({ central: false, debate: false, links: true, records: true })
  expect(project).toEqual(['info', 'links', 'records', 'work', 'changes'])
  const library = paneTabsFor({ central: false, debate: false, records: true })
  expect(library).toEqual(['info', 'records', 'work', 'changes'])
  expect(paneTabIn('links', library)).toBe('info')
})

test('review is its own view right below changes, where another agent can review (2027-01-01)', () => {
  const plain = paneTabsFor({ central: false, debate: false, review: true })
  expect(plain).toEqual(['info', 'work', 'changes', 'review'])
  expect(paneTabIn('review', plain)).toBe('review')
  // 중앙과 토론에는 없고, 검토자가 없는 대화에도 없다: 기억한 칸이면 「이 대화」로
  for (const o of [{ central: true, debate: false, review: true }, { central: false, debate: true, review: true }, { central: false, debate: false, review: false }]) {
    expect(paneTabsFor(o)).not.toContain('review')
    expect(paneTabIn('review', paneTabsFor(o))).toBe('info')
  }
})

test('a remembered view this conversation does not have falls back to This conversation', () => {
  const plain = paneTabsFor({ central: false, debate: false })
  expect(paneTabIn('work', plain)).toBe('work')
  expect(paneTabIn('log', plain)).toBe('info')
  expect(paneTabIn('log', paneTabsFor({ central: true, debate: false }))).toBe('log')
  expect(paneTabIn('debate', plain)).toBe('info')
  expect(paneTabIn('changes', paneTabsFor({ central: false, debate: true }))).toBe('info')
  // 에이전트 칸은 모든 대화에 있고, 터미널을 연 것(null)은 그대로
  expect(paneTabIn('agent', plain)).toBe('agent')
  expect(paneTabIn(null, plain)).toBe(null)
})
