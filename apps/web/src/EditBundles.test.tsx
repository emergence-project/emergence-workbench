// 수정 검토의 묶음 머리와 오른쪽 사이드바의 수 (12/23): 머리에 대화 · 차례 · 수 · 까닭이 보이고, 사이드바는 제안마다 하나로 센다 (12/27)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { EditList } from '@rw/core/contract/agentEdits'
import type { EditHunk, EditReview, EditReviewRow, EditSuggestion } from './api'
import { BundleHead, useBundles } from './EditBundles'
import { qk } from './queries'
import { useReviewCount } from './reviewData'

const target = { kind: 'note' as const, rid: 'p', file: 'workbench/notes/talk/note.md' }
vi.mock('./suggestionView', async (orig) => ({ ...(await orig<typeof import('./suggestionView')>()), useSuggestionReview: () => ({ target: { scope: 'p' }, order: [], focus: null, nonce: 0 }), inReviewTarget: () => true }))

const hunk = (id: string): EditHunk => ({ id, b0: 0, b1: 1, c0: 0, c1: 1, base: `${id} old`, current: `${id} new` })
const rv: EditReview = {
  key: 'k', target, title: 'Talk', hash: 'h', since: '2026-12-23T01:00:00.000Z', updated: '2026-12-23T02:00:00.000Z', agents: ['claude'], notes: [], hunks: ['a', 'b', 'c'].map(hunk),
  bundles: [
    { id: 'c1|t', kind: 'chat', chat: 'c1', at: '2026-12-23T01:00:00.000Z', notes: ['Filled the table'], hunks: ['a', 'b'] },
    { id: 'before', kind: 'before', at: '2026-12-22T01:00:00.000Z', notes: [], hunks: ['c'] },
  ],
}
const render = (x: ReactNode, list?: EditList) => {
  const client = new QueryClient()
  if (list) client.setQueryData(qk.agentEdits('p'), list)
  return renderToStaticMarkup(<QueryClientProvider client={client}>{x}</QueryClientProvider>)
}

describe('묶음 머리', () => {
  function Heads({ small }: { small?: boolean }) {
    return <>{useBundles(rv).map((x) => <BundleHead key={x.b.id} x={x} small={!!small} busy={false} onAct={() => {}} />)}</>
  }
  /** 머리마다의 글: [첫 묶음(펼침), 둘째 묶음(접힘)] */
  const heads = (html: string) => html.split('<div class="eb-head').slice(1)
  it('수와 까닭이 보이고, 첫 묶음만 펼쳐져 있다', () => {
    const html = render(<Heads />)
    expect(html).toContain('제안 2')
    expect(html).toContain('Filled the table')
    expect(html).toContain('이전 수정')
    expect(html.match(/aria-expanded="true"[^>]*aria-label="묶음 접기/g)).toHaveLength(1)
    expect(html.match(/aria-label="묶음 펼치기/g)).toHaveLength(1)
  })
  it.each([false, true])('승인은 펼친 묶음에만 있다: 접힌 묶음은 보지 않고 승인할 수 없다 (좁은 칸 %s)', (small) => {
    const [open, folded] = heads(render(<Heads small={small} />))
    expect(open).toContain('data-ui="승인 버튼"')
    expect(folded).not.toContain('data-ui="승인 버튼"')
  })
})

describe('오른쪽 사이드바의 수', () => {
  it('아직 넣지 않은 제안과 이미 들어간 고침을 하나씩 센다 (묶음의 수가 아니다)', () => {
    const row: EditReviewRow = { key: 'k', target, title: 'Talk', since: rv.since, updated: rv.updated, agents: ['claude'], changes: 12, bundles: 2 }
    const s: EditSuggestion = { id: 's1', key: 'k', target, title: 'Talk', before: 'A', after: 'B', at: rv.since }
    const Count = () => <i>{useReviewCount().count}</i>
    expect(render(<Count />, { reviews: [row], attempts: [], suggestions: [s] })).toBe('<i>13</i>')
  })
})
