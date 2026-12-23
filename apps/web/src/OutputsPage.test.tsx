// 작업물 화면 (12/23 검토 outputs-3 · outputs-6): 다시 받기가 실패해도 받아 둔 목록을 그대로 그리고 「다시 읽기」를 둔다.
// 공통만 쓰는 작업의 묶음은 「0개」와 펼 것이 없는 접기 단추를 보이지 않는다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { OutputInbox, OutputList, OutputRow } from './api'
import { OutputsInbox } from './OutputsInbox'
import { OutputsPage } from './OutputsPage'
import { OutputTab } from './OutputTab'
import { qk } from './queries'

const row = (id: string, uses: OutputRow['uses'] = []): OutputRow => ({
  id, folder: `workbench/outputs/${id}/`, name: `${id}.md`, kind: 'report', group: 'file', ext: 'md', state: 'waiting', stored: 'waiting',
  size: 1, total: 1, outsideGit: false, versions: [{ n: 1, by: 'c1', at: '2026-12-23T10:00', size: 1, kept: true, title: '대화 하나' }], uses,
  created: '2026-12-23T10:00', updated: '2026-12-23T10:00', preview: 'text', hash: 'h',
})
const listOf = (outputs: OutputRow[]): OutputList => ({ outputs, size: outputs.length, tidy: { ids: [], size: 0, days: 30 } })

/** 받아 둔 자료(없으면 처음부터)에 다시 받기 실패를 얹는다: react-query는 앞 자료를 남기고 error만 채운다 */
function failing(client: QueryClient, queryKey: readonly unknown[], data?: unknown) {
  if (data !== undefined) client.setQueryData(queryKey, data)
  const q = client.getQueryCache().build(client, { queryKey })
  q.setState({ ...q.state, status: 'error', fetchStatus: 'idle', error: new Error('서버에 닿지 못했습니다') })
}
const render = (client: QueryClient, x: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={client}>{x}</QueryClientProvider>)
const RETRY = 'data-ui="작업물 다시 읽기"'
/** 앱의 기본값처럼 받아 둔 것을 낡았다고 보지 않고, 그리면서 저절로 다시 받지 않는다 (그 순간의 상태를 그대로 그린다) */
const newClient = () => new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false, retryOnMount: false } } })

describe('작업물 화면: 읽기 실패', () => {
  it('자료를 받은 뒤 다시 받기가 실패해도 카드가 남고, 띠에 까닭과 「다시 읽기」가 보인다', () => {
    const client = newClient()
    failing(client, qk.outputs('r'), listOf([row('kept-card')]))
    const html = render(client, <OutputsPage rid="r" />)
    expect(html).toContain('data-ui-item="kept-card.md"')
    expect(html).toMatch(/data-ui="작업물 읽기 오류"[^>]*role="alert"|role="alert"[^>]*data-ui="작업물 읽기 오류"/)
    expect(html).toContain('작업물을 읽지 못했습니다. 서버에 닿지 못했습니다')
    expect(html).toContain(RETRY)
  })

  it('처음부터 실패하면 오류 글과 「다시 읽기」가 보인다', () => {
    const client = newClient()
    failing(client, qk.outputs('r'))
    const html = render(client, <OutputsPage rid="r" />)
    expect(html).toContain('작업물을 읽지 못했습니다. 서버에 닿지 못했습니다')
    expect(html).toContain(RETRY)
    expect(html).not.toContain('data-ui="작업물 카드"')
  })

  it('받은편지함도 같다: 받아 둔 카드를 남기고 띠로 알린다. 처음부터 실패하면 오류 글과 「다시 읽기」', () => {
    const inbox: OutputInbox = { waiting: [{ rid: 'r', output: row('inbox-card') }], places: [{ rid: 'r', title: 'R', waiting: 1, count: 1, size: 1 }] }
    const kept = newClient()
    failing(kept, qk.outputsInbox, inbox)
    const html = render(kept, <OutputsInbox rightOpen={false} onSaved={() => undefined} />)
    expect(html).toContain('data-ui-item="inbox-card.md"')
    expect(html).toContain('role="alert"')
    expect(html).toContain(RETRY)
    const none = newClient()
    failing(none, qk.outputsInbox)
    const first = render(none, <OutputsInbox rightOpen={false} onSaved={() => undefined} />)
    expect(first).toContain('작업물을 읽지 못했습니다.')
    expect(first).toContain(RETRY)
  })

  it('작업물 탭도 읽지 못하면 「다시 읽기」를 둔다', () => {
    const client = newClient()
    failing(client, qk.outputs('r'))
    expect(render(client, <OutputTab rid="r" id="x" focused />)).toContain(RETRY)
  })
})

describe('작업물 화면: 공통만 쓰는 작업의 묶음', () => {
  const use = (ref: string): OutputRow['uses'][number] => ({ kind: 'task', label: `작업 「${ref}」`, ref, task: 'open' })
  const head = (html: string, item: string) => new RegExp(`data-ui="작업물 작업 묶음" data-ui-item="${item}"[^>]*>(.*?)</section>`).exec(html)?.[1] ?? ''

  it('두 작업이 같은 작업물 하나만 쓰면 작업 머리에 「0개」와 접기 단추가 없고 「공통 1개」가 있다', () => {
    const client = newClient()
    client.setQueryData(qk.outputs('r'), listOf([row('both', [use('task-a'), use('task-b')]), row('mine', [use('task-c')])]))
    const html = render(client, <OutputsPage rid="r" />)
    for (const t of ['작업 「task-a」', '작업 「task-b」']) {
      const h = head(html, t)
      expect(h).toContain('공통 1개')
      expect(h).not.toContain('0개')
      // 펼 것이 없다: 누르지 못하고 펴짐 · 접힘을 알리지 않는다
      expect(h).toMatch(/<button[^>]*ob-chat-toggle[^>]*disabled/)
      expect(h).not.toContain('aria-expanded')
    }
    // 자기 카드가 있는 묶음은 지금 그대로다
    const own = head(html, '작업 「task-c」')
    expect(own).toContain('1개')
    expect(own).toMatch(/<button[^>]*ob-chat-toggle[^>]*aria-expanded="true"/)
    expect(own).not.toMatch(/<button[^>]*ob-chat-toggle[^>]*disabled/)
  })
})
