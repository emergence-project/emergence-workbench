import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AppLinkProvider, MemoText } from './memo'
import { PaperOutLinks } from './PdfElsewhere'
import { qk } from './queries'

const papers = [{ key: 'sample2004', title: 'A Sample', eprint: 'math/0000001', doi: '10.0000/Example.2004.001' }]

function render(text: string, chat = true) {
  const client = new QueryClient()
  client.setQueryData(qk.papers, { papers })
  const body = <MemoText text={text} />
  return renderToStaticMarkup(<QueryClientProvider client={client}>{chat ? <AppLinkProvider feedback={false}>{body}</AppLinkProvider> : body}</QueryClientProvider>)
}

describe('대화의 논문 링크 (12/23)', () => {
  it('라이브러리에 없는 논문은 넣기 전 읽기 화면으로', () => {
    const html = render('[글](https://arxiv.org/abs/0000.10001v2) 과 [둘](https://doi.org/10.0000/example.2026.022)')
    expect(html).toContain('href="#/papers/read/0000.10001"')
    expect(html).toContain('href="#/papers/read/10.0000%2Fexample.2026.022"')
    expect(html).not.toContain('_blank')
  })
  it('괄호가 든 DOI는 [이름](주소)로 적어도, 괄호 안에 적어도 닫는 괄호가 번호에 붙지 않는다', () => {
    const id = encodeURIComponent('10.1016/S0021-9800(69)80083-X')
    for (const text of ['[Heawood](https://doi.org/10.1016/S0021-9800(69)80083-X)', '(https://doi.org/10.1016/S0021-9800(69)80083-X)']) {
      const html = render(text)
      expect(html, text).toContain(`href="#/papers/read/${id}"`)
      expect(html.match(/<a /g), text).toHaveLength(1)
    }
  })
  it('라이브러리에 있으면 그 논문으로 (판 번호 · DOI 대소문자가 달라도)', () => {
    for (const url of ['https://arxiv.org/pdf/math/0000001v3', 'https://doi.org/10.0000/example.2004.001']) expect(render(url), url).toContain('href="#/papers/open/sample2004"')
  })
  it('주소를 그대로 적은 링크는 번호로 보이고, 링크가 겹치지 않는다', () => {
    const html = render('[https://arxiv.org/abs/0000.10001](https://arxiv.org/abs/0000.10001)')
    expect(html).toContain('arXiv:0000.10001</a>')
    expect(html.match(/<a /g)).toHaveLength(1)
  })
  it('논문이 아닌 주소와 대화 밖의 글은 외부로', () => {
    expect(render('https://arxiv.org/list/math/recent https://blog.example/post')).not.toContain('#/papers')
    expect(render('https://arxiv.org/abs/0000.10001', false)).toContain('href="https://arxiv.org/abs/0000.10001" target="_blank"')
  })
})

describe('논문 화면에서 외부로 가는 버튼', () => {
  it('있는 곳만큼 보이고, arXiv가 붙인 DOI는 출판사로 보지 않는다', () => {
    const count = (p: { eprint?: string; doi?: string }) => (renderToStaticMarkup(<PaperOutLinks {...p} />).match(/<a /g) ?? []).length
    expect(count({ eprint: '0000.10001', doi: '10.0000/example' })).toBe(2)
    expect(count({ doi: '10.0000/example' })).toBe(1)
    expect(count({ eprint: '0000.10001', doi: '10.48550/arXiv.0000.10001' })).toBe(1)
    expect(count({})).toBe(0)
  })
})
