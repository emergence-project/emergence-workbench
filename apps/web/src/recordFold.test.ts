import { describe, expect, it } from 'vitest'
import { recordOpenKey } from './recordFold'

describe('기록 카드의 딸린 답 펼침', () => {
  it('기억하는 이름은 프로젝트 · 대상 · 기록마다 다르다', () => {
    expect(recordOpenKey('r', 'note-a', 'c-1')).not.toBe(recordOpenKey('r', 'note-b', 'c-1'))
    expect(recordOpenKey('r', 'note-a', 'c-1')).not.toBe(recordOpenKey('q', 'note-a', 'c-1'))
  })
})
