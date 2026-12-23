import { describe, expect, it } from 'vitest'
import type { ChatRow, OutputRow } from './api'
import { chatTasks, RECENT_ROWS, recentChats, recentWork } from './chatTasks'
import { oldTask, v2Task } from './taskListFixture'

const at = (h: number) => new Date(2026, 11, 23, h).getTime()
const output = (id: string, updated: string, state: OutputRow['state'] = 'waiting') => ({ id, name: id, updated, state }) as unknown as OutputRow
const chat = (id: string, updated: string, archived = false) => ({ id, updated, archived }) as unknown as ChatRow

describe('project agent page (spec 114 C1)', () => {
  it('mixes tasks and outputs by the time they changed, five at most, without archived outputs', () => {
    const got = recentWork([oldTask('a', 'working', at(9)), oldTask('b', 'done', at(7)), oldTask('c', 'done', at(1)), oldTask('d', 'done', at(2))],
      [output('x', '2026-12-23 08:00'), output('hidden', '2026-12-23 10:00', 'archived'), output('y', '2026-12-23 06:30')])
    expect(got.map((w) => w.task?.task.id ?? w.output?.id)).toEqual(['a', 'x', 'b', 'y', 'd'])
  })
  it('lists the last active conversations first, without archived ones', () => {
    const many = Array.from({ length: 7 }, (_, i) => chat(`c${i}`, `2026-12-2${i}T00:00:00Z`))
    const got = recentChats([...many, chat('old', '2026-12-29T00:00:00Z', true)])
    expect(got).toHaveLength(RECENT_ROWS)
    expect(got[0]!.id).toBe('c6')
  })
  it('joins a conversation to its task, the last changed one when several name it', () => {
    const map = chatTasks([v2Task('new', { top: 'agent' }, 2, {}, 'k'), v2Task('old', { top: 'done' }, 1, {}, 'k'), oldTask('none', 'working', 3)])
    expect(map.get('k')?.task.id).toBe('new')
    expect(map.size).toBe(1)
  })
})
