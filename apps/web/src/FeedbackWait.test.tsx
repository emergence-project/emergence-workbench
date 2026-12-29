// 「기다리는 PR」 줄과 행동 줄 (명세 145, C4 · C5): 단추는 「합치기 요청」 하나, 대화 이름이 링크, 요청한 뒤에는 단추와 주황이 꺼진다
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { FeedbackWait } from '@rw/core/contract/feedback'
import { canAsk, WaitFoot, WaitLead, WaitRow, type WaitState } from './FeedbackWait'

const made: FeedbackWait = { number: 12, title: '기록 캐시', url: 'https://example.org/pull/12', state: 'open', ci: 'passed', risk: true, chat: { id: 'c1', title: '캐시 고치기' }, sent: false }
const wait = (over: Partial<FeedbackWait> = {}): WaitState => ({ key: 'k', query: { data: { ...made, ...over } } as WaitState['query'] })
const draw = (w: WaitState) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}><WaitLead n={12} wait={w} /><WaitRow n={12} wait={w} /><WaitFoot wait={w} /></QueryClientProvider>)

describe('다른 PR을 기다리는 보고서', () => {
  it('대화 이름을 누르면 그 대화가 열리고, 단추는 「합치기 요청」 하나다', () => {
    const html = draw(wait())
    expect(html).toContain('href="#/agent/c1"')
    expect(html).not.toContain(made.url)
    expect(html.match(/<button/g)).toHaveLength(1)
    expect(html).toContain('합치기 요청')
    expect(html).toContain('바로 합쳐지지 않습니다.')
  })

  it('앱의 대화가 만들지 않은 PR이면 PR의 주소를 열고 단추가 없다', () => {
    const w = wait({ chat: undefined })
    const html = draw(w)
    expect(html).toContain(`href="${made.url}"`)
    expect(html).not.toContain('<button')
    expect(canAsk(w)).toBe(false)
  })

  it('요청한 뒤에는 단추 대신 「요청했습니다.」가 보이고 주황이 꺼진다', () => {
    const html = draw(wait({ sent: true }))
    expect(html).not.toContain('<button')
    expect(html).toContain('요청했습니다.')
    expect(html).toContain('<b class="pale">')
    expect(draw(wait())).not.toContain('pale')
  })

  it('합쳐졌거나 닫힌 PR에는 요청하지 않는다', () => {
    expect([canAsk(wait({ state: 'merged' })), canAsk(wait({ state: 'closed' }))]).toEqual([false, false])
    expect(draw(wait({ state: 'merged' }))).not.toContain('<button')
  })
})
