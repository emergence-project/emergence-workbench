import { describe, expect, it } from 'vitest'
import { fromTasks } from './TaskInfo'

describe('맡긴 일 보고서 정보 칸', () => {
  it('이어받은 일은 참고 자료 가운데 맡긴 일 파일만', () => {
    expect(fromTasks({ references: ['workbench/notes/a/note.md', 'workbench/tasks/2026-10-05-x.md'] })).toEqual(['2026-10-05-x'])
  })
})
