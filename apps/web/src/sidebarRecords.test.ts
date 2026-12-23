import { describe, expect, it } from 'vitest'
import { agentSubOf, recordsSubOf } from './Sidebar'
import { parseRoute } from './router'

describe('왼쪽 목차 「기록」의 하위 줄 (명세 108 C1 · C2)', () => {
  it('작업 목록과 작업 문서는 「작업」, 기록은 「메모 · 할 일 · 질문」', () => {
    expect(recordsSubOf({ page: 'tasks', rid: 'r' })).toBe('tasks')
    expect(recordsSubOf({ page: 'task', rid: 'r', task: 'x' })).toBe('tasks')
    expect(recordsSubOf({ page: 'records', rid: 'r' })).toBe('records')
    expect(recordsSubOf({ page: 'overview', rid: 'r' })).toBeNull()
  })
  it('작업 일지의 옛 주소는 남아 메모 화면 줄을 연다', () => {
    expect(recordsSubOf(parseRoute('#/r/alpha/log'))).toBe('records')
    expect(recordsSubOf(parseRoute('#/r/alpha/todo'))).toBe('records')
  })
})

describe('왼쪽 목차 「에이전트」의 하위 줄 (명세 114 C1)', () => {
  it('에이전트 화면에 있을 때만 펼친다', () => {
    expect(agentSubOf(parseRoute('#/r/alpha/agent'))).toBe('home')
    expect(agentSubOf(parseRoute('#/r/alpha/agent/chats'))).toBe('chats')
    expect(agentSubOf(parseRoute('#/r/alpha'))).toBeNull()
    expect(agentSubOf(parseRoute('#/r/alpha/agents'))).toBeNull()
  })
})
