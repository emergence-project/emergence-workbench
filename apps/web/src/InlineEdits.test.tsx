// 에이전트 대화 「노트 고침」 줄의 제안 카드 (12/8 사용자 결정 #925 · #928): 그 대화가 진행 중이면 카드를 대화에서 바로 답하고,
// 아니면 「수정 검토에서 보기 ›」 한 줄. 카드는 그 대화가 의견을 맡을 시간을 적는다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { EditList } from '@rw/core/contract/agentEdits'
import type { EditSuggestion } from './api'
import { InlineEdits } from './InlineEdits'
import { qk } from './queries'
import { SuggestionCard } from './SuggestionReview'

const RID = 'p'
const s: EditSuggestion = { id: 's1', key: `note:${RID}:workbench/notes/talk/note.md`, target: { kind: 'note', rid: RID, file: 'workbench/notes/talk/note.md' }, title: 'Talk', before: 'Alpha.', after: 'Alpha, sharper.', by: 'codex', at: '2026-12-08T10:00:00.000Z', chat: 'c1' }
const list: EditList = { reviews: [], attempts: [], suggestions: [s] }
const render = (x: ReactNode) => {
  const client = new QueryClient()
  client.setQueryData(qk.agentEdits(RID), list)
  return renderToStaticMarkup(<QueryClientProvider client={client}>{x}</QueryClientProvider>)
}

describe('대화의 노트 고침 줄에 펼친 제안', () => {
  it('보관하지 않은 대화(진행 중)면 판단 카드를 그대로 두어 대화에서 바로 답한다 (12/9: 쉬는 대화도)', () => {
    const html = render(<InlineEdits rid={RID} files={[s.target.kind === 'note' ? s.target.file : '']} />)
    expect(html).toContain('data-ui="제안"')
    expect(html).toContain('data-ui="제안 받기"')
    expect(html).not.toContain('대화 안 제안 안내')
  })
  it('보관한 대화면 카드 대신 「수정 검토에서 보기 ›」 한 줄', () => {
    const html = render(<InlineEdits rid={RID} files={['workbench/notes/talk/note.md']} archived />)
    expect(html).not.toContain('data-ui="제안"')
    expect(html).toContain('data-ui="대화 안 제안 안내"')
    expect(html).toMatch(/data-ui="대화 안 제안 열기"[^>]*>수정 검토에서 보기 ›/)
  })
  it('기록 칸은 예전처럼 수정 검토 화면으로 가는 한 줄', () => {
    const html = render(<InlineEdits rid={RID} files={['workbench/notes/talk/note.md']} cards={false} />)
    expect(html).toContain('data-ui="기록 안 제안 안내"')
    expect(html).not.toContain('data-ui="제안"')
  })
})

describe('개념노트 고침도 같은 목록 (명세 70 9번)', () => {
  it('라이브러리 대화가 고친 concepts/<id>.md에 대한 제안도 보인다', () => {
    const c: EditSuggestion = { ...s, id: 's2', key: 'concept:planar-graph', target: { kind: 'concept', id: 'planar-graph' }, title: 'Planar graph' }
    const client = new QueryClient()
    client.setQueryData(qk.agentEdits('library'), { reviews: [], attempts: [], suggestions: [c] } satisfies EditList)
    const html = renderToStaticMarkup(<QueryClientProvider client={client}><InlineEdits rid="_library" files={['concepts/planar-graph.md']} cards={false} /></QueryClientProvider>)
    expect(html).toContain('data-ui="기록 안 제안 안내"')
  })
})

describe('제안 카드에서 본문으로 (할 일 38)', () => {
  const card = (x: EditSuggestion) => render(<SuggestionCard s={x} rid={RID} options={{}} />)
  it('문단의 제안에 「노트에서 이 자리로」가 있다', () => {
    expect(card(s)).toContain('data-ui="노트에서 이 자리로"')
  })
  // 12/28 사용자가 고른 시안: 「의견 보내기」를 다른 카드와 같은 「댓글」로
  it('의견을 적는 단추의 이름은 「댓글」이다', () => {
    const button = /<button[^>]*data-ui="제안 의견"[^>]*>/.exec(card(s))?.[0]
    expect(button).toContain('댓글')
    expect(card(s)).not.toContain('의견 보내기')
  })
  it('LaTeX 노트의 제안은 원문 그대로 보인다', () => {
    const html = card({ ...s, target: { kind: 'note', rid: RID, file: 'workbench/topics/a/b/main.tex' }, before: '\\section{*가*}', after: '**나**' })
    expect(html).toContain('<pre class="ae-text">\\section{*가*}</pre>')
    expect(html).toContain('<pre class="ae-text">**나**</pre>')
  })
})

describe('제안 카드의 맡을 시간', () => {
  const card = (x: EditSuggestion) => render(<SuggestionCard s={x} rid={RID} options={{}} />)
  it('그 대화가 아직 맡지 않았으면 그때까지 기다린다고 적는다', () => {
    const until = new Date(2026, 11, 8, 10, 30).toISOString()
    const html = card({ ...s, revising: true, reviseChat: { id: 'c1', rid: RID }, reviseUntil: until })
    expect(html).toContain('10:30까지 그 대화가 맡지 않으면 이 컴퓨터의 에이전트가 고칩니다')
    expect(card({ ...s, revising: true, reviseChat: { id: 'c1', rid: RID } })).not.toContain('까지 그 대화가')
  })
  it('시간 안에 맡지 않아 풀렸으면 그렇다고 적는다', () => {
    expect(card({ ...s, revising: true, reviseReleased: true })).toContain('정한 시간 안에 의견을 맡지 않아')
  })
})
