import { expect, test } from 'vitest'
import { waitingLine } from './AppUpdate'

test('the waiting line says how many conversations and by when at the latest', () => {
  const until = new Date(2026, 10, 29, 9, 5).toISOString()
  expect(waitingLine(2, until)).toBe('업데이트 대기 중 (일하는 대화 2개 끝나면 다시 시작, 늦어도 09:05)')
  expect(waitingLine(2)).toBe('업데이트 대기 중 (일하는 대화 2개 끝나면 다시 시작)')
  expect(waitingLine(0, until)).toBe('업데이트 대기 중 (곧 다시 시작)')
})
