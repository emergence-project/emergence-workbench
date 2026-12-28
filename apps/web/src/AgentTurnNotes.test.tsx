// 답 아래 「ㄴ」 줄 (12/28 피드백): 첫 줄은 늘 보이는 정보 줄, 고친 노트는 펼친 채 시작하는 한 줄
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { resultLine } from './AgentChatItems'
import { TurnThread } from './AgentTurnEdits'
import { TurnNotes } from './AgentTurnNotes'
import { qk } from './queries'
import type { TurnNote } from './WorkLog'

const file = 'workbench/notes/talk/a/note.md'
const notes: TurnNote[] = [{ kind: 'note', file }, { kind: 'concept', id: 'planar-graph' }]
const render = (node: ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(qk.notes('p'), [{ file, title: '긴 이름의 노트' }])
  return renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
}

describe('TurnNotes', () => {
  it('펼친 채 시작하고, 노트마다 이름과 툴팁이 있는 링크 칩이다', () => {
    const html = render(<TurnNotes rid="p" notes={notes} />)
    expect(html).toContain('노트 2 ▾')
    expect(html).toContain('aria-expanded="true"')
    expect(html).toContain('title="긴 이름의 노트"')
    expect(html.match(/data-ui="고친 노트 링크"/g)).toHaveLength(2)
  })
  it('접으면 수만 남는다', () => {
    const html = render(<TurnNotes rid="p" notes={notes} start={false} />)
    expect(html).toContain('노트 2 ›')
    expect(html).not.toContain('고친 노트 링크')
  })
  it('노트 목록에 없으면 폴더 이름으로 보인다', () => {
    expect(render(<TurnNotes rid="p" notes={[{ kind: 'note', file: 'workbench/notes/talk/gone/note.md' }]} />)).toContain('title="gone"')
  })
})

describe('TurnThread', () => {
  it('정보 줄이 첫째이고 고친 노트가 그 아래다. 둘 다 없으면 그리지 않는다', () => {
    const chat = { id: 'c', rid: 'p' }
    const html = render(<TurnThread chat={chat} work={{ notes }} info={<b>정보</b>} />)
    expect(html.indexOf('정보')).toBeLessThan(html.indexOf('노트 2'))
    expect(render(<TurnThread chat={chat} work={{}} />)).toBe('')
  })
})

describe('정보 줄의 글', () => {
  const at = '2026-12-28T02:00:00Z'
  it('잘 끝난 차례는 시간만, 실패한 차례는 실패를 함께', () => {
    expect(resultLine({ kind: 'result', at, ok: true, seconds: 42 }, true)).not.toContain('이번 차례 끝')
    expect(resultLine({ kind: 'result', at, ok: false, seconds: 42 }, true)).toContain('이번 차례 실패 · ')
    expect(resultLine({ kind: 'result', at, ok: true, seconds: 42 })).toContain('✓ 이번 차례 끝 · ')
  })
})
