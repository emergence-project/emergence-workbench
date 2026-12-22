import { describe, expect, it } from 'vitest'
import { renderObsidian } from './ObsidianMarkdown'

describe('증명 접기', () => {
  it('증명 문단부터 □까지를 접는다 (여러 문단·수식 포함)', () => {
    const h = renderObsidian('## 성질\n\n1. **J는 실수다**\n\n**증명.** 첫 줄.\n\n$$\nJ = \\bar J\n$$\n\n그래서 실수다. □\n\n다음 글.')
    expect(h).toMatch(/<details class="ob-proof"><summary>증명<\/summary>\n<p>첫 줄.<\/p>[^]*그래서 실수다. □<\/p>\n<\/details>\n<p>다음 글.<\/p>/)
  })
  it('끝 표시가 없으면 다음 제목 앞까지, 영어 *Proof.*도', () => {
    const h = renderObsidian('*Proof.* Trivial.\n\nMore.\n\n## Examples\n\nx')
    expect(h).toMatch(/<details class="ob-proof"><summary>Proof<\/summary>\n<p>Trivial.<\/p>\n<p>More.<\/p>\n<\/details>\n<h2>Examples<\/h2>/)
  })
  it('\\square 수식으로 끝나도', () => {
    const h = renderObsidian('**Proof.** Done $\\square$\n\nafter')
    expect(h).toMatch(/<\/details>\n<p>after<\/p>/)
  })
  it('증명이 아닌 글은 그대로', () => {
    expect(renderObsidian('증명하기 어렵다.')).not.toContain('details')
  })
})

describe('보통 그림 ![설명](경로)', () => {
  const image = (src: string) => (src.startsWith('..') ? undefined : `/raw/${src}`)
  const caption = '평균 $|\\Delta_{\\alpha}|$ **값** \\label{fig:a_b}'
  it('설명 속 수식의 HTML이 alt 밖으로 나오지 않는다', () => {
    const h = renderObsidian(`글 ![${caption}](a.png) 글`)
    expect(h).toContain('<img src="a.png" alt="평균 |\\Delta_{\\alpha}| 값">')
    expect(h).not.toContain('katex')
  })
  it('설명 속 따옴표와 꺾쇠는 속성을 닫지 못한다', () => {
    const h = renderObsidian('글 ![a" onerror="x $b"<c$ [[d"e]]](a.png)')
    expect(h).toContain('alt="a&quot; onerror=&quot;x b&quot;&lt;c d&quot;e"')
  })
  it('image를 주면 주소를 바꾸고, 그림만 있는 문단은 설명을 단 그림으로 그린다', () => {
    const h = renderObsidian(`![${caption}](a.png)`, { image })
    expect(h).toMatch(/^<figure class="md-fig"><img src="\/raw\/a\.png" alt="[^"<>]*"><figcaption>평균 <span class="katex">[^]*<strong>값<\/strong><\/figcaption><\/figure>/)
    expect(h).not.toContain('label')
    expect(renderObsidian('글 ![b](a.png) 글', { image })).toContain('<p>글 <img src="/raw/a.png" alt="b"> 글</p>')
  })
  it('주소가 없는 그림과 PDF는 이름만 보인다', () => {
    expect(renderObsidian('![b](../a%20b.png)', { image })).toContain('<span class="md-fig-missing">../a b.png</span>')
    expect(renderObsidian('![b](a.pdf)', { image })).toContain('<span class="md-fig-missing">a.pdf</span>')
  })
})
