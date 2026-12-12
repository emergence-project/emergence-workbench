import { describe, expect, it } from 'vitest'
import { recordLocks } from './recordLocks'

describe('기록 카드의 수정 · 삭제 (명세 59)', () => {
  it('답이 없고 열린 기록은 고치고 지운다', () => {
    expect(recordLocks({ answers: [], state: '대기' })).toEqual({ edit: true, remove: true })
    expect(recordLocks({ answers: [], state: null })).toEqual({ edit: true, remove: true })
  })
  it('완료 기록은 지울 수 있지만 고치지 않는다', () => {
    expect(recordLocks({ answers: [], state: '끝냄' })).toEqual({ edit: false, remove: true })
  })
  it('답이 달린 기록은 고치지도 지우지도 않는다', () => {
    expect(recordLocks({ answers: [{ by: 'claude' }], state: '대기' })).toEqual({ edit: false, remove: false })
    expect(recordLocks({ answers: [{ by: 'claude' }], state: '답함' })).toEqual({ edit: false, remove: false })
  })
})
