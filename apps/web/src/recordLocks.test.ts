import { describe, expect, it } from 'vitest'
import { canEditRecord, deleteHint } from './recordLocks'

const answer = { by: 'claude' }

describe('기록 카드의 수정 (명세 59)', () => {
  it('답이 없고 열린 기록만 고친다', () => {
    expect(canEditRecord({ answers: [], state: '대기' })).toBe(true)
    expect(canEditRecord({ answers: [], state: null })).toBe(true)
    expect(canEditRecord({ answers: [], state: '끝냄' })).toBe(false)
    expect(canEditRecord({ answers: [answer], state: '대기' })).toBe(false)
    expect(canEditRecord({ answers: [answer], state: '답함' })).toBe(false)
  })
})

describe('지우기 전에 묻는 글 (12/26)', () => {
  it('답이 없으면 되돌릴 수 없다는 말과 남는 것만', () => {
    expect(deleteHint([{ answers: [] }], '원문은 남습니다.')).toBe('되돌릴 수 없습니다. 원문은 남습니다.')
  })
  it('함께 지워지는 답의 수를 모두 더해 말한다', () => {
    expect(deleteHint([{ answers: [answer, answer] }, { answers: [] }, { answers: [answer] }], '원문은 남습니다.')).toBe('되돌릴 수 없습니다. 달린 답 3개도 함께 지워집니다. 원문은 남습니다.')
  })
  it('앱의 안내 줄(작업으로 전환)은 답으로 세지 않는다 (12/28)', () => {
    expect(deleteHint([{ answers: [{ by: '앱' }] }], '원문은 남습니다.')).toBe('되돌릴 수 없습니다. 원문은 남습니다.')
    expect(deleteHint([{ answers: [answer, { by: '앱' }] }], '원문은 남습니다.')).toContain('달린 답 1개도')
  })
})
