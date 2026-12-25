// 명세 138 PR 2c: 상위 폴더가 있으면 하위는 등록하지 않는다. 누가 이기는지와 확인받을 것만 본다
import { describe, expect, it } from 'vitest'
import { heldBy, mergeFolder, removeFolder } from './envFolderMerge.js'
import type { AddedFolder } from './envFolderParts.js'

const r = (path: string): AddedFolder => ({ path, access: 'read' }), w = (path: string): AddedFolder => ({ path, access: 'write' })
const run = (now: AddedFolder[], f: AddedFolder, o: { bad?: string[]; low?: string[]; asked?: boolean } = {}) => mergeFolder(now, f, { bad: (x) => !!o.bad?.includes(x.path), low: (x) => !!o.low?.includes(x.path), ...(o.asked && { asked: true }) })

const plain = { bad: () => false, low: () => false }

describe('겹치는 폴더', () => {
  it('가장 가까운 상위로 판정한다: 「읽기」를 골랐는데 그 상위가 「읽기와 수정」이면 수정할 수 있다고 알리고, 「읽기」 상위가 막는 「읽기와 수정」은 이미 포함됐다고 하지 않는다', () => {
    const a = [r('/a'), w('/a/b')], b = [w('/a'), r('/a/b')]
    expect(run(a, r('/a/b/c'))).toEqual({ list: a, covered: '/a/b', editable: true, merged: [], widened: [] })
    expect(run(a, w('/a/b/c'))).toEqual({ list: a, covered: '/a/b', merged: [], widened: [] })
    expect(run(b, r('/a/b/c'))).toEqual({ list: b, covered: '/a/b', merged: [], widened: [] })
    expect(run(b, w('/a/b/c'))).toEqual({ list: [...b, w('/a/b/c')], merged: [], widened: [] })
    expect([heldBy([...b, w('/a/b/c')], w('/a/b/c'), plain)?.path, heldBy([...a, r('/a/b/c')], w('/a/b'), plain)]).toEqual(['/a/b', undefined])
  })
  it('사이에 남는 폴더가 있으면 그 안의 폴더는 합치지 않는다: 확인 없이 수정할 수 있게 되지 않는다', () => {
    const now = [w('/a/b'), r('/a/b/c')]
    expect(run(now, r('/a'))).toEqual({ list: [...now, r('/a')], merged: [], widened: [] })
    expect(run(now, w('/a'))).toMatchObject({ list: [w('/a')], widened: ['/a/b/c'] })
  })
  it('제거해서 수정할 수 있게 되는 「읽기」 폴더는 확인받는다', () => {
    const out = (now: AddedFolder[], p: string, bad: string[] = []) => removeFolder(now, p, { bad: (x) => bad.includes(x.path), low: () => false }).widened
    expect(out([w('/a'), r('/a/b')], '/a/b')).toEqual(['/a/b'])
    for (const now of [[r('/a'), r('/a/b')], [w('/a'), w('/a/b')], [r('/a/b')], [w('/a'), r('/a/b'), r('/a/b/c')].slice(1)]) expect(out(now, '/a/b')).toEqual([])
    expect(out([w('/a'), r('/a/b'), r('/a/b/c')], '/a/b/c')).toEqual([]); expect(out([w('/a'), r('/a/b')], '/a/b', ['/a'])).toEqual([])
  })
  it('상위가 같거나 더 넓은 접근이면 넣지 않고, 상위가 「읽기」인데 「읽기와 수정」을 추가하면 따로 둔다', () => {
    for (const [up, f] of [[r('/a'), r('/a/b')], [w('/a'), r('/a/b')], [w('/a'), w('/a/b')]] as const) expect(run([up], f)).toEqual({ list: [up], covered: '/a', ...(up.access !== f.access && { editable: true }), merged: [], widened: [] })
    expect(run([r('/a')], w('/a/b'))).toEqual({ list: [r('/a'), w('/a/b')], merged: [], widened: [] })
    expect(run([r('/a')], r('/ab')).list).toHaveLength(2) // 이름만 앞이 같은 폴더
  })
  it('상위를 추가하거나 접근을 넓히면 덮이는 하위를 합치고, 수정할 수 있게 되는 하위는 확인받는다', () => {
    expect(run([r('/a/b'), w('/a/c'), r('/z')], r('/a'))).toEqual({ list: [w('/a/c'), r('/z'), r('/a')], merged: ['/a/b'], widened: [] })
    expect(run([r('/a/b'), w('/a/c')], w('/a'))).toEqual({ list: [w('/a')], merged: ['/a/b', '/a/c'], widened: ['/a/b'] })
    expect(run([r('/a'), w('/a/c'), r('/z')], w('/a'))).toEqual({ list: [w('/a'), r('/z')], merged: ['/a/c'], widened: [] })
  })
  it('접근을 「읽기」로 바꾼 하위도 상위에 합친다. 상위가 「읽기와 수정」이면 확인받는다', () => {
    expect(run([r('/a'), w('/a/b')], r('/a/b'))).toEqual({ list: [r('/a')], covered: '/a', merged: [], widened: [] })
    expect(run([w('/a'), w('/a/b')], r('/a/b'))).toEqual({ list: [w('/a')], covered: '/a', editable: true, merged: [], widened: ['/a/b'] })
  })
  it('쓰이지 않는 상위는 덮지 않고, 「읽기」로 낮춘 상위는 「읽기」로 본다. 쓰이지 않는 하위는 그대로 둔다', () => {
    expect(run([w('/a')], r('/a/b'), { bad: ['/a'] }).covered).toBeUndefined()
    expect(run([w('/a')], w('/a/b'), { low: ['/a'] }).covered).toBeUndefined(); expect(run([w('/a')], r('/a/b'), { low: ['/a'] }).covered).toBe('/a')
    expect(run([r('/a/b')], r('/a'), { bad: ['/a/b'] }).list).toHaveLength(2)
  })
  it('에이전트의 카드: 수정으로 넓어지는 하위는 두고 나머지만 합치며, 있던 접근을 좁히지 않는다', () => {
    expect(run([r('/a/b'), w('/a/c')], w('/a'), { asked: true })).toEqual({ list: [r('/a/b'), w('/a')], merged: ['/a/c'], widened: [] })
    const now = [w('/a'), r('/a/b')]
    for (const f of [r('/a'), r('/a/b'), w('/a/b')]) expect(run(now, f, { asked: true })).toMatchObject({ list: now, widened: [] })
  })
})
