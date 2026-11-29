import { expect, test } from 'vitest'
import { holdsNewTurns, waitingLine } from './AppUpdate'

test('the waiting line says how many conversations and by when at the latest', () => {
  const until = new Date(2026, 10, 29, 9, 5).toISOString()
  const before = new Date(2026, 10, 29, 9, 0).getTime()
  expect(waitingLine(2, until, before)).toBe('업데이트 대기 중 (일하는 대화 2개 끝나면 다시 시작, 늦어도 09:05)')
  // past the deadline only background runs are still waited for: no stale time
  expect(waitingLine(1, until, before + 10 * 60_000)).toBe('업데이트 대기 중 (뒤에서 도는 계산 1개가 끝나면 다시 시작)')
  expect(waitingLine(2)).toBe('업데이트 대기 중 (일하는 대화 2개 끝나면 다시 시작)')
  expect(waitingLine(0, until, before)).toBe('업데이트 대기 중 (곧 다시 시작)')
})

test('new turns are held only while the server waits and before the deadline', () => {
  const until = new Date(2026, 10, 29, 9, 5).toISOString()
  const before = new Date(2026, 10, 29, 9, 0).getTime()
  expect(holdsNewTurns({ waitingAgents: 1, waitingUntil: until }, before)).toBe(true)
  // past the deadline the server stops queueing (only background runs are waited for)
  expect(holdsNewTurns({ waitingAgents: 1, waitingUntil: until }, before + 10 * 60_000)).toBe(false)
  expect(holdsNewTurns({ waitingAgents: 0 }, before)).toBe(true)
  expect(holdsNewTurns({}, before)).toBe(false)
  expect(holdsNewTurns(null, before)).toBe(false)
})
