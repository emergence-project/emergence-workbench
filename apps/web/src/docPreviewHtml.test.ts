import { describe, expect, it } from 'vitest'
import { docPreviewHtml, previewHead } from './docPreviewHtml'

describe('docPreviewHtml (문서 카드 미리보기의 그린 모습)', () => {
  it('머리말과 맨 앞의 같은 제목 줄을 빼고, 제목 · 목록 · 수식을 문서처럼 그린다', () => {
    const src = '---\ntitle: Planar graph\n---\n# Planar graph\n\nA graph $G$ is **planar**.\n\n## 정의\n\n$$\nV - E + F = 2\n$$\n\n- 하나\n- 둘\n'
    const html = docPreviewHtml(src, { title: 'Planar graph' })
    expect(html).not.toContain('title:')
    expect(html).not.toContain('<h1')
    expect(html).toContain('<h2>정의</h2>')
    expect(html).toContain('<strong>planar</strong>')
    expect(html).toContain('<li>하나</li>')
    expect(html).toContain('class="katex-display"')
    expect(html).not.toContain('$')
  })

  it('다른 제목 줄은 남긴다', () => {
    expect(docPreviewHtml('# 개요\n\n본문', { title: '노트' })).toContain('<h1>개요</h1>')
  })

  it('누르는 곳 · 포커스 · id를 남기지 않는다', () => {
    const html = docPreviewHtml('[[Euler formula]] 와 [글](https://example.org) 과 [@key2020]\n\n**증명.** 자명하다. ∎', { options: { cite: () => '1' } })
    expect(html).toContain('Euler formula')
    expect(html).not.toMatch(/<a\b|href=|tabindex=|role=|\sid=/)
  })

  it('노트는 절 번호를 붙여 그린다', () => {
    const html = docPreviewHtml('## 첫 절\n\n글\n\n## 둘째 절\n', { numbered: true })
    expect(html).toContain('<span class="md-secno">1</span>')
    expect(html).toContain('<span class="md-secno">2</span>')
  })

  it('앞부분만 그린다: 줄 끝에서 자르고, 잘린 따로 선 수식은 뺀다', () => {
    const long = `${Array.from({ length: 38 }, (_, i) => `줄 ${i}`).join('\n')}\n$$\na\n+ b\n$$\n끝`
    const head = previewHead(long)
    expect(head.split('\n').length).toBeLessThanOrEqual(40)
    expect(head).not.toContain('$$')
    expect(head.endsWith('줄 37')).toBe(true)
    expect(previewHead(`${'가'.repeat(100)}\n${'나'.repeat(3000)}`).length).toBeLessThanOrEqual(2400)
  })

  it('빈 문서는 빈 미리보기', () => {
    expect(docPreviewHtml('---\ntitle: x\n---\n\n')).toBe('')
  })
})
