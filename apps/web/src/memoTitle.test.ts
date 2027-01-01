import { describe, expect, it } from 'vitest'
import { addMemoTag, memoTagFrom, memoTags, memoTitle, removeMemoTag, splitMemo, tagCounts } from './memoTitle'

describe('태그를 더하고 빼기 (1/1)', () => {
  it('첫 줄 끝에 더하고, 이미 있으면 그대로 둔다', () => {
    expect(addMemoTag('회의 준비\n- 순서', '세미나')).toBe('회의 준비 #세미나\n- 순서')
    expect(addMemoTag('회의 준비\n- 순서 #세미나', '세미나')).toBe('회의 준비\n- 순서 #세미나')
  })
  it('첫 줄이 코드 · 수식 · 표 · 가로줄이면 깨지 않게 위에 새 줄로 둔다', () => {
    for (const x of ['```python\na = 1\n```', '$$\nx\n$$', '| a | b |\n| - | - |', '---\n글']) expect(addMemoTag(x, '참고')).toBe(`#참고\n${x}`)
    expect(addMemoTag('- 첫째\n- 둘째', '참고')).toBe('- 첫째 #참고\n- 둘째')
  })
  it('그 태그만 모두 빼고, 이름이 더 긴 태그와 다른 글은 그대로 둔다', () => {
    expect(removeMemoTag('회의 #물음 #물음-2\n  - 들여 쓴 줄\n이 #물음 을 본다\n#물음\n끝', '물음')).toBe('회의 #물음-2\n  - 들여 쓴 줄\n이 을 본다\n끝')
    expect(removeMemoTag('#물음 회의', '물음')).toBe('회의')
    expect(removeMemoTag('#물음', '물음')).toBe('')
  })
  it('더한 것을 빼면 처음 글이다', () => {
    for (const x of ['회의 준비\n- 순서', '```\na\n```', '- 첫째']) expect(removeMemoTag(addMemoTag(x, '참고'), '참고')).toBe(x)
  })
  it('적은 말을 태그 이름으로: 띄어쓰기는 -로, 번호와 쓸 수 없는 글자는 태그가 아니다', () => {
    expect(memoTagFrom(' #다시 볼 것 ')).toBe('다시-볼-것')
    for (const x of ['', '#', '123', '물음?']) expect(memoTagFrom(x)).toBeNull()
  })
  it('태그마다 메모 수를 세어 많은 것부터 보인다', () => {
    expect(tagCounts([{ text: 'a #참고 #참고' }, { text: 'b #물음' }, { text: 'c #물음' }, { text: 'd' }])).toEqual([['물음', 2], ['참고', 1]])
  })
})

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
