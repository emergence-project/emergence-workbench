import { describe, expect, it } from 'vitest'
import { chatFold } from './talkFold'

describe('chatFold (자동 처리를 켠 항목의 맡은 대화, 12/25)', () => {
  const me = { kind: 'one', item: { kind: 'user' } }, answer = { kind: 'answer' }, proc = { kind: 'proc' }, edit = { kind: 'one', item: { kind: 'edit' } }
  it('지시 · 답만 글로 세어 마지막 두 글부터 보인다', () => {
    // 지시 · 과정 · 고친 파일 · 답 · 지시 · 과정 · 고친 파일 · 답: 마지막 지시(4)부터
    expect(chatFold([me, proc, edit, answer, me, proc, edit, answer])).toEqual({ start: 4, older: 2 })
    expect(chatFold([me, proc, answer, me, proc])).toEqual({ start: 2, older: 1 })
  })
  it('앱이 넣은 지시는 글로 세지 않는다', () => {
    expect(chatFold([me, answer, { kind: 'one', item: { kind: 'user', auto: true } }, answer])).toEqual({ start: 1, older: 1 })
  })
  it('글이 둘 이하면 접지 않는다', () => {
    expect(chatFold([proc, me, proc, edit, answer])).toEqual({ start: 0, older: 0 })
    expect(chatFold([])).toEqual({ start: 0, older: 0 })
  })
})
