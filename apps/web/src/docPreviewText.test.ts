import { describe, expect, it } from 'vitest'
import { docPreviewText, guessFormat, oneLineText } from './docPreviewText'

describe('docPreviewText (문서 카드 미리보기 글)', () => {
  it('Markdown: 머리말 · 같은 제목 줄 · 표시를 빼고 문단은 줄로 남긴다', () => {
    const src = [
      '---', 'title: Planar graph', 'aliases: [PG]', '---',
      '# Planar graph', '',
      'A graph $G$ is **planar** when it can be drawn ([[Euler formula]], [[Kempe chain|chains]]) [@doe2004].', '',
      '## 정의', '', '- 첫째 *항목*', '1. 둘째 `code`', '> 인용', '![그림](a.png) ![[map.svg]]', '[링크](https://example.com)',
    ].join('\n')
    expect(docPreviewText(src, { title: 'Planar graph' })).toBe([
      'A graph $G$ is planar when it can be drawn (Euler formula, chains).', '',
      '정의', '', '첫째 항목', '둘째 code', '인용', '', '링크',
    ].join('\n'))
  })

  it('수식 안의 * _ 는 건드리지 않고, 따로 선 수식은 제 줄의 한 줄 $…$로', () => {
    expect(docPreviewText('식 $a_1 * b_2 = c^*$ 과\n$$\nx_{i}\n  + y\n$$\n끝', { format: 'md' })).toBe('식 $a_1 * b_2 = c^*$ 과\n$x_{i} + y$\n끝')
  })

  it('수식 한가운데서 자르지 않는다', () => {
    expect(docPreviewText('가나 $x + y + z$', { format: 'md', limit: 8 })).toBe('가나…')
  })

  it('LaTeX: 주석 · 명령을 빼고 제목 · 강조의 글은 남긴다. 수식은 한 줄 $…$로', () => {
    const src = [
      '% ---', '% title: Kempe chain', '% ---',
      '\\section{Kempe chain}', '\\label{sec:k}',
      '\\subsection*{정의}',
      '$K_{ij}(v)$ is the \\emph{component} containing $v$~\\cite{a,b}.',
      '\\begin{itemize}', '\\item one', '\\end{itemize}',
      '\\[ \\chi(G) \\le 5 \\]',
      '\\begin{align}', 'a &= b \\label{e} \\\\', 'c &= d', '\\end{align}',
    ].join('\n')
    expect(guessFormat(src)).toBe('tex')
    expect(docPreviewText(src, { title: 'Kempe chain' })).toBe([
      '정의', '', '$K_{ij}(v)$ is the component containing $v$.', '', 'one', '',
      '$\\chi(G) \\le 5$', '$\\begin{aligned}a &= b \\\\ c &= d\\end{aligned}$',
    ].join('\n'))
  })

  it('\\begin{document}가 있으면 그 안만', () => {
    expect(docPreviewText('\\documentclass{article}\n\\usepackage{x}\n\\begin{document}\n본문\n\\end{document}\n뒤')).toBe('본문')
  })

  it('길면 limit 글자에서 자르고 …', () => {
    const out = docPreviewText('가'.repeat(1000), { limit: 400 })
    expect(out).toHaveLength(401)
    expect(out.endsWith('…')).toBe(true)
  })

  it('한 줄 글: 목록 표시와 링크 주소를 빼고 수식은 남긴다', () => {
    expect(oneLineText('$K$-사슬을 쓴다.\n- 근거: [사슬 노트](a/b/note.md)\n- 다음 단계')).toBe('$K$-사슬을 쓴다. 근거: 사슬 노트 다음 단계')
    expect(oneLineText('')).toBe('')
  })

  it('빈 글은 빈 글', () => {
    expect(docPreviewText('---\ntitle: x\n---\n\n')).toBe('')
  })
  it('머리말이 길어도 YAML이 미리보기로 새지 않는다', () => {
    const fm = '---\n' + Array.from({ length: 200 }, (_, k) => `key${k}: value ${k}`).join('\n') + '\n---\n'
    const out = docPreviewText(fm + '본문 첫 문장입니다.', { format: 'md' })
    expect(out).toContain('본문 첫 문장')
    expect(out).not.toContain('key1')
  })
})
