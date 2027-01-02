// 계정 동기화 줄 (명세 186 C12): 대화의 글도 내 GitHub로 올라간다는 것을 숨기지 않는다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AccountSync } from './AccountSyncRow'
import { qk } from './queries'

const show = (on: boolean) => {
  const client = new QueryClient()
  client.setQueryData(qk.account, { sync: { on, running: false, at: on ? '2027-01-01T00:00:00.000Z' : null, error: null, note: null, home: null, skipped: [] } })
  return renderToStaticMarkup(<QueryClientProvider client={client}><AccountSync onSaved={() => {}} /></QueryClientProvider>)
}

describe('계정 동기화 줄', () => {
  it('로그인하기 전에도 뒤에도, 대화의 글과 붙인 것이 어디에 얼마마다 올라가는지 보인다', () => {
    for (const on of [false, true]) {
      expect(show(on)).toContain('프로젝트 · 라이브러리 · 논문 · 대화')
      expect(show(on)).toContain('에이전트 대화의 글과 붙인 그림 · 파일(10MB 이하)은 10분마다 설정 저장소에 올리고')
    }
  })
})
