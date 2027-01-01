// 「수정 검토」의 한 목록 (12/27): 아직 넣지 않은 제안과 이미 들어간 고침을 함께 세고, 본문의 차례로 번호를 매기고, 한 차례의 것끼리 묶는다
import { describe, expect, it } from 'vitest'
import type { EditHunk, EditReview, EditSuggestion } from './api'
import { pairBlocks, segmentsOf, weavable } from './diffWeave'
import { byChat, countOf, foldedOf, foldName, groupsOf, heldKey, inOrder, itemsOf, nextOf, notesOf, openKeys, openName, seenKey } from './reviewItems'
import { sourceFlow } from './reviewPlace'

const target = { kind: 'note' as const, rid: 'p', file: 'workbench/notes/n/note.md' }
const hunk = (id: string, base: string, current: string): EditHunk => ({ id, b0: 0, b1: 1, c0: 0, c1: 1, base, current })
const review = (hunks: EditHunk[], bundles: EditReview['bundles']): EditReview => ({ key: 'k', target, title: 'N', hash: 'h', since: '', updated: '', agents: [], notes: [], hunks, bundles })
const held = (id: string, chat: string | undefined, at: string): EditSuggestion => ({ id, key: 'k', target, title: 'N', before: `${id} 전`, after: `${id} 후`, at, ...(chat && { chat }) })
const rv = review([hunk('0', '가', '가 고침'), hunk('1', '', '새 문단'), hunk('2', '나', '나 고침')], [
  { id: 'c1|1', kind: 'chat', chat: 'c1', at: '2026-12-27T08:00:00.000Z', notes: [], hunks: ['0', '1'] },
  { id: 'c1|2', kind: 'chat', chat: 'c1', at: '2026-12-27T09:00:00.000Z', notes: [], hunks: ['2'] },
])

describe('제안 목록', () => {
  it('제안마다 하나로 센다: 묶음이나 노트의 수가 아니다', () => {
    expect(countOf([held('a', 'c1', '')], [{ changes: 3 }, { changes: 2 }])).toBe(6)
  })
  it('번호는 본문의 차례이고, 본문에 없는 것은 온 차례로 뒤에 온다', () => {
    const items = itemsOf([held('a', undefined, ''), held('b', undefined, '')], [rv]), [e0, e1, e2] = items.slice(2).map((x) => x.id)
    expect(inOrder(items, [e1!, 'b', e0!]).map((x) => x.id)).toEqual([e1, 'b', e0, 'a', e2])
  })
  it('하나를 정해 자리 번호가 당겨져도 남은 고침의 이름은 그대로다', () => {
    const name = (r: EditReview) => new Map(itemsOf([], [r]).map((x) => [x.after, x.id]))
    const later = review([hunk('0', '', '새 문단'), hunk('1', '나', '나 고침')], [])
    for (const [after, id] of name(later)) expect(name(rv).get(after)).toBe(id)
  })
  it('왼쪽 화면의 ⋯에는 대화마다 한 묶음이다: 같은 대화의 여러 차례를 모으고, 대화 밖의 것은 종류마다 하나다 (명세 156 PR 4)', () => {
    const gs = byChat(groupsOf(itemsOf([held('b', 'c2', '2026-12-27T08:30:00.000Z'), held('d', undefined, ''), held('e', undefined, '')], [rv])))
    expect(gs.map((g) => [g.chat, g.items.length, g.bundles.length])).toEqual([['c2', 1, 0], [undefined, 2, 0], ['c1', 3, 2]])
  })
  it('에이전트가 같은 제안을 다시 쓰면 본 것으로 치지 않는다 (C11)', () => {
    expect(seenKey({ id: 'a', after: '가' })).toBe(seenKey({ id: 'a', after: '가' }))
    expect(seenKey({ id: 'a', after: '나' })).not.toBe(seenKey({ id: 'a', after: '가' }))
  })
  it('원문은 제안의 자리에서 끊고 나머지 글은 모두 남긴다. 지운 문단은 앞 문단 뒤에, 없는 글은 빠진다 (C11)', () => {
    const gone = { ...hunk('1', '지운 글', ''), prev: '가 고침' }
    const items = itemsOf([{ ...held('a', undefined, ''), before: '끝 문단' }, held('none', undefined, '')], [review([hunk('0', '가', '가 고침'), gone], [])])
    const name = new Map(items.map((x) => [x.id, x.after || '지움']))
    expect(sourceFlow('# 제목\n\n가 고침\n\n그대로\n\n끝 문단\n', items).map((p) => ('text' in p ? p.text : `[${name.get(p.id)}]`))).toEqual(['# 제목', '[가 고침]', '[지움]', '그대로', '[a 후]'])
  })
  it('똑같은 문단이 여럿이면 제안이 적은 차례의 문단에 놓는다 (1/2)', () => {
    const flow = (nth: number) => sourceFlow('가\n\n그림\n\n나\n\n그림\n', itemsOf([{ ...held('a', undefined, ''), before: '그림', after: '', twin: { nth, of: 2 } }], [])).map((p) => ('text' in p ? p.text : '[a]'))
    expect(flow(0)).toEqual(['가', '[a]', '나\n\n그림'])
    expect(flow(1)).toEqual(['가\n\n그림\n\n나', '[a]'])
  })
  it('한 대화의 같은 차례에 낸 제안은 노트에 들어갔든 아니든 한 묶음이다', () => {
    const items = itemsOf([held('a', 'c1', '2026-12-27T08:30:00.000Z'), held('b', 'c2', '2026-12-27T08:30:00.000Z'), held('c', 'c2', '2026-12-27T08:31:00.000Z'), held('d', undefined, '')], [rv])
    expect(groupsOf(items).map((g) => g.items.map((x) => x.after))).toEqual([['a 후', '가 고침', '새 문단'], ['b 후', 'c 후'], ['d 후'], ['나 고침']])
    expect(groupsOf(items)[0]).toMatchObject({ chat: 'c1', bundles: [{ b: { id: 'c1|1' } }] })
  })
  describe('개념노트의 제안은 하나만 펼친다 (12/28)', () => {
    const concept = { kind: 'concept' as const, id: 'c' }
    const part = (id: string, name: string): EditSuggestion => ({ ...held(id, 'c1', '2026-12-27T08:30:00.000Z'), target: concept, before: '## Properties', after: `## Properties\n\n1. **${name}.** Text.`, add: { seq: 0, side: 'after' } })
    const three = itemsOf([part('a', 'One'), part('b', 'Two'), part('c', 'Three')], [])
    it('고른 것, 고르지 않았으면 첫째만 펼친다. 하나뿐이거나 연구노트면 접지 않는다', () => {
      expect([...foldedOf(three, null)]).toEqual(['b', 'c'])
      expect([...foldedOf(three, 'c')]).toEqual(['a', 'b'])
      expect(foldedOf(three.slice(0, 1), null).size).toBe(0)
      expect(foldedOf(itemsOf([held('a', 'c1', ''), held('b', 'c1', '')], []), null).size).toBe(0)
    })
    it('접힌 제안의 이름은 새로 넣는 글의 것이다', () => {
      expect(three.map(foldName)).toEqual(['One', 'Two', 'Three'])
    })
    it('펼친 제안은 이름이 있을 때만 번호 옆에 보인다: 첫머리를 되풀이하지 않는다', () => {
      const plain = itemsOf([{ ...held('p', 'c1', ''), target: concept, before: 'Old text.', after: 'New text.' }], [])[0]!
      expect(foldName(plain)).toBe('New text.')
      expect([openName(plain), openName(three[0]!)]).toEqual([undefined, 'One'])
    })
    it('같은 차례에 이미 들어간 고침(빈 틀)과 묶지 않는다', () => {
      const made = { ...rv, target: concept }
      expect(groupsOf(itemsOf([part('a', 'One')], [made])).map((g) => g.items.length)).toEqual([1, 2, 1])
    })
  })
  it('정한 뒤에는 바로 뒤의 제안으로, 끝이었으면 앞의 제안으로 간다', () => {
    const flat = ['a', 'b', 'c'].map((id) => ({ id }))
    expect(nextOf(flat, ['a'])).toBe('b')
    expect(nextOf(flat, ['c'])).toBe('b')
    expect(nextOf(flat, ['a', 'b'])).toBe('c')
    expect(nextOf(flat, ['a', 'b', 'c'])).toBeNull()
  })
  it('왼쪽 화면은 들어간 고침과 기다리는 제안을 노트마다 모으고, 제안만 있는 노트는 뒤에 온다 (12/28)', () => {
    const row = (key: string, changes: number) => ({ key, target, title: key, since: '', updated: '', agents: [], changes, bundles: 1 })
    const list = { reviews: [row('k', 3), row('m', 2)], suggestions: [{ ...held('z', undefined, ''), key: 'other', title: 'O' }, held('a', undefined, '')] }
    expect(notesOf(list).map((n) => [n.key, n.count, n.rows.length, n.held.map((s) => s.id)])).toEqual([['k', 4, 1, ['a']], ['m', 2, 1, []], ['other', 1, 0, ['z']]])
  })
  it('기다리는 제안에 고쳐 쓰던 글은 남은 글로 보이지 않는다', () => {
    const s = held('a', undefined, '')
    expect(openKeys([rv], [s])).toEqual(['k', heldKey(s)])
  })
})

const words = (s: string) => s.split(' ')
describe('본문에 섞어 보이기', () => {
  it('바뀐 구간: 바꿈 · 더하기 · 빼기', () => {
    expect(segmentsOf({ a: [false, true, false, true], b: [false, true, true, false] })).toEqual([{ a0: 1, a1: 2, b0: 1, b1: 3 }, { a0: 3, a1: 4, b0: 4, b1: 4 }])
    expect(segmentsOf({ a: [false], b: [false] })).toEqual([])
  })
  it('절반 넘게 바뀌면 섞지 않되, 글이 그대로 남고 더하기만 했으면 섞는다', () => {
    expect(weavable({ a: [true, true, false], b: [true, true, false] })).toBe(false)
    expect(weavable({ a: [false, false, false], b: [false, false, false, true, true, true, true] })).toBe(true)
  })
  it('닮은 문단끼리 짝짓고, 새 문단과 지운 문단은 제자리에 홀로 둔다', () => {
    const a = [words('a b c d'), words('x y z w')], b = [words('a b c e'), words('p q r s'), words('x y z w')]
    expect(pairBlocks(a, b)).toEqual([[0, 0], [-1, 1], [1, 2]])
    expect(pairBlocks([words('a b c')], [words('p q r')])).toEqual([[0, -1], [-1, 0]])
    expect(pairBlocks([], [words('p')])).toEqual([[-1, 0]])
  })
})
