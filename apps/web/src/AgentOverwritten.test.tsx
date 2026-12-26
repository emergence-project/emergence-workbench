import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { WriteCopy } from '@rw/core/contract/research'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { copiesOf, Overwritten } from './AgentOverwritten'
import type { Chat } from './api'
import { qk } from './queries'

const copy = (id: string, file: string, chat?: string): WriteCopy => ({ id, file, at: '2026-12-26T05:00:00.000Z', size: 3, ...(chat && { chat }) })

describe('덮어쓴 파일', () => {
  const all = [copy('4', 'a.py'), copy('3', 'b.py', 'other'), copy('2', 'a.py', 'mine'), copy('1', 'c.py')]

  it('이 대화가 덮어쓴 파일의 사본과, 그 파일을 복원하며 남은 사본만 보인다', () => {
    expect(copiesOf(all, 'mine').map((c) => c.id)).toEqual(['4', '2'])
    expect(copiesOf(all, 'none')).toEqual([])
  })

  const draw = (chat: object, copies: WriteCopy[]) => {
    const client = new QueryClient()
    client.setQueryData(qk.writeCopies('p'), copies)
    return renderToStaticMarkup(<QueryClientProvider client={client}><Overwritten chat={{ id: 'mine', rid: 'p', state: 'done', claims: [], ...chat } as unknown as Chat} none={<i>없음</i>} /></QueryClientProvider>)
  }
  it('줄마다 복원을 두고, 복원하기 전의 내용은 그렇다고 적는다', () => {
    const html = draw({}, all)
    expect(html.match(/data-ui="덮어쓴 파일 복원"/g)).toHaveLength(2)
    expect(html).toContain('복원 전 · ')
  })
  it('사본이 없으면 대신 보일 것을 보인다', () => {
    expect(draw({}, [])).toBe('<i>없음</i>')
  })
})
