import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Memo, ResearchListItem } from './api'
import { MemoTagMenu, MemoTagPick, NO_TAG, RestTags, tagPicked, tagRow, withTag } from './MemoTags'
import { MemoPlaces } from './MoveMemo'

const memo = (id: string, text: string, done = false): Memo => ({ id, date: '2027-01-01', time: '09:00', text, done, hash: id })
const memos = [memo('a', '하나 #물음'), memo('b', '둘 #물음 #참고'), memo('c', '셋')]
const ids = (tag: string | undefined) => withTag(memos, tag).map((m) => m.id)

describe('메모를 태그로 골라 보기 (1/1)', () => {
  it('고른 태그의 메모만, 「태그 없음」은 태그가 없는 메모만, 모두는 그대로', () => {
    expect(ids('물음')).toEqual(['a', 'b'])
    expect(ids(NO_TAG)).toEqual(['c'])
    expect(ids(undefined)).toEqual(['a', 'b', 'c'])
  })
  it('고른 태그가 메모에서 사라지면 모두로 돌아간다', () => {
    expect(tagPicked(memos, '물음')).toBe('물음')
    expect(tagPicked([memos[2]!], '물음')).toBeUndefined()
    expect(tagPicked([memos[2]!], NO_TAG)).toBeUndefined()
  })
  it('고르기에는 적은 태그와 수만 있고, 태그가 하나도 없으면 그리지 않는다', () => {
    const draw = (list: Memo[], tag?: string) => renderToStaticMarkup(<MemoTagPick memos={list} tag={tag} onPick={() => {}} />)
    const chips = (html: string) => [...html.matchAll(/aria-pressed="(\w+)"[^>]*><span class="pop-chip-t">([^<]*)/g)].map((x) => `${x[2]}${x[1] === 'true' ? ' (켜짐)' : ''}`)
    expect(chips(draw(memos))).toEqual(['모두 (켜짐)', '물음 2', '참고 1', '태그 없음 1'])
    expect(chips(draw(memos, NO_TAG))).toEqual(['모두', '물음 2', '참고 1', '태그 없음 1 (켜짐)'])
    expect(draw([memos[2]!])).toBe('')
  })
  it('태그 띠는 한 줄에 드는 만큼만 보이고, 들지 않은 것을 고르면 「모두」 바로 뒤로 당긴다', () => {
    const w = [40, 60, 60, 60, 60, 60]
    expect(tagRow(w, 0, 360, 4)).toEqual([0, 1, 2, 3, 4, 5]) // 딱 들면 「+n」이 없다
    expect(tagRow(w, 0, 359, 4)).toEqual([0, 1, 2, 3, 4])
    expect(tagRow(w, 0, 268, 4)).toEqual([0, 1, 2]) // 44 + 64 + 64 + 「+n」 56 = 228, 하나 더면 292
    expect(tagRow(w, 2, 268, 4)).toEqual([0, 1, 2]) // 보이는 것을 고르면 차례가 그대로
    expect(tagRow(w, 5, 268, 4)).toEqual([0, 5, 1])
    expect(tagRow([40, 60], 0, 268, 4, true)).toEqual([0, 1]) // 재지 않은 나머지가 있으면 「+n」의 자리를 남긴다
    expect(tagRow([40, 150, 60], 0, 120, 4)).toEqual([0, 1]) // 좁아도 둘은 남긴다
  })
  it('「+n」 메뉴에는 나머지 태그가 모두 있다', () => {
    const rest = Array.from({ length: 15 }, (_, i) => ({ tag: `태그${i}`, name: `태그${i}`, n: 1 }))
    expect(renderToStaticMarkup(<RestTags rest={rest} onPick={() => {}} />).match(/role="menuitemradio"/g)).toHaveLength(15)
  })
  it('「+ 태그」 메뉴는 이 메모의 태그를 켜짐으로 보인다', () => {
    const html = renderToStaticMarkup(<MemoTagMenu text="둘 #참고" all={memos} busy={false} onText={() => {}} />)
    expect([...html.matchAll(/aria-checked="(\w+)"/g)].map((x) => x[1])).toEqual(['false', 'true'])
  })
})

it('메모 옮기기 창은 열 수 있는 프로젝트의 기록과 피드백 제안을 보이고, 이름으로 찾는다', () => {
  const projects = [{ id: 'p', title: '센서', available: true }, { id: 'q', title: '없는 저장소', available: false }] as ResearchListItem[]
  const places = (find: string) => [...renderToStaticMarkup(<MemoPlaces projects={projects} find={find} to={{ kind: 'feedback' }} onPick={() => {}} />).matchAll(/aria-pressed="(\w+)"[^>]*data-ui-item="(\w+)"/g)].map((x) => `${x[2]} ${x[1]}`)
  expect(places('')).toEqual(['p false', 'feedback true'])
  expect(places('센')).toEqual(['p false'])
  expect(places('없는')).toEqual([])
})
