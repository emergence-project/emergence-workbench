// 답 속 [이름](주소) 링크는 링크 하나 · ↗ 하나 (12/23 피드백 15:56)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AppLinkProvider, MemoText } from './memo'
import { qk } from './queries'

const PR = 'https://github.com/someone/sample/pull/1468'
const CHAT = '2026-12-23-aaaa0001', FEEDBACK = '2026-12-23 15:56 에이전트'

const view = (text: string) => {
  const client = new QueryClient()
  client.setQueryData(qk.agentChatList(), { chats: [{ id: CHAT, title: '전수 확인', pr: { url: PR } }] })
  client.setQueryData(qk.feedbackAll, { entries: [{ key: FEEDBACK, text: '글' }] })
  return renderToStaticMarkup(<QueryClientProvider client={client}><AppLinkProvider feedback><MemoText text={text} /></AppLinkProvider></QueryClientProvider>)
}
const hrefs = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]*)"/g)].map((m) => m[1])
const marks = (html: string) => html.split('ext-mark').length - 1
const plain = (html: string) => html.replace(/<[^>]+>/g, '')

describe('답 속 링크', () => {
  it.each([
    ['번호만', '#1468', '#1468'],
    ['이름에 번호 없음', `[고침](${PR})`, '고침'],
    ['이름이 번호', `[#1468](${PR})`, '#1468'],
    ['이름에 번호', `[PR #1468](${PR})`, 'PR #1468'],
    ['이름이 주소', `[${PR}](${PR})`, PR],
  ])('%s: 링크 하나, ↗ 하나', (_, text, shown) => {
    const html = view(text)
    expect(hrefs(html)).toEqual([PR])
    expect(marks(html)).toBe(1)
    expect(plain(html)).toBe(shown)
  })

  it('이름 속 번호가 달라도 적힌 주소로 간다', () => {
    expect(hrefs(view('[#1468](https://example.com/a)'))).toEqual(['https://example.com/a'])
  })

  it.each([
    ['대화 id', CHAT],
    ['코드로 적은 대화 id', `\`${CHAT}\``],
    ['피드백 키', FEEDBACK],
    ['논문 주소', '논문 https://arxiv.org/abs/2401.00001'],
  ])('이름 속 %s는 안쪽 링크가 되지 않고 적힌 글 그대로다', (_, name) => {
    const html = view(`[${name}](https://example.com/a)`)
    expect(hrefs(html)).toEqual(['https://example.com/a'])
    expect(plain(html)).toBe(name.replace(/`/g, ''))
  })

  it('논문 화면으로 가는 링크도 이름 속 번호로 링크를 또 만들지 않는다', () => {
    const html = view('[논문 #1468](https://arxiv.org/abs/2401.00001)')
    expect(hrefs(html)).toHaveLength(1)
    expect(marks(html)).toBe(0)
  })

  it('굵은 글 속 링크 · 코드 · 수식도 굵은 글 밖과 같게 그린다 (12/27 피드백 01:02)', () => {
    const app = view('**볼 수 있습니다: [인수인계 글 열기](#/docs/doc/.agents/notes/a.md).**')
    expect(hrefs(app)).toEqual(hrefs(view('[인수인계 글 열기](#/docs/doc/.agents/notes/a.md)')))
    expect(hrefs(app)).toHaveLength(1)
    expect(plain(app).replace(/\u2060/g, '')).toBe('볼 수 있습니다: 인수인계 글 열기.')
    expect(app).toMatch(/<strong>.*<a .*<\/strong>/)
    expect(hrefs(view(`**고침: [PR](${PR})**`))).toEqual([PR])
    expect(hrefs(view(`**고침: ${PR}**`))).toEqual([PR])
    const rich = view('**파일 `*.ts` 와 $T^*$**')
    expect(rich).toMatch(/<strong>.*<code.*class="katex".*<\/strong>/)
    expect(plain(rich)).not.toContain('**')
  })

  it('웹 링크 이름의 굵은 글 속 번호는 안쪽 링크가 되지 않는다', () => {
    expect(hrefs(view('[**고침 #1468**](https://example.com/a)'))).toEqual(['https://example.com/a'])
  })

  it('이름 속 굵은 글 · 코드 · 수식은 그대로 그린다', () => {
    const html = view(`[**굵게** \`code\` $x$](${PR})`)
    expect(html).toMatch(/<strong>(<span>)?굵게(<\/span>)?<\/strong>/)
    expect(html).toContain('<code class="memo-code">code</code>')
    expect(html).toContain('class="katex"')
    expect(hrefs(html)).toEqual([PR])
  })

  it('이름 밖의 대화 id · 번호 · 주소는 지금처럼 링크다', () => {
    expect(hrefs(view(`${CHAT} · #1468 · https://example.com/a`))).toHaveLength(3)
  })
})
