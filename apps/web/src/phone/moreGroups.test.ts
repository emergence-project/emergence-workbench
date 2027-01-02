import { describe, expect, it } from 'vitest'
import type { MoreItem } from '../parts/MoreMenu'
import { moreGroups } from './moreGroups'

const row = (label: string, heading?: string): MoreItem => ({ label, ...(heading && { heading }), onClick: () => undefined })
const seen = (g: ReturnType<typeof moreGroups>) => g.map((x) => [x.head, ...x.rows.map((r) => r.label)])
const common = [row('찾기')]

describe('폰 ⋯ 시트의 묶음', () => {
  it('이름 붙은 묶음이 없으면 한 목록이다', () => {
    expect(seen(moreGroups([row('가')], common))).toEqual([[undefined, '가', '찾기']])
    expect(seen(moreGroups([], common))).toEqual([[undefined, '찾기']])
  })
  it('heading마다 나누고, 이름 없는 줄은 앞 묶음에 붙는다. 어디에나 있는 일은 끝의 「더」에', () => {
    expect(seen(moreGroups([row('가', 'A'), row('나'), row('다', 'B'), row('라', 'B')], common))).toEqual([['A', '가', '나'], ['B', '다', '라'], ['더', '찾기']])
  })
  it('글을 보는 화면은 글에 하는 일이 맨 위다', () => {
    expect(seen(moreGroups([row('PDF')], common, { name: '이 노트', rows: [row('대화')] }))).toEqual([['이 노트', '대화', 'PDF'], ['더', '찾기']])
  })
})
