import { describe, expect, it } from 'vitest'
import { addRefs, readRef, refAt, refLink, refsOf, refString, type RefItem } from './refText'

const at = (s: string) => { const caret = s.indexOf('|'); return refAt(s.replace('|', ''), caret) }

describe('@ · [[ 참조', () => {
  it('커서 앞의 @낱말과 [[이름을 찾는다', () => {
    expect(at('@|')).toEqual({ start: 0, end: 1, query: '' })
    expect(at('먼저 @five_c| 읽기')).toEqual({ start: 3, end: 10, query: 'five_c' })
    expect(at('- @notes/five|')).toEqual({ start: 2, end: 13, query: 'notes/five' })
    expect(at('이것은 [[다섯 색 정|')).toEqual({ start: 4, end: 12, query: '다섯 색 정' })
    expect(at('[[다섯|]] 뒤')).toEqual({ start: 0, end: 6, query: '다섯' })
  })
  it('메일 주소 · 닫힌 링크 · 다른 줄은 찾지 않는다', () => {
    for (const s of ['a@b|', '@다섯 색|', '[[다섯]]|', '[[다섯\n|', '글|']) expect(at(s)).toBeNull()
  })
  const note: RefItem = { kind: 'note', key: 'workbench/notes/five/note.md', title: '다섯 색 [정리]' }
  it('고른 것을 글 속 링크로 바꾼다', () => {
    expect(refLink(note, 'r')).toBe('[다섯 색 (정리)](workbench/notes/five/note.md)')
    expect(refLink({ kind: 'concept', key: 'graph/Planar graph (1)', title: '평면 그래프' }, 'r')).toBe('[평면 그래프](#/r/r/c/graph%2FPlanar%20graph%20%281%29)')
    expect(refLink({ kind: 'paper', key: 'heawood1890', title: 'Map colour theorem' })).toBe('[Map colour theorem](#/papers/open/heawood1890)')
    for (const key of ['README.md', 'a b/c.md', 'a/c(1).md']) expect(refLink({ kind: 'file', key, title: key })).toBe(`\`${key}\``)
  })
  it('참고 자료 한 줄로 적고 다시 읽는다', () => {
    expect(refString(note)).toBe(note.key)
    expect(readRef(note.key)).toEqual({ kind: 'note', key: note.key })
    const concept = refString({ kind: 'concept', key: 'graph/planar', title: '평면 그래프', link: 'planar' })
    expect(concept).toBe('[[planar]]')
    expect(readRef(concept)).toEqual({ kind: 'concept', key: 'planar' })
    expect(readRef(refString({ kind: 'paper', key: 'heawood1890', title: 'x' }))).toEqual({ kind: 'paper', key: 'heawood1890' })
    expect(readRef('scripts/five_color.py')).toEqual({ kind: 'file', key: 'scripts/five_color.py' })
    for (const s of ['old-notes/', 'https://a.b/c.pdf', 'notes/a.md (3절만)', '어제 회의']) expect(readRef(s)).toBeNull()
  })
  it('적던 글도 참고 자료로 치고, 참조를 부르던 글자만 남았으면 버린다', () => {
    expect(refsOf({ list: ['a'], typed: ' b ' })).toEqual(['a', 'b'])
    for (const typed of ['', '@', '[[', 'a']) expect(refsOf({ list: ['a'], typed })).toEqual(['a'])
    expect(addRefs(['a'], 'b\n\n c \na')).toEqual(['a', 'b', 'c'])
  })
})
