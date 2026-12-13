// 인용한 논문의 문헌노트 행동 (12/12 시안 3판, Mac 확인에서 조건이 거꾸로였던 것)
import { describe, expect, it } from 'vitest'
import { citedNoteAction } from './Materials'

describe('인용한 논문 › 문헌노트 행동', () => {
  it('정보 칸 목록은 만들지 않고, 문헌노트가 있을 때만 글자 링크', () => {
    expect(citedNoteAction({ inInfo: true, hasNote: false, canCreate: true })).toBeNull()
    expect(citedNoteAction({ inInfo: true, hasNote: true, canCreate: true })).toBe('link')
  })
  it('원고(.tex) 붙박이 칸은 그대로 만들기 단추', () => {
    expect(citedNoteAction({ inInfo: false, hasNote: false, canCreate: true })).toBe('create')
    expect(citedNoteAction({ inInfo: false, hasNote: true, canCreate: true })).toBe('create')
    expect(citedNoteAction({ inInfo: false, hasNote: false, canCreate: false })).toBeNull()
  })
})
