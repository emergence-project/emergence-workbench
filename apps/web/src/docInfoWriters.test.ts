import { describe, expect, it } from 'vitest'
import { writersText } from './DocInfo'

describe('노트 정보의 「쓴 이」 (명세 156 C3)', () => {
  it('에이전트는 이름, 사람은 「나」로 한 번씩, 쓴 차례대로', () => {
    const writers = [{ name: 'Claude', agent: true }, { name: '홍길동', agent: false }, { name: 'hong', agent: false }, { name: 'Codex', agent: true }]
    expect(writersText({ commit: null, uncommitted: false, writers })).toBe('Claude, 나, Codex')
  })
  it('기록이 없으면 칸을 숨긴다', () => {
    expect(writersText({ commit: null, uncommitted: true })).toBeUndefined()
    expect(writersText(null)).toBeUndefined()
  })
})
