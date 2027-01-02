// 설정 › 동기화의 개인 저장소 줄: 커밋 수가 아니라 GitHub와 글이 다른 파일 수를 보인다 (2027-01-02: 다 올라갔는데 「↑3367」)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RepoSettings } from './ReposPage'
import { qk } from './queries'

const repo = { state: 'ok', branch: 'main', remote: { name: 'origin', shown: 'me/personal', web: null }, upstream: 'origin/main', dirty: 0, untracked: 0, ahead: 3367, behind: 0 }
const row = (o: object) => {
  const client = new QueryClient()
  client.setQueryData(qk.researches, { researches: [] })
  client.setQueryData(qk.personalRepo, { repo, differs: 0, app: null, lastPull: { at: 0, error: null }, lastOk: 0, pushError: null, ...o })
  const html = renderToStaticMarkup(<QueryClientProvider client={client}><RepoSettings /></QueryClientProvider>)
  return html.slice(html.indexOf('data-ui-item="개인 저장소"'))
}

describe('개인 저장소 줄', () => {
  it('앞선 커밋이 있어도 글이 같으면 「같음」이고 주황 점이 없다', () => {
    const html = row({})
    expect(html).toContain('같음')
    expect(html).not.toContain('3367')
    expect(html).not.toContain('turn-dot')
  })
  it('글이 다른 파일이 있으면 그 수와 주황 점', () => {
    const html = row({ differs: 2 })
    expect(html).toContain('다른 파일 2')
    expect(html).toContain('turn-dot')
    expect(html).not.toContain('3367')
  })
  it('세지 못했으면 같다고 하지 않고, 받지 못했으면 그것을 먼저 알린다', () => {
    expect(row({ differs: null })).toContain('읽지 못함')
    expect(row({ lastPull: { at: 0, error: '까닭' } })).toContain('받지 못했습니다: 까닭')
  })
})
