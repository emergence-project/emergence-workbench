import { describe, expect, it } from 'vitest'
import { changedFlags } from '@rw/core'
import { chunksOf, compose, firstPick, hunksOf, linesOf, rebase, sectionsOf, toggle, type Chunk, type Part, type Pick, type Sides } from './mergeText'

const L = (s: string) => (s ? s.split(' ') : [])
const kinds = (cs: Chunk[]) => cs.map((c) => `${c.kind}:${c.base.join('')}|${c.now.join('')}|${c.mine.join('')}`)
const of = (base: string, now: string, mine: string, rule = {}) => chunksOf({ base: L(base), now: L(now), mine: L(mine) }, 0, rule)
const field = { sameField: (a: string, b: string) => a[0] === b[0] }

describe('줄로 견주기', () => {
  it('한쪽만 고친 곳은 저절로 반영하고 안 고친 줄도 모두 남는다', () => {
    const cs = of('a b c d e f', 'a B c d e f', 'a b c d E f')
    expect(kinds(cs)).toEqual(['same:a|a|a', 'now:b|B|b', 'same:cd|cd|cd', 'mine:e|e|E', 'same:f|f|f'])
    expect(compose(cs, []).lines.join(' ')).toBe('a B c d E f')
  })
  it('둘이 다르게 고친 곳은 고를 때까지 처음 글이다', () => {
    const cs = of('a b c', 'a X c', 'a Y c')
    expect(cs[1]!.kind).toBe('clash')
    expect(compose(cs, []).lines).toEqual(L('a b c'))
    expect(compose(cs, ['base', 'now+mine', 'base']).lines).toEqual(L('a X Y c'))
  })
  it('둘이 똑같이 고친 곳은 충돌이 아니다', () => expect(of('a b c', 'a X c', 'a X c')[1]!.kind).toBe('both'))
  it('글과 코드에서는 맞닿은 고침도 한 충돌이고, 칸이 있는 글에서는 칸마다 따로다', () => {
    expect(of('a b c', 'A b c', 'a B c').map((c) => c.kind)).toEqual(['clash', 'same'])
    expect(of('a1 b1 c1', 'a2 b1 c1', 'a1 b2 c1', field).map((c) => c.kind)).toEqual(['now', 'mine', 'same'])
  })
  it('칸이 있는 글: 여러 칸을 고쳐도 겹친 칸만 충돌이다', () =>
    expect(of('a1 b1 c1', 'a2 b2 c1', 'a1 b3 c3', field).map((c) => c.kind)).toEqual(['now', 'clash', 'mine']))
  it('같은 자리에 둘이 더한 줄은 충돌이고 둘 다 넣을 수 있다', () => {
    const cs = of('a b', 'a x b', 'a y b', field)
    expect(cs[1]!.kind).toBe('clash')
    expect(compose(cs, ['base', 'mine+now']).lines).toEqual(L('a y x b'))
  })
  it('토막을 이으면 세 글이 그대로 나온다 (무작위)', () => {
    let seed = 7
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n }
    const edit = (xs: string[]) => { const out = [...xs]; for (let k = 0; k < 3; k++) out.splice(rnd(out.length + 1), rnd(3), ...Array.from({ length: rnd(3) }, () => 'abcdef'[rnd(6)]! + rnd(3))); return out }
    for (let k = 0; k < 400; k++) {
      const base = Array.from({ length: rnd(12) }, () => 'abcdef'[rnd(6)]! + rnd(3)), now = edit(base), mine = edit(base)
      for (const rule of [{}, field]) {
        const cs = chunksOf({ base, now, mine }, 0, rule)
        for (const [side, whole] of [['base', base], ['now', now], ['mine', mine]] as const) expect(cs.flatMap((c) => c[side])).toEqual(whole)
      }
    }
  })
  it('한 번에 견줄 수 없이 긴 글도 바뀐 줄만 짚는다', () => {
    const base = Array.from({ length: 2600 }, (_, i) => `줄 ${i}`), now = base.map((x, i) => (i % 500 === 250 ? `${x} 고침` : x))
    now[0] = '처음'; now[2599] = '끝'
    expect(changedFlags(base, now)).toBeNull()
    expect(hunksOf(base, now).map((h) => h.from)).toEqual([0, 250, 750, 1250, 1750, 2250, 2599])
  })
})

describe('장끼리 짝짓기', () => {
  const p = (name: string, text = name, was?: number): Part => ({ name, lines: L(text), ...(was !== undefined && { was }) })
  const names = (s: Sides) => sectionsOf(s).sections.map((x) => (x.now ?? x.mine ?? x.base)![0])
  it('나만 순서를 바꿨으면 내 순서, 저장본만 바꿨으면 그 순서다', () => {
    const base = [p('a'), p('b'), p('c')]
    expect(names({ base, now: base, mine: [p('c', 'c', 2), p('a', 'a', 0), p('b', 'b', 1)] })).toEqual(['c', 'a', 'b'])
    const r = sectionsOf({ base, now: [p('b'), p('a'), p('c')], mine: [p('a', 'a', 0), p('b', 'b', 1), p('c', 'c', 2)] })
    expect(r.sections.map((x) => x.now![0])).toEqual(['b', 'a', 'c'])
    expect(r.moved).toBe(true)
  })
  it('저장본에서 지운 장은 내가 고치지 않았으면 빠지고, 고쳤으면 충돌이다', () => {
    const base = [p('a', 'a 1'), p('b', 'b 1')], now = [p('a', 'a 1')]
    const cs = (mine: Part[]) => sectionsOf({ base, now, mine }).sections.flatMap((s, i) => chunksOf(s, i, field))
    const quiet = cs([p('a', 'a 1', 0), p('b', 'b 1', 1)])
    expect(compose(quiet, []).lines).toEqual(['a', '1'])
    const clash = cs([p('a', 'a 1', 0), p('b', 'b 1 2', 1)])
    expect(clash.at(-1)).toMatchObject({ kind: 'clash', now: [], mine: ['b', '1', '2'] })
  })
})

describe('제목만 바뀐 장', () => {
  const p = (name: string, text: string, was?: number): Part => ({ name, lines: [name, ...L(text)], ...(was !== undefined && { was }) })
  const count = (base: Part[], now: Part[]) => sectionsOf({ base, now, mine: base.map((x, was) => ({ ...x, was })) }).sections.length
  it('나머지가 똑같은 짝이 하나뿐이면 같은 장이다', () => expect(count([p('a', '1'), p('b', '2')], [p('a', '1'), p('B', '2')])).toBe(2))
  it('짝이 여럿이거나 글도 다르면 짐작하지 않는다', () => {
    expect(count([p('a', '1'), p('b', '1')], [p('A', '1'), p('B', '1')])).toBe(4)
    expect(count([p('a', '1')], [p('A', '2')])).toBe(2)
  })
})

describe('고르기', () => {
  const clash = of('a', 'X', 'Y')[0]!, auto = of('a', 'X', 'a')[0]!
  it('둘 다 넣을 수 있으면 누른 차례로, 아니면 하나만', () => {
    expect(toggle(clash, 'now', 'mine', true)).toBe('now+mine')
    expect(toggle(clash, 'mine', 'now', true)).toBe('mine+now')
    expect(toggle(clash, 'now', 'mine', false)).toBe('mine')
    expect(toggle(clash, 'now+mine', 'now', true)).toBe('mine')
    expect(toggle(clash, 'edited', 'now', true)).toBe('now')
  })
  it('저절로 반영한 것은 뺄 수 있다', () => expect(toggle(auto, firstPick(auto), 'now', true)).toBe('none'))
})

describe('다시 견주기', () => {
  const one = (text: string): Part[] => [{ name: '', lines: L(text) }]
  const redo = (base: string, now: string, mine: string, picks: Pick[], next: string, hand?: (xs: string[]) => string[]) => {
    const { sections } = sectionsOf({ base: one(base), now: one(now), mine: [{ ...one(mine)[0]!, was: 0 }] }), cs = sections.flatMap((s, i) => chunksOf(s, i))
    const r = compose(cs, picks)
    const sides = rebase(cs, r.marks, hand ? hand(r.lines) : r.lines, sections, [''], one(next))
    const again = sectionsOf(sides).sections.flatMap((s, i) => chunksOf(s, i))
    return { again, lines: compose(again, []).lines.join(' ') }
  }
  it('고른 것은 남고 새로 바뀐 곳은 저장본을 따른다', () =>
    expect(redo('a b c d e', 'a X c d e', 'a Y c d e', ['base', 'mine'], 'a X c d E').lines).toBe('a Y c d E'))
  it('고른 곳이 그사이 또 바뀌면 이전 선택으로 덮지 않고 다시 충돌이다', () => {
    const r = redo('a b c', 'a X c', 'a Y c', ['base', 'mine'], 'a Z c')
    expect(r.again.find((c) => c.kind === 'clash')).toMatchObject({ base: ['X'], now: ['Z'], mine: ['Y'] })
  })
  it('고르지 않은 충돌은 그대로 남는다', () =>
    expect(redo('a b c d', 'a X c d', 'a Y c d', [], 'a X c D').again.map((c) => c.kind)).toEqual(['same', 'clash', 'same', 'now']))
  it('직접 고친 글도 남는다', () => expect(redo('a b c d', 'a X c d', 'a Y c d', ['base', 'now'], 'a X c D', (xs) => xs.map((x) => (x === 'X' ? 'H' : x))).lines).toBe('a H c D'))
  it('내가 바꾼 장 순서가 남는다', () => {
    const p = (name: string, was?: number): Part => ({ name, lines: [name], ...(was !== undefined && { was }) })
    const sides = { base: [p('a'), p('b')], now: [p('a'), p('b')], mine: [p('b', 1), p('a', 0)] }
    const { sections } = sectionsOf(sides), cs = sections.flatMap((s, i) => chunksOf(s, i)), r = compose(cs, [])
    const again = sectionsOf(rebase(cs, r.marks, r.lines, sections, ['b', 'a'], [p('a'), p('b'), p('c')]))
    expect(again.sections.map((s) => s.now![0])).toEqual(['b', 'c', 'a'])
  })
})

it('CRLF도 줄로 나눈다', () => expect(linesOf('a\r\nb')).toEqual(['a', 'b']))
