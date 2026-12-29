// 문서가 없는 화면의 오른쪽 사이드바: 레일의 켜진 단추와 보이는 칸이 같다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AgentSideBody } from './AgentSide'
import { RightRail } from './RightRail'
import { setRightMode, type RightMode } from './rightSide'

const draw = (mode: RightMode) => {
  setRightMode(mode)
  return renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>
    <RightRail fallback={[]} open />
    <AgentSideBody onSaved={() => {}} info={<p>이 화면의 정보</p>} />
  </QueryClientProvider>)
}

describe('문서가 없는 화면의 오른쪽 사이드바', () => {
  it('이 화면에 없는 칸을 골라 둔 채 와도 레일과 칸이 함께 정보를 보인다', () => {
    for (const mode of ['review', 'records', 'info'] as const) {
      const html = draw(mode)
      expect(html).toContain('이 화면의 정보')
      expect(html).not.toContain('에이전트 패널')
      expect(html).toMatch(/rail-btn[^"]* on"[^>]*aria-label="정보"|aria-label="정보"[^>]*rail-btn[^"]* on"/)
    }
  })
})
