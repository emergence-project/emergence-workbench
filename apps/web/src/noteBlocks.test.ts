import { EditorState } from '@codemirror/state'
import { markdown } from '@codemirror/lang-markdown'
import { describe, expect, it } from 'vitest'
import { renderObsidian } from './ObsidianMarkdown'
import { renderNote } from './noteRender'
import { blockPreviews, livePreview } from './conceptLive'

const SRC = '> [!theorem|yellow] On $J$ & more\n> Let $x$ be real.\n> $$\n> x^2 \\ge 0\n> $$\n> #real-number\n<!-- rw-claim: x3f9a -->\n> [!lemma]\n> 글'

describe('노트 블록 그리기', () => {
  for (const [name, draw] of [['개념노트', (s: string) => renderObsidian(s)], ['연구노트', (s: string) => renderNote(s, {})]] as const) {
    it(`${name}: 띠와 글을 그리고 태그 · 이름표를 숨긴다`, () => {
      const h = draw(SRC)
      expect(h.match(/<section class="nb"/g)).toHaveLength(2)
      expect(h).toContain('<section class="nb" data-kind="theorem" data-color="yellow" data-n="0">')
      expect(h).toMatch(/<b class="nb-kind">Theorem<\/b> <span class="nb-title">\(On <span class="katex">[^]*?&amp; more\)<\/span>/)
      expect(h).toContain('<section class="nb" data-kind="lemma" data-n="1">')
      expect(h).not.toMatch(/real-number|rw-claim|\[!|blockquote/)
      expect(h.match(/<section/g)!.length).toBe(h.match(/<\/section>/g)!.length)
    })
  }
  it('머리만 있는 블록과 여러 문단 · 목록이 든 블록', () => {
    expect(renderObsidian('> [!definition] D')).toMatch(/<div class="nb-body"><\/div><\/section>/)
    expect(renderObsidian('> [!definition] D\n>\n> 글\n>\n> - 하나')).toMatch(/<div class="nb-body"><p>글<\/p>\s*<ul>/)
  })
  it('다른 콜아웃은 그대로다', () => {
    expect(renderObsidian('> [!note] 메모\n> 글')).toContain('class="ob-callout" data-type="note"')
  })
  it('제목의 HTML은 글자로 둔다', () => {
    expect(renderObsidian('> [!theorem] <img src=x onerror=1>\n> 글')).not.toContain('<img')
  })
})

describe('편집기의 바로 보기', () => {
  const html = (doc: string) => blockPreviews(EditorState.create({ doc, extensions: [markdown(), livePreview()] })).map((b) => b.html)
  it('블록을 읽기 화면과 같은 모양으로 그린다', () => {
    expect(html(SRC)).toHaveLength(2)
    expect(html(SRC)[0]).toContain('data-kind="theorem"')
  })
  it('블록 안의 그림 · 수식 · 링크 · 굵은 글이 있어도 편집기가 멈추지 않는다', () => {
    const doc = `앞\n\n> [!theorem] T [[Entropy]]\n> **굵게** $x$ \`c\` ![[a.png]]^[각주 $y$] [@key]\n<!-- rw-claim: x3f9a -->\n\n뒤`
    expect(() => EditorState.create({ doc, extensions: [markdown(), livePreview()] })).not.toThrow()
    expect(html(doc)[0]).not.toMatch(/\u0001|\u0003/)
  })
})
