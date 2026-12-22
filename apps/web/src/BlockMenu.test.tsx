// 노트 블록의 ⋯ 메뉴 (명세 123): 무엇이 보이고, 고르면 노트의 글이 어떻게 바뀌나
import { renderToStaticMarkup } from 'react-dom/server'
import { parseNoteBlocks } from '@rw/core'
import { describe, expect, it } from 'vitest'
import { BlockMenuBody, refItems, tagFrom, tagItems } from './BlockMenu'

const src = '> [!definition] State\n> A state.\n> #entropy\n\n> [!theorem|yellow] SSA\n> Text.\n> Uses: [[Other note#^zz111]]\n> #qi\n'
const blocks = parseNoteBlocks(src)
const run = (edit: (s: string) => string | null) => { out = edit(src) }
let out: string | null = null

describe('블록의 ⋯ 메뉴', () => {
  it('첫 화면에 종류 · 태그 · 참조 · 하이라이트가 이 차례로 있고, 고른 색을 보인다', () => {
    const html = renderToStaticMarkup(<BlockMenuBody blocks={blocks} n={1} page="main" setPage={() => {}} close={() => {}} edit={run} canLabel />)
    const at = ['종류', '태그', '참조', '하이라이트'].map((x) => html.indexOf(`>${x}<`))
    expect(at.every((x) => x >= 0)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    expect(html).toContain('Theorem')
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1)
  })

  it('태그: 이 블록의 것은 켜짐, 노트의 다른 태그는 꺼짐. 누르면 붙고 떨어진다', () => {
    const items = tagItems(blocks, 1, run)
    expect(items.map((i) => [i.label, i.checked])).toEqual([['qi', true], ['entropy', false]])
    items[1]!.onClick()
    expect(parseNoteBlocks(out!)[1]!.tags).toEqual(['qi', 'entropy'])
    items[0]!.onClick()
    expect(parseNoteBlocks(out!)[1]!.tags).toEqual([])
  })

  it('새 태그: 빈칸은 - 로, 쓸 수 없는 글자는 받지 않는다', () => {
    expect(tagFrom(' #Strong subadditivity ')).toBe('Strong-subadditivity')
    expect(tagFrom('얽힘 엔트로피')).toBe('얽힘-엔트로피')
    expect(tagFrom('a/b')).toBeNull()
    expect(tagFrom('  ')).toBeNull()
  })

  it('참조: 이 노트의 다른 블록과, 다른 노트를 가리키는 지금 참조를 보인다', () => {
    const items = refItems(blocks, 1, run, true)
    expect(items.map((i) => [i.label, i.checked])).toEqual([['State', false], ['Other note', true]])
    items[0]!.onClick()
    const [def, thm] = parseNoteBlocks(out!)
    expect(thm!.refs).toEqual(['Other note#^zz111', `#^${def!.label}`])
    items[1]!.onClick()
    expect(parseNoteBlocks(out!)[1]!.refs).toEqual([])
  })

  it('이름표를 붙이지 않는 노트(개념노트)에서는 이름표가 있는 블록만 고를 수 있다', () => {
    expect(refItems(blocks, 1, run, false)[0]).toMatchObject({ label: 'State', disabled: true })
  })
})
