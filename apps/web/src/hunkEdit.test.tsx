import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { hunkScopes, useHunkEdit } from './hunkEdit'

const h = (base: string, section?: string, prev?: string) => ({ base, ...(section && { section }), ...(prev && { prev }) })

describe('수정 검토에서 적던 글', () => {
  it('다른 곳을 승인하거나 되돌려도 남은 곳의 이름은 그대로다', () => {
    const [, b, c] = hunkScopes('n1', [h('첫 문단'), h('둘째 문단'), h('', '남은 것', '앞 문단')])
    expect(hunkScopes('n1', [h('둘째 문단'), h('', '남은 것', '앞 문단')])).toEqual([b, c])
  })
  it('글이 같은 두 곳과 다른 노트의 같은 글은 이름이 겹치지 않는다', () => {
    const two = hunkScopes('n1', [h('같음'), h('같음')])
    expect(new Set([...two, ...hunkScopes('n2', [h('같음')])]).size).toBe(3)
  })
  it('처음에는 닫혀 있다', () => {
    const Show = () => { const e = useHunkEdit('s', '지금 글'); return <p>{String(e.text)} {String(e.moved)}</p> }
    expect(renderToStaticMarkup(<Show />)).toBe('<p>null false</p>')
  })
})
