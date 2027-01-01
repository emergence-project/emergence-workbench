import { redo, undo } from '@codemirror/commands'
import { describe, expect, it } from 'vitest'
import type { Transaction, TransactionSpec } from '@codemirror/state'
import { resultState } from './mergeResult'
import { chunksOf, compose, type Pick } from './mergeText'

const open = (base: string, now: string, mine: string) => {
  const L = (s: string) => (s ? s.split(' ') : []), chunks = chunksOf({ base: L(base), now: L(now), mine: L(mine) }), r = compose(chunks, [])
  const m = resultState({ chunks, ...r, words: { say: (i, p) => `${i} ${p}`, keepBase: 'k', label: 'r' }, onChange: () => {}, onSave: () => {} })
  const at = { state: m.state, dispatch: (tr: Transaction) => { at.state = tr.state } }
  const clash = chunks.findIndex((c) => c.kind === 'clash')
  return { at, clash, pick: (pick: Pick) => { at.state = at.state.update(m.pick(at.state, clash, pick)).state }, edit: (t: TransactionSpec) => { at.state = at.state.update(t).state },
    text: () => at.state.doc.toString().split('\n').join(' '), picks: () => m.marks(at.state).map((x) => x.pick), marks: () => m.marks(at.state) }
}

describe('결과 칸', () => {
  it('고른 글로 바뀌고 되돌리면 고름도 되돌아온다', () => {
    const x = open('a b c', 'a X X2 c', 'a Y c')
    x.pick('now'); expect(x.text()).toBe('a X X2 c')
    x.pick('mine+now'); expect(x.text()).toBe('a Y X X2 c')
    expect(x.marks()[2]!.at).toBe(4)
    undo(x.at); expect([x.text(), x.picks()[1]]).toEqual(['a X X2 c', 'now'])
    undo(x.at); expect([x.text(), x.picks()[1]]).toEqual(['a b c', 'none'])
    redo(x.at); expect([x.text(), x.picks()[1], x.marks()[2]!.at]).toEqual(['a X X2 c', 'now', 3])
  })
  it('충돌 자리에 적으면 직접 수정이고, 안 고친 줄에 적으면 고름은 그대로다', () => {
    const x = open('a b c', 'a X c', 'a Y c')
    x.edit({ changes: { from: 0, insert: 'z' } }); expect(x.picks()[1]).toBe('none')
    x.edit({ changes: { from: 3, insert: 'q' } }); expect(x.picks()[1]).toBe('edited')
    expect(x.text()).toBe('za qb c')
  })
  it('앞줄 끝에서 줄을 늘려도 자리가 밀려 따라간다', () => {
    const x = open('a b c', 'a X c', 'a Y c')
    x.edit({ changes: { from: 1, insert: '\nn' } })
    expect([x.marks()[1]!.at, x.picks()[1]]).toEqual([2, 'none'])
    x.pick('now'); expect(x.text()).toBe('a n X c')
  })
  it('지우는 쪽을 고르고, 맨 끝의 토막과 글이 없는 결과도 된다', () => {
    const x = open('a b', 'a', 'a Y')
    x.pick('now'); expect(x.text()).toBe('a')
    x.pick('mine'); expect(x.text()).toBe('a Y')
    const y = open('a', '', 'B')
    y.pick('now'); expect(y.text()).toBe('')
    y.pick('mine'); expect(y.text()).toBe('B')
  })
})
