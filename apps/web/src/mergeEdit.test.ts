import { describe, expect, it } from 'vitest'
import { merge3, mergeFields, mergeRows } from './mergeEdit'

type Row = { title: string; group?: string }
const T = (...titles: string[]): Row[] => titles.map((title) => ({ title }))
const own = (...rows: [number | undefined, string][]) => rows.map(([was, title]) => ({ ...(was !== undefined && { was }), row: { title } }))
const titles = (r: { rows: { row: Row }[] }) => r.rows.map((x) => x.row.title)
const name = (x: Row) => x.title

describe('고치는 사이 다른 곳에서 바뀐 것과 합치기', () => {
  it('한쪽만 고친 칸은 그쪽 것이고, 둘 다 다르게 고친 칸만 부딪힌 것이다', () => {
    expect(merge3('a', 'a', 'b')).toEqual({ value: 'b', clash: false })
    expect(merge3('a', 'b', 'a')).toEqual({ value: 'b', clash: false })
    expect(merge3('a', 'b', 'b')).toEqual({ value: 'b', clash: false })
    expect(merge3('a', 'b', 'c')).toEqual({ value: 'b', clash: true })
  })
  it('지금과 다른 칸만 보낸다', () => {
    expect(mergeFields({ title: 'a', note: 'x' }, { title: 'b', note: 'x' }, { title: 'a', note: 'y' })).toEqual({ value: { title: 'b', note: 'y' }, changed: { title: 'b' }, clash: [] })
  })
  it('목차를 고치는 사이 더해진 장은 그 자리에 남는다', () => {
    const r = mergeRows(T('1장', '2장'), own([0, '1장'], [1, '두 번째 장'], [undefined, '내 장']), T('1장', '새 장', '2장'), name)
    expect(titles(r)).toEqual(['1장', '새 장', '두 번째 장', '내 장'])
    expect(r.rows.map((x) => x.at)).toEqual([0, 1, 2, undefined])
    expect(r.clash).toEqual([])
  })
  it('내가 뺀 장과 다른 곳에서 뺀 장은 되살리지 않고, 그쪽에서 고친 장을 빼면 알린다', () => {
    expect(titles(mergeRows(T('1', '2', '3'), own([0, '1'], [2, '3']), T('1', '2'), name))).toEqual(['1'])
    const now = [{ title: '1' }, { title: '2', group: 'B' }]
    expect(mergeRows(T('1', '2'), own([0, '1']), now, name).clash).toEqual(['2'])
  })
  it('순서는 바꾼 쪽을 따르고, 이름이 같은 장도 하나씩 짝짓는다', () => {
    expect(titles(mergeRows(T('1', '2', '3'), own([2, '3'], [0, '1'], [1, '2']), T('1', '2', '3'), name))).toEqual(['3', '1', '2'])
    expect(titles(mergeRows(T('1', '2', '3'), own([0, '1'], [1, '2'], [2, '셋']), T('3', '1', '2'), name))).toEqual(['셋', '1', '2'])
    expect(mergeRows(T('같음', '같음'), own([0, '같음'], [1, '같음']), T('같음', '같음', '같음'), name).rows).toHaveLength(3)
  })
})
