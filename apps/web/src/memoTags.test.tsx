import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Memo, ResearchListItem } from './api'
import { MemoTagMenu, MemoTagPick, NO_TAG, tagPicked, withTag } from './MemoTags'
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
    const draw = (list: Memo[]) => renderToStaticMarkup(<MemoTagPick memos={list} tag={undefined} onPick={() => {}} />)
    expect([...draw(memos).matchAll(/<option[^>]*>([^<]*)/g)].map((x) => x[1])).toEqual(['모두 3', '물음 2', '참고 1', '태그 없음 1'])
    expect(draw([memos[2]!])).toBe('')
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
