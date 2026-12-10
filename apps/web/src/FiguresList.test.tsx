// 라이브러리 「목록」 (명세 51 C): 그림 카드 뒤에 모든 프로젝트의 그림 형식 작업물 카드, 수는 둘의 합. 「공용」에는 작업물이 없다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { FigureList, FigureOutput, FigureRow } from './api'
import { qk } from './queries'

const fig = (scope: string, file: string): FigureRow => ({
  id: `${scope}/${file}`, scope, file, name: file.replace(/\.[^.]+$/, ''), kind: 'svg', subjects: [], subjectsHash: 'h', path: `x/${file}`, mtime: 1, uses: [],
})
const list: FigureList = { library: '/lib', projects: [{ id: 'p', title: '예제 프로젝트' }, { id: 'q', title: '다른 프로젝트' }], figures: [fig('library', '공용 바퀴.svg'), fig('p', '전용 지도.svg')] }
const out = (rid: string, file: string): FigureOutput => ({
  rid, project: rid === 'p' ? '예제 프로젝트' : '다른 프로젝트', id: `2026-12-01-${rid}`, file, ext: 'svg', kind: 'svg', v: 1, size: 10, updated: '2026-12-01T10:00', preview: 'image',
})
const outputs = [out('p', '작업물 하나.svg'), out('q', '작업물 둘.svg')]

// 정적 그리기에는 서버 스냅숏이 없으므로 지금 값을 그대로 쓴다
vi.mock('react', async (orig) => {
  const react = await orig<typeof import('react')>()
  return { ...react, useSyncExternalStore: <T,>(sub: (f: () => void) => () => void, get: () => T, server?: () => T) => react.useSyncExternalStore(sub, get, server ?? get) }
})
// 그림 목록은 effect로 읽으므로 정적 그리기에서는 미리 받은 것으로 둔다
vi.mock('./figureEmbed', async (orig) => ({ ...(await orig<typeof import('./figureEmbed')>()), useFigureListState: () => ({ data: list, error: null }), useFigureList: () => list }))
const { FiguresPage, FiguresSide } = await import('./FiguresPage')

const render = (x: ReactNode) => {
  const client = new QueryClient()
  client.setQueryData(qk.figureOutputs, { outputs })
  return renderToStaticMarkup(<QueryClientProvider client={client}>{x}</QueryClientProvider>)
}
const count = (html: string, ui: string) => html.split(`data-ui="${ui}"`).length - 1

describe('라이브러리 「목록」의 작업물 카드', () => {
  it('「목록」은 그림 카드 뒤에 모든 프로젝트의 작업물 카드를 잇고, 머리줄 수는 둘의 합', () => {
    const html = render(<FiguresPage onSaved={() => undefined} />)
    expect(count(html, '라이브러리 작업물 카드')).toBe(2)
    expect(html.indexOf('공용 바퀴')).toBeLessThan(html.indexOf('작업물 하나.svg'))
    expect(html.indexOf('전용 지도')).toBeLessThan(html.indexOf('작업물 하나.svg'))
    expect(html).toContain('작업물 둘.svg')
    expect(html).toContain('모든 작업물 · 4개')
  })

  it('「공용」 · 「쓰는 노트 없음」에는 작업물 카드가 없고, 프로젝트 줄은 그 프로젝트의 것만', () => {
    for (const filter of ['library', 'unused']) expect(count(render(<FiguresPage filter={filter} onSaved={() => undefined} />), '라이브러리 작업물 카드')).toBe(0)
    const project = render(<FiguresPage filter="project:q" onSaved={() => undefined} />)
    expect(count(project, '라이브러리 작업물 카드')).toBe(1)
    expect(project).toContain('작업물 둘.svg')
    expect(project).toContain('다른 프로젝트 · 1개')
  })

  it('사이드바 「목록」 줄의 수도 그림과 작업물의 합, 「공용」은 그림만', () => {
    const html = render(<FiguresSide list filter={undefined} />)
    expect(html).toMatch(/data-ui="목록 줄"[^]*?<span class="meta">4<\/span>/)
    expect(html).toMatch(/data-ui-item="공용"[^]*?<span class="meta">1<\/span>/)
  })
})
