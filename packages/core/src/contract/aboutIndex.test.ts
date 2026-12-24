import { describe, expect, it } from 'vitest'
import { aboutIndexProblems, aboutPageSections, parseAboutIndex } from './aboutIndex.js'

const pair = (s: string) => ({ ko: s, en: s })
const page = (id: string, x: object = {}) => ({ id, name: pair(id), summary: pair(id), ...x })
const data = (...pages: object[]) => ({ groups: [{ name: pair('묶음'), pages }], tabs: [], fileNames: [], areas: [] })
const index = parseAboutIndex(data(
  page('a', { folders: ['one', 'two'], sections: ['one/b', 'three/x'], drawn: ['one/drawn'] }),
  page('b', { folders: ['three'] }),
))

describe('소개의 쪽 목록 (명세 133)', () => {
  it('적은 차례대로, 그 뒤에 폴더에 새로 넣은 글을 파일 이름 차례로', () => {
    const at = aboutPageSections(index, ['one/drawn', 'one/z', 'one/b', 'two/c', 'one/a', 'three/x', 'three/y'])
    expect(at.get('a')).toEqual(['one/b', 'three/x', 'one/a', 'one/z', 'two/c'])
    // 다른 쪽에 적은 글은 폴더의 쪽에 다시 나오지 않는다
    expect(at.get('b')).toEqual(['three/y'])
  })
  it('파일이 없는 절과 어느 쪽에도 없는 글을 알린다', () => {
    const p = aboutIndexProblems(index, ['one/drawn', 'one/b', 'four/lost'])
    expect(p).toEqual([expect.stringContaining('three/x'), expect.stringContaining('four/lost')])
  })
  it('같은 쪽 · 폴더 · 절을 두 번 적거나 모르는 칸이 있으면 자리와 함께 던진다', () => {
    expect(() => parseAboutIndex(data(page('a', { sections: ['x/y'] }), page('b', { drawn: ['x/y'] })))).toThrow('x/y')
    expect(() => parseAboutIndex(data(page('a', { folders: ['x'] }), page('b', { folders: ['x'] })))).toThrow('폴더가 두 번')
    expect(() => parseAboutIndex(data(page('a', { title: '가' })))).toThrow('groups.0.pages.0')
  })
})
