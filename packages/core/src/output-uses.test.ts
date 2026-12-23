import { describe, expect, it } from 'vitest'
import { archiveLock, deleteLock, isUsed } from './output-uses'

const task = (s?: 'open' | 'done' | 'closed') => [{ kind: 'task', task: s }]
describe('작업물의 쓰임이 보관 · 삭제를 막는 규칙 (명세 114 C8)', () => {
  it('노트 · 흐름의 참조는 쓰임이고, 작업의 참조는 쓰임이 아니다', () => {
    expect([isUsed([{ kind: 'note' }]), isUsed([{ kind: 'attempt' }]), isUsed(task('done')), isUsed([])]).toEqual([true, true, false, false])
  })
  it('보관은 진행 중인 작업이, 삭제는 닫지 않은 작업이 막는다', () => {
    const both = (u: Parameters<typeof archiveLock>[0]) => [archiveLock(u), deleteLock(u)]
    expect([both([]), both(task('open')), both(task('done')), both(task('closed'))]).toEqual([[null, null], ['task', 'task'], [null, 'task'], [null, null]])
    expect(both([...task('closed'), ...task('open')])).toEqual(['task', 'task'])
    // 근거로 쓰이면 그 까닭을 먼저 말한다. 상태를 모르는 작업은 막는 쪽이다
    expect([both([...task('open'), { kind: 'note' }]), both(task())]).toEqual([['used', 'used'], ['task', 'task']])
  })
})
