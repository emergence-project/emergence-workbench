// 세부정보의 「맡기기」 단추 (명세 123, C4). 누르는 차례는 진짜 서버에 대고 본다 (scripts/shots/verification-check.mjs)
import { canHandOver } from '@rw/core/plugins/verification'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { VerificationBlock } from '../../api/verification'
import { qk } from '../../queries'
import { HandOver } from './HandOver'

const b: VerificationBlock = { doc: 'a.md', note: 'A', n: 0, kind: 'lemma', title: 'L', tags: [], refs: [], body: 'x', line: 1, state: 'none', uses: 0, at: 0 }
const draw = (format2: boolean) => {
  const q = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  q.setQueryData(qk.tasks('r'), { tasks: [], diagnostics: [], rules: '', format2 })
  return renderToStaticMarkup(<QueryClientProvider client={q}><HandOver rid="r" b={b} /></QueryClientProvider>)
}

describe('블록 맡기기 단추', () => {
  it('형식 2를 켠 프로젝트에 있고, 켜지 않았으면 까닭을 보인다', () => {
    expect(draw(true)).toContain('data-ui="블록 맡기기"')
    expect(draw(false)).not.toContain('data-ui="블록 맡기기"')
    expect(draw(false)).toContain('작업 형식 2')
  })
  it('맡긴 적이 없거나, 닫은 작업에서 끝을 보지 못한 블록만 맡긴다', () => {
    expect(canHandOver('none', false)).toBe(true)
    for (const s of ['paused', 'recheck'] as const) expect([canHandOver(s, true), canHandOver(s, false)]).toEqual([true, false])
    for (const s of ['judge', 'checking', 'approved', 'counterexample', 'revise', 'false'] as const) expect(canHandOver(s, true)).toBe(false)
  })
})
