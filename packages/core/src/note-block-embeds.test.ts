import { describe, expect, it } from 'vitest'
import { blockEmbeds, blockRefTo, expandBlockEmbeds, findBlock, parseNoteBlocks, removeBlockEmbed, type PlacedBlock } from './note-blocks.js'
import { markdownToLatex } from './md-latex.js'

const A = 'Text.\n\n> [!theorem|yellow] Strong subadditivity\n> Let $\\rho$ be a state.\n> $$x \\ge 0$$\n> Uses: [[#^dd111]]\n> #entropy\n<!-- rw-claim: aa111 -->\n'
const place = (doc: string, note: string, src: string): PlacedBlock[] => parseNoteBlocks(src).map((b, n) => ({ ...b, doc, note, n }))
const all = [...place('a/note.md', 'Entropy facts', A), ...place('b/note.md', 'Main', '> [!lemma] Local\n> L.\n<!-- rw-claim: bb222 -->\n')]

describe('끼워 넣은 블록 (명세 123)', () => {
  it('한 줄에 혼자 있는 ![[노트#^이름표]]만 끼워 넣기로 읽는다', () => {
    const src = 'We use\n![[Entropy facts#^aa111]]\nand ![[x#^aa111]] inline.\n\n```\n![[y#^aa111]]\n```\n<!--\n![[z#^aa111]]\n-->\n![[fig.png]]\n![[#^bb222]]\n'
    expect(blockEmbeds(src).map((e) => e.ref)).toEqual(['Entropy facts#^aa111', '#^bb222'])
    expect(blockEmbeds(src).map((e) => src.slice(e.from, e.to))).toEqual(['![[Entropy facts#^aa111]]', '![[#^bb222]]'])
  })

  it('이름표로 찾는다: 노트 이름이 바뀌어도 이름표가 하나뿐이면 찾고, 여럿이면 이름이 맞는 것만', () => {
    expect(findBlock(all, 'Entropy facts#^aa111', 'b/note.md')?.title).toBe('Strong subadditivity')
    expect(findBlock(all, 'Old name#^aa111', 'b/note.md')?.doc).toBe('a/note.md')
    expect(findBlock(all, '#^bb222', 'b/note.md')?.title).toBe('Local')
    expect(findBlock(all, '#^bb222', 'a/note.md')).toBeNull()
    expect(findBlock(all, 'Main#^zz999', 'a/note.md')).toBeNull()
    const copied = [...all, ...place('c/note.md', 'Copy', A)]
    expect(findBlock(copied, 'Copy#^aa111', 'b/note.md')?.doc).toBe('c/note.md')
    expect(findBlock(copied, 'Old name#^aa111', 'b/note.md')).toBeNull()
  })

  it('가리키는 글을 만든다: 같은 노트면 이름표만, 링크에 쓸 수 없는 글자는 뺀다', () => {
    expect(blockRefTo(all[0]!, 'b/note.md')).toBe('Entropy facts#^aa111')
    expect(blockRefTo(all[0]!, 'a/note.md')).toBe('#^aa111')
    expect(blockRefTo({ ...all[0]!, note: 'A [x] | #1' }, 'b/note.md')).toBe('A x 1#^aa111')
  })

  it('PDF에서는 원래 블록의 글이 theorem 환경으로 나오고, 없는 블록은 그렇다고 적는다', () => {
    const src = 'We use\n![[Entropy facts#^aa111]]\nhere.\n\n![[Gone#^zz999]]\n'
    const tex = markdownToLatex(expandBlockEmbeds(src, (ref) => findBlock(all, ref, 'b/note.md'), (note) => `Block not found: ${note}`))
    expect(tex).toContain('\\begin{theorem}[{Strong subadditivity}]')
    expect(tex).toContain('x \\ge 0')
    expect(tex).not.toMatch(/entropy|aa111|dd111|Uses/)
    expect(tex).toContain('Block not found: Gone')
    expect(tex).toMatch(/We use[\s\S]*begin\{theorem\}[\s\S]*end\{theorem\}[\s\S]*here\./)
  })

  it('끼워 넣기를 뺀다. 그 사이 글이 바뀌었으면 고치지 않는다', () => {
    const src = 'a\n\n![[X#^aa111]]\n\nb\n\n![[Y#^bb222]]\n'
    expect(removeBlockEmbed(src, 0, 'X#^aa111')).toBe('a\n\nb\n\n![[Y#^bb222]]\n')
    expect(removeBlockEmbed(src, 1, 'Y#^bb222')).toBe('a\n\n![[X#^aa111]]\n\nb\n')
    expect(removeBlockEmbed(src, 0, 'Y#^bb222')).toBeNull()
    expect(removeBlockEmbed('a\n![[X#^aa111]]\nb', 0, 'X#^aa111')).toBe('a\nb')
  })
})
