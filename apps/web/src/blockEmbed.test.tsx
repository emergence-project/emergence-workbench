// 끼워 넣은 블록 (명세 123): 읽기 화면 · 편집기에서 원래 블록의 글을 그대로 보이고, 여기서는 고치지 않는다
import { EditorState } from '@codemirror/state'
import { renderToStaticMarkup } from 'react-dom/server'
import { parseNoteBlocks, type PlacedBlock } from '@rw/core'
import { describe, expect, it } from 'vitest'
import { BlockMenuBody, refItems, EmbedMenuBody, tagItems } from './BlockMenu'
import { blockEmbedPreviews } from './conceptLive'
import { renderNote } from './noteRender'

const place = (doc: string, note: string, src: string): PlacedBlock[] => parseNoteBlocks(src).map((b, n) => ({ ...b, doc, note, n }))
const facts = place('facts/note.md', 'Entropy <facts>', '> [!theorem|yellow] SSA\n> Let $\\rho$ be a state [@lieb].\n> $$x \\ge 0 \\label{eq:a}$$\n> #qi\n<!-- rw-claim: aa111 -->\n\n> [!lemma] No label\n> L.\n')
const block = (ref: string) => facts.find((b) => ref.endsWith(`#^${b.label}`)) ?? null
const src = 'See [@first].\n![[Entropy facts#^aa111]]\nAfter.\n\n> [!corollary] Mine\n> C.\n\n![[Gone#^zz999]]\n'

describe('끼워 넣은 블록', () => {
  const html = renderNote(src, { block })
  it('원래 블록의 종류 · 제목 · 글 · 색과 원래 노트 이름을 띠에 보인다', () => {
    const at = html.slice(html.indexOf('data-embed="0"') - 80, html.indexOf('After.'))
    expect(at).toContain('data-kind="theorem"')
    expect(at).toContain('data-color="yellow"')
    expect(at).toContain('(SSA)')
    expect(at).toMatch(/<header class="nb-head">.*nb-from[^>]*>Entropy &lt;facts&gt;<.*<\/header>/s)
    expect(at).not.toMatch(/#qi|aa111 -->|katex-error|<p>\s*<section/)
  })
  it('이 노트의 블록 차례(data-n)를 밀지 않는다', () => {
    expect([...html.matchAll(/data-n="(\d+)"/g)].map((m) => m[1])).toEqual(['0'])
    expect(html.match(/data-embed="/g)).toHaveLength(2)
  })
  it('찾지 못한 블록은 그렇다고 적고, 목록을 아직 못 읽었으면 이름만 보인다', () => {
    expect(html).toMatch(/nb-gone[\s\S]*블록을 찾을 수 없음[\s\S]*Gone/)
    expect(renderNote(src, { block: () => undefined })).not.toContain('블록을 찾을 수 없음')
  })
  it('끼워 넣은 글 속의 인용에도 차례대로 번호를 붙인다', () => {
    expect(html).toMatch(/data-keys="first"[^>]*>\[1\]/)
    expect(html).toMatch(/data-keys="lieb"[^>]*>\[2\]/)
  })
  it('편집기도 같은 모양으로 그리고 자리는 그 줄이다', () => {
    const [e] = blockEmbedPreviews(EditorState.create({ doc: src }).doc.toString(), { block })
    expect(src.slice(e!.from, e!.to)).toBe('![[Entropy facts#^aa111]]')
    expect(e!.html).toContain('nb-from')
  })
  it('⋯ 메뉴에는 원래 블록 열기와 끼워 넣기 제거만 있다', () => {
    const menu = renderToStaticMarkup(<EmbedMenuBody open={() => {}} remove={() => {}} close={() => {}} />)
    expect([...menu.matchAll(/more-menu-label">([^<]+)/g)].map((m) => m[1])).toEqual(['원래 블록 열기', '끼워 넣기 제거'])
    expect(renderToStaticMarkup(<EmbedMenuBody remove={() => {}} close={() => {}} />)).not.toContain('원래 블록 열기')
  })
})

describe('다른 노트의 블록을 참조로 고르기', () => {
  const mine = parseNoteBlocks('> [!corollary] Mine\n> C.\n> Uses: [[Old name#^aa111]]\n')
  const far = facts.map((b) => ({ ...b, rid: 'p' }))
  let out: string | null = null
  const edit = (f: (s: string) => string | null) => { out = f('> [!corollary] Mine\n> C.\n> Uses: [[Old name#^aa111]]\n') }
  const others = { doc: 'main/note.md', blocks: far, label: async () => 'nn222' }
  it('이미 참조한 것은 노트 이름이 바뀌었어도 켜짐으로 보이고, 누르면 뺀다', async () => {
    const items = refItems(mine, 0, edit, true, others)
    expect(items.map((i) => [i.label, i.note, i.checked])).toEqual([['SSA', 'Entropy <facts>', true], ['No label', 'Entropy <facts>', false]])
    await items[0]!.onClick()
    expect(parseNoteBlocks(out!)[0]!.refs).toEqual([])
  })
  it('태그는 다른 노트가 쓰는 것도 고른다', () => {
    expect(tagItems(mine, 0, edit, others).map((i) => [i.label, i.checked])).toEqual([['qi', false]])
  })
  it('블록이 많으면 앞의 12개와 찾기 칸을 보인다', () => {
    const many = { ...others, blocks: place('b/note.md', 'B', Array.from({ length: 15 }, (_, i) => `> [!lemma] L${i}\n> x.\n`).join('\n')).map((b) => ({ ...b, rid: 'p' })) }
    const show = (o: typeof others) => renderToStaticMarkup(<BlockMenuBody blocks={mine} n={0} page="refs" setPage={() => {}} close={() => {}} edit={edit} canLabel others={o} />)
    expect(show(many).match(/>L\d+</g)).toHaveLength(12)
    expect(show(many)).toContain('제목이나 노트 이름으로 찾기')
    expect(show(others)).not.toContain('제목이나 노트 이름으로 찾기')
  })
  it('이름표가 없던 블록은 그 노트에 이름표를 붙인 뒤 가리킨다', async () => {
    await refItems(mine, 0, edit, true, others)[1]!.onClick()
    expect(parseNoteBlocks(out!)[0]!.refs).toEqual(['Old name#^aa111', 'Entropy <facts>#^nn222'])
  })
})
