import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Task } from './api'
import { JudgeWidget } from './OverviewWidgets'
import { qk } from './queries'
import { oldTask, v2Task } from './taskListFixture'

const html = (tasks: Task[]) => {
  const q = new QueryClient()
  q.setQueryData(qk.tasks('r'), { tasks, diagnostics: [], rules: '', format2: true })
  return renderToStaticMarkup(<QueryClientProvider client={q}><JudgeWidget rid="r" /></QueryClientProvider>)
}
const judge = (id: string, count: number, mtime: number) => v2Task(id, { top: 'judge', mine: true, reasons: [{ kind: 'judge', count }] }, mtime)
const rows = (h: string) => [...h.matchAll(/data-ui="판정할 작업 줄" data-ui-item="([^"]+)"/g)].map((m) => m[1])

describe('results to judge on the project home (spec 114 C2)', () => {
  it('counts tasks, shows three at most with the number of claims, and links to the rest', () => {
    const h = html([judge('a', 2, 4), judge('b', 1, 3), judge('c', 1, 2), judge('d', 5, 1), oldTask('work', 'working', 9)])
    expect(rows(h)).toEqual(['a', 'b', 'c'])
    expect(h).toContain('판정 대기 2')
    expect(h).toContain('<span class="rail-count">4</span>')
    expect(h).toContain('1개 더 보기 ›')
  })
  it('has no link to more when every task fits, and says so when nothing waits', () => {
    expect(html([judge('a', 1, 1)])).not.toContain('더 보기')
    expect(html([oldTask('work', 'working', 1)])).toContain('판정할 작업이 없습니다.')
  })
})
