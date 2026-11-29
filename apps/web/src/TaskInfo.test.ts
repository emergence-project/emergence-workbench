import { describe, expect, it } from 'vitest'
import { fromTasks, lastChange } from './TaskInfo'

const base = { agent: 'claude-code', answers: [], judged: [] }

describe('맡긴 일 보고서 정보 칸', () => {
  it('고친 때는 파일에 적힌 마지막 때와 누가', () => {
    expect(lastChange(base)).toBeNull()
    expect(lastChange({ ...base, resultAt: '2026-10-06 12:59', checkpointAt: '2026-10-06 10:20' })?.at).toBe('2026-10-06 12:59')
    const judged = lastChange({ ...base, resultAt: '2026-10-06 12:59', judged: [{ at: '2026-10-07 10:05', verdict: 'send-back' }] })
    expect(judged?.at).toBe('2026-10-07 10:05')
    expect(judged?.who).not.toBe(lastChange({ ...base, resultAt: '2026-10-06 12:59' })?.who)
  })
  it('이어받은 일은 참고 자료 가운데 맡긴 일 파일만', () => {
    expect(fromTasks({ references: ['workbench/notes/a/note.md', 'workbench/tasks/2026-10-05-x.md'] })).toEqual(['2026-10-05-x'])
  })
})
