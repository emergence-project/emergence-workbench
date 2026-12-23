// 작업물 정보 칸의 사용처 (명세 51 B · 114): 공용 그림으로 가져와 쓰는 노트는 그 그림 줄 아래에 묶는다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { OutputRow } from './api'
import { OutputDetail } from './OutputInfo'
import { openOutputEdit, takeWantedEdit } from './outputEdit'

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

describe('작업물 정보 칸 › 사용처', () => {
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

describe('작업물 정보 칸 › 작업 (명세 114 C8)', () => {
  const html = (task: 'open' | 'done' | 'closed') => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><OutputDetail rid="r" o={{ ...row, state: 'checked', uses: [{ kind: 'task', label: '작업 「경계 세기」', ref: 't1', task }] }} /></QueryClientProvider>)
  it('사용처에 작업을 보인다. 닫지 않은 작업이 가리키면 삭제를 막고 까닭을 적는다', () => {
    expect(html('open')).toContain('작업 「경계 세기」')
    expect((['open', 'done', 'closed'] as const).map((s) => /data-ui="작업물 정보 삭제"[^>]*disabled/.test(html(s)))).toEqual([true, true, false])
    expect(html('open')).toContain('진행 중인 작업이 가리키는 동안은 보관 · 삭제할 수 없습니다')
  })
})

describe('작업물 정보 칸 › 새 판 알림 (명세 114)', () => {
  const html = (o: OutputRow) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><OutputDetail rid="r" o={o} /></QueryClientProvider>)
  const a = { kind: 'note' as const, label: '노트 「가」', ref: 'a.md' }, b = { kind: 'note' as const, label: '노트 「나」', ref: 'b.md' }
  it('새 판이 바꾼 노트를 먼저 모으고, 나머지 사용처는 그 아래에. 태그는 한 번씩만', () => {
    const s = html({ ...row, state: 'waiting', stored: 'waiting', uses: [a, b], changedNotes: ['b.md'] })
    expect(s).toContain('새 버전으로 노트 1개도 바뀜')
    expect(s.indexOf('노트 「나」')).toBeLessThan(s.indexOf('노트 「가」'))
    expect(s.split('노트 「나」')).toHaveLength(2)
    expect(s).toContain('확인함으로 표시')
  })
  it('바뀐 노트가 없으면 보이지 않는다', () => expect(html({ ...row, uses: [a, b] })).not.toContain('바뀜'))
})

describe('작업물 정보 칸 › 수정 (명세 92)', () => {
  const html = (o: OutputRow) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><OutputDetail rid="r" o={o} /></QueryClientProvider>)
  it('글 형식(md · txt · tex · tikz · svg · csv)이고 git 안 · 파일이 있으면 「수정」 단추를 둔다', () => {
    expect(html(row)).toContain('data-ui="작업물 고치기"')
    expect(html({ ...row, name: 'g.tikz', ext: 'tikz' })).toContain('data-ui="작업물 고치기"')
  })
  it('글이 아닌 형식 · git 밖(10MB 넘음) · 파일 없음이면 두지 않는다', () => {
    expect(html({ ...row, name: 'w.png', ext: 'png', preview: 'image' })).not.toContain('data-ui="작업물 고치기"')
    expect(html({ ...row, outsideGit: true })).not.toContain('data-ui="작업물 고치기"')
    expect(html({ ...row, missing: true })).not.toContain('data-ui="작업물 고치기"')
  })
  it('「크게 보기」와 「다른 앱으로 열기」를 따로 둔다. 앱이 못 그리는 형식이면 「크게 보기」가 없다 (12/23 피드백)', () => {
    for (const s of ['>수정<', '>크게 보기<', '>폴더에서 보기<', '>다른 앱으로 열기<']) expect(html(row)).toContain(s)
    expect(html({ ...row, name: 'a.docx', ext: 'docx' })).not.toContain('>크게 보기<')
  })
  it('그 작업물의 탭이 앞에 있으면 「수정」을 뺀다: 탭의 막대에 같은 단추가 있다 (12/23 사용자)', () => {
    const inTab = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><OutputDetail rid="r" o={row} inTab /></QueryClientProvider>)
    expect(inTab).not.toContain('>수정<')
    expect(inTab).toContain('>크게 보기<')
  })
  it('「수정」의 부탁은 그 작업물의 탭이 한 번만 가져간다: 다음에 열면 다시 「보기」다', () => {
    vi.stubGlobal('location', { hash: '' })
    openOutputEdit('r', row.id)
    expect(location.hash).toBe(`#/r/r/outputs/${row.id}`)
    expect(takeWantedEdit('r', 'other')).toBe(false)
    expect(takeWantedEdit('r', row.id)).toBe(true)
    expect(takeWantedEdit('r', row.id)).toBe(false)
    vi.unstubAllGlobals()
  })
})
