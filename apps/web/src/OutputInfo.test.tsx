// 작업물 정보 칸의 근거 사용처 (명세 51 B): 공용 그림으로 가져와 쓰는 노트는 그 그림 줄 아래에 묶는다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { OutputRow } from './api'
import { OutputDetail } from './OutputInfo'

const via = { id: 'library/wheel.svg', name: '바퀴' }
const row: OutputRow = {
  id: '2026-12-10-wheel', folder: 'workbench/outputs/2026-12-10-wheel/', name: 'wheel.svg', kind: 'figure', group: 'file', ext: 'svg', state: 'used', stored: 'checked',
  size: 1, total: 1, outsideGit: false, versions: [{ n: 1, by: 'c1', at: '2026-12-10T10:00', size: 1, kept: true }],
  uses: [
    { kind: 'attempt', label: '흐름 「q」 › 시도 A', ref: 'q/a' },
    { kind: 'note', label: '노트 「바퀴 노트」', ref: 'workbench/notes/w/note.md', via },
    { kind: 'concept', label: '개념노트 「바퀴 그래프」', ref: 'wheel-graph', via },
  ],
  created: '2026-12-10T10:00', updated: '2026-12-10T10:00', preview: 'image', hash: 'h',
}

describe('작업물 정보 칸 › 근거 사용처', () => {
  it('공용 그림마다 「공용 그림 「이름」(으)로 씀 · 그림 열기」 줄을 두고 그 아래에 노트 태그를', () => {
    const html = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><OutputDetail rid="r" o={row} /></QueryClientProvider>)
    expect(html).toContain('공용 그림 「바퀴」로 씀')
    expect(html).toContain('그림 열기')
    // 시도 태그 → 그림 줄 → 노트 · 개념노트 태그 차례
    const at = (s: string) => html.indexOf(s)
    expect(at('시도 A')).toBeLessThan(at('공용 그림 「바퀴」'))
    expect(at('공용 그림 「바퀴」')).toBeLessThan(at('노트 「바퀴 노트」'))
    expect(at('노트 「바퀴 노트」')).toBeLessThan(at('개념노트 「바퀴 그래프」'))
    // 쓰이는 동안 삭제 단추는 막힌다
    expect(html).toMatch(/data-ui="작업물 정보 삭제"[^>]*disabled/)
  })
})
