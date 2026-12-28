import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { agentSubOf, workRowOf } from './Sidebar'
import { parseRoute } from './router'

describe('왼쪽 목차의 「작업」과 「기록」 (12/28에 두 줄로 나눔)', () => {
  it('작업 목록과 작업 문서는 「작업」, 기록은 「기록」', () => {
    expect(workRowOf(parseRoute('#/r/alpha/tasks'))).toBe('tasks')
    expect(workRowOf({ page: 'task', rid: 'r', task: 'x' })).toBe('tasks')
    expect(workRowOf(parseRoute('#/r/alpha/records'))).toBe('records')
    expect(workRowOf({ page: 'overview', rid: 'r' })).toBeNull()
  })
  it('작업 일지와 옛 작업 탭의 주소는 남아 「기록」을 연다', () => {
    expect(workRowOf(parseRoute('#/r/alpha/log'))).toBe('records')
    expect(workRowOf(parseRoute('#/r/alpha/todo'))).toBe('records')
  })
  it('「작업」은 「기록」 바로 위의 독립된 줄이고, 둘 다 펼치지 않고 바로 연다', () => {
    const src = readFileSync(new URL('./Sidebar.tsx', import.meta.url), 'utf8')
    const rows = [...src.matchAll(/className=\{`nav side-row[^\n]*data-ui="([^"]*)"/g)].map((m) => m[1])
    expect(rows.slice(rows.indexOf('작업 블록'), rows.indexOf('작업 블록') + 2)).toEqual(['작업 블록', '기록 블록'])
    for (const ui of ['작업 블록', '기록 블록']) expect(src.split('\n').find((l) => l.includes(`data-ui="${ui}"`))).not.toContain('aria-expanded')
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
