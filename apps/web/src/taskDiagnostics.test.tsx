import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TaskListView } from './TaskListPage'
import { TaskDiagnostics } from './WorkTasks'
import type { TaskDiagnostic } from './api'

const diagnostics: TaskDiagnostic[] = [{ file: 'workbench/tasks/2026-10-07-result.md', code: 'schema', line: 4, message: 'state: results — 상태 이름을 고치세요.' }]

describe('작업 파일 오류 띠', () => {
  it('오류 파일 · 줄 · 이유를 보인다', () => {
    const html = renderToStaticMarkup(<TaskDiagnostics diagnostics={diagnostics} />)
    expect(html).toContain('작업 파일 오류 1')
    expect(html).toContain('workbench/tasks/2026-10-07-result.md:4')
    expect(html).toContain('state: results')
  })
  it('오류가 없으면 아무것도 그리지 않는다', () => {
    expect(renderToStaticMarkup(<TaskDiagnostics diagnostics={[]} />)).toBe('')
  })
  it('작업이 하나도 없어도 띠가 목록 맨 위에 보여 빈 목록으로만 보이지 않는다', () => {
    const html = renderToStaticMarkup(<TaskListView rid="sample" tasks={[]} topics={[]} loaded onAdd={() => undefined} head={<TaskDiagnostics diagnostics={diagnostics} />} />)
    expect(html).toContain('작업 파일 오류 1')
    expect(html.indexOf('작업 파일 오류 1')).toBeLessThan(html.indexOf('data-ui="작업 추가"'))
  })
})
