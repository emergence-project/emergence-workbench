import { describe, expect, it } from 'vitest'
import { memoTags, memoTitle, splitMemo } from './memoTitle'

describe('메모의 제목과 태그', () => {
  it('제목은 첫 줄이고, 태그와 목록 · 제목 표시는 뺀다', () => {
    expect(memoTitle('회의에서 할 이야기 #세미나\n- 순서')).toBe('회의에서 할 이야기')
    expect(memoTitle('\n\n# 큰 제목\n글')).toBe('큰 제목')
    expect(memoTitle('- 첫 할 일\n- 둘째')).toBe('첫 할 일')
  })
  it('태그뿐인 줄은 건너뛰고, 태그뿐인 메모는 그대로 보인다', () => {
    expect(memoTitle('#세미나 #발표\n순서 정하기')).toBe('순서 정하기')
    expect(memoTitle('#세미나')).toBe('#세미나')
    expect(memoTitle('')).toBe('')
  })
  it('태그는 띄어쓰기 뒤의 #말이고 한 번씩만 센다', () => {
    expect(memoTags('#세미나 준비 #talk-2\n다시 #세미나')).toEqual(['세미나', 'talk-2'])
  })
  it('번호 · 제목 표시 · 주소 속 #은 태그가 아니다', () => {
    expect(memoTags('# 제목\n#123 확인\nhttps://example.com/a#part C#')).toEqual([])
  })
  it('크게 볼 때 첫 줄은 제목 · 태그로 올리고 나머지는 본문이다. 목록이나 긴 문단으로 시작하면 그대로 둔다', () => {
    expect(splitMemo('회의 #세미나\n\n- 순서 #발표')).toEqual({ title: '회의', tags: ['세미나'], rest: '- 순서 #발표' })
    for (const x of ['- 첫째\n- 둘째', '#세미나', '가'.repeat(81)]) expect(splitMemo(x)).toEqual({ tags: [], rest: x })
  })
})
