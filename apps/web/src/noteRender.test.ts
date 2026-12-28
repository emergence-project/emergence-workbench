import { describe, expect, it } from 'vitest'
import { pieceRenderer, renderNote, renderNoteFigure } from './noteRender'

describe('shared read and split note renderer', () => {
  it('uses whole-document numbering with resolved references and no KaTeX label error', () => {
    const html = renderNote(String.raw`See \eqref{b}.

$$\begin{equation}a=1\label{a}\end{equation}$$

$$\begin{equation}b=2\label{b}\end{equation}$$`, {})
    expect(html).toContain('See (2).')
    expect(html).not.toContain('katex-error')
    expect(html).not.toContain('\\label')
    expect(html.match(/class="katex-tag"/g)).toHaveLength(2)
  })

  it('wraps only the section numbers the app adds, so a selected heading still maps to the source', () => {
    const html = renderNote('## Notation and Conventions\n\nText.\n\n## 3. Own number\n\n```\n## not a heading\n```\n\n### Sub', {})
    expect(html).toMatch(/<h2[^>]*><span class="md-secno">1<\/span> Notation and Conventions<\/h2>/)
    expect(html).toMatch(/<h2[^>]*>3\. Own number<\/h2>/)
    expect(html).toMatch(/<h3[^>]*><span class="md-secno">2\.1<\/span> Sub<\/h3>/)
  })

  it('gives a paragraph drawn on its own no section, equation or figure number, since it does not know its place in the note', () => {
    const eq = String.raw`$$\begin{equation}b=2\label{b}\end{equation}$$`, sub = String.raw`$$\begin{subequations}\begin{align}c&=3\\d&=4\end{align}\end{subequations}$$`
    const note = `## One\n\n## Two\n\n## Three\n\n${eq}\n\n${sub}\n\n![caption](a.svg)`, draw = pieceRenderer(note, {})
    expect(draw('## Three')).toMatch(/<h2[^>]*>Three<\/h2>/)
    expect(draw(eq)).not.toContain('katex-tag')
    expect(draw(eq)).not.toContain('katex-error')
    expect(draw(sub)).not.toContain('katex-tag')
    expect(draw('![caption](a.svg)')).toContain('<figcaption>caption</figcaption>')
    // References still use the numbers of the whole note, and the whole note keeps its numbers
    expect(draw(String.raw`See \eqref{b}.`)).toContain('See (1).')
    expect(draw(note)).toBe(renderNote(note, {}))
    expect(draw(note)).toContain('<span class="md-secno">3</span> Three')
  })

  it('keeps wrapping later section numbers after a heading inside a quote', () => {
    const html = renderNote('## Intro\n\n> ## Quoted\n\n## Method\n\n### Step', {})
    expect(html).toMatch(/<h2[^>]*><span class="md-secno">2<\/span> Method<\/h2>/)
    expect(html).toMatch(/<h3[^>]*><span class="md-secno">2\.1<\/span> Step<\/h3>/)
  })

  it('keeps figures, footnotes and citation numbers consistent with the current draft', () => {
    const html = renderNote('[@new] [@old]\n\n![caption](parts.svg)\n\nText^[footnote]. <!-- hidden -->', { cite: () => '99' }, (name) => `/asset/${name}`)
    expect(html).toContain('>[1]</a>')
    expect(html).toContain('>[2]</a>')
    expect(html).toContain('src="/asset/parts.svg"')
    expect(html).toContain('<b class="md-figno">그림 1.</b>')
    expect(html).toContain('<sup class="md-fn" title="footnote">1</sup>')
    expect(html).toContain('<ol class="md-fns"><li>footnote</li></ol>')
    expect(html).not.toContain('hidden')
  })

  it('uses a compact file widget for PDF figures only during live editing', () => {
    const figure = { n: '1', file: 'figure.pdf', caption: 'caption' }
    expect(renderNoteFigure(figure, {}, (name) => `/asset/${name}`)).toContain('<canvas')
    const live = renderNoteFigure(figure, {}, (name) => `/asset/${name}`, true)
    expect(live).not.toContain('<canvas')
    expect(live).toContain('md-fig-missing')
    expect(live).toContain('figure.pdf')
    expect(live).toContain('그림 1.')
  })

  it('finds a figure paragraph target in the figure library: bare names there, file names in the note folder first', () => {
    const figure = (name: string) => (name === 'disk' ? { url: '/lib/disk.pdf', pdf: true } : name === 'ring' ? { url: '/lib/ring.png', pdf: false } : undefined)
    const html = renderNote('![원판 \\label{fig: d}](disk)\n\n![고리](ring)\n\n![로컬](local.png)\n\n그림 \\ref{fig: d}', { figure }, (name) => `/asset/${name}`)
    expect(html).toContain('<canvas class="md-fig-pdf" data-src="/lib/disk.pdf"')
    expect(html).toContain('<img src="/lib/ring.png"')
    expect(html).toContain('<img src="/asset/local.png"')
    expect(html).toContain('<b class="md-figno">그림 1.</b> 원판')
    expect(html).toContain('그림 1</p>')
  })
})

describe('그림 문단이 아닌 그림의 주소', () => {
  const asset = (name: string) => `/asset?name=${encodeURIComponent(name)}`
  const src = (text: string) => /<img[^>]* src="([^"]*)"/.exec(renderNote(text, {}, asset))?.[1]
  it('문장 속 그림과 이름에 빈칸이 있는 그림도 노트의 그림 주소로 연다', () => {
    expect(src('글 속 ![점](dot.png) 끝')).toBe(asset('dot.png'))
    expect(src('글 속 ![점](../../outputs/2026-12-22-plot/a.svg) 끝')).toBe(asset('../../outputs/2026-12-22-plot/a.svg'))
    expect(src('![진폭](<../../outputs/2026-12-22-plot/감쇠 진폭 (2).svg>)')).toBe(asset('../../outputs/2026-12-22-plot/감쇠 진폭 (2).svg'))
  })
  it('바깥 주소와 앱의 주소는 그대로 둔다', () => {
    for (const url of ['https://example.com/a.png', '/api/figures/file?id=a.png']) expect(src(`글 속 ![점](${url}) 끝`)).toBe(url)
  })
})
