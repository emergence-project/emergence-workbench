// 「다시 확인」이 붙은 블록의 견주어 보기 (명세 123): 칠하는 것과 누르는 차례는 화면에서 본다 (scripts/shots/verification-check.mjs)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { ApprovedTexts } from '@rw/core/contract/verification'
import type { VerificationBlock } from '../../api/verification'
import { qk } from '../../queries'
import { BlockDetail } from './BlockPane'

const block = (label: string, x: Partial<VerificationBlock>): VerificationBlock => ({ doc: 'a.md', note: 'A', n: 0, kind: 'lemma', title: label, label, tags: [], refs: [], body: `now ${label}`, line: 1, state: 'none', uses: 0, at: 0, ...x })
const blocks = [block('aaaaa', { state: 'recheck', refs: ['#^bbbbb', '#^ccccc'], claim: { task: 't', id: 'C-01' } }), block('bbbbb', {}), block('ccccc', {}), block('ddddd', { kind: 'definition' })]
const html = (old: ApprovedTexts['blocks'], b = blocks[0]!) => {
  const q = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  q.setQueryData(qk.verificationApproved('r', 't', 'C-01'), { blocks: old })
  return renderToStaticMarkup(<QueryClientProvider client={q}><BlockDetail rid="r" b={b} data={{ blocks, tagNames: {} }} /></QueryClientProvider>)
}

it('바뀐 블록은 승인한 글과 지금 글을 겹쳐 보이고, 하나씩 볼 수도 있다', () => {
  const h = html([{ label: 'aaaaa', body: 'approved text' }])
  expect(h).toMatch(/data-ui="견주어 보기 고르기"[\s\S]*aria-checked="true"[^>]*>변경사항<[\s\S]*지금 글[\s\S]*승인한 글/)
  expect(h).toContain('approved text')
})
it('바뀐 참조는 그 카드 안에 견주어 보이고, 정의를 거쳐 이어진 것도 참조에 더한다', () => {
  const h = html([{ label: 'bbbbb', body: 'approved b' }, { label: 'ddddd', body: 'approved d' }])
  expect(h).not.toContain('견주어 보기 고르기')
  expect(h).toContain('approved b')
  expect(h).toContain('approved d')
  expect(h).not.toContain('now ccccc')
  expect(h).toContain('· 3')
})
it('승인한 글을 찾지 못하면 그렇다고 알리고 지금 글을 보인다', () => {
  const h = html([{ label: 'aaaaa' }])
  expect(h).toContain('승인한 때의 글을 찾지 못함')
  expect(h).toContain('now aaaaa')
  expect(h).not.toContain('견주어 보기 고르기')
})
it('다시 확인이 아니면 지금 글만 보인다', () => {
  expect(html([{ label: 'aaaaa', body: 'approved text' }], { ...blocks[0]!, state: 'approved' })).not.toContain('approved text')
})
