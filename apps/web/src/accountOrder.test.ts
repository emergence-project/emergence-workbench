import { describe, expect, it } from 'vitest'
import { merged, ordered } from './accountOrder'

describe('기기별 계정 표의 줄 순서', () => {
  it('저장한 순서를 따르고, 새 줄은 끝에, 사라진 줄은 뺀다', () => {
    expect(ordered(['a', 'b', 'c'], [])).toEqual(['a', 'b', 'c'])
    expect(ordered(['a', 'b', 'new'], ['b', 'gone', 'a'])).toEqual(['b', 'a', 'new'])
  })
  it('지금 보이지 않는 줄의 순서도 남긴다', () => {
    expect(merged(['b', 'a'], ['a', 'off', 'b'])).toEqual(['b', 'a', 'off'])
  })
})
