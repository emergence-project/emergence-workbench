import { describe, expect, it } from 'vitest'
import { heavySentence, heavyTyped, objectParticle } from './ask-heavy.js'

const target = { ko: 'notes/a.md 삭제', en: 'deleting notes/a.md' }

describe('무거운 허락의 문장 (12/9 할 일 31)', () => {
  it('받침에 맞는 조사를 붙인다', () => {
    expect(objectParticle('삭제')).toBe('를')
    expect(objectParticle('실행')).toBe('을')
    expect(objectParticle('a.md')).toBe('을(를)')
    expect(heavySentence(target, 'ko')).toBe('사용자는 notes/a.md 삭제를 허용합니다')
    expect(heavySentence(target, 'en')).toBe('The user allows deleting notes/a.md')
  })
  it('빈칸 · 끝 마침표만 고르고 다른 글자는 그대로 견준다', () => {
    expect(heavyTyped(target, ' 사용자는  notes/a.md 삭제를 허용합니다. ')).toBe('사용자는 notes/a.md 삭제를 허용합니다')
    expect(heavyTyped(target, 'The user allows deleting notes/a.md')).toBe('The user allows deleting notes/a.md')
    for (const bad of [undefined, '', '사용자는 notes/b.md 삭제를 허용합니다', 'the user allows deleting notes/a.md', '사용자는 notes/a.md 삭제을 허용합니다']) expect(heavyTyped(target, bad), String(bad)).toBeUndefined()
  })
})
