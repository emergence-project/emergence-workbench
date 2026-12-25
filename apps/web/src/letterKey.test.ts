import { describe, expect, it } from 'vitest'
import { letterKey } from './letterKey'

describe('letterKey', () => {
  it('영문 자판의 작은 글자와 큰 글자', () => {
    expect(letterKey({ key: 'f', code: 'KeyF' }, 'f')).toBe(true)
    expect(letterKey({ key: 'F', code: 'KeyF' }, 'f')).toBe(true)
    expect(letterKey({ key: 'g', code: 'KeyG' }, 'f')).toBe(false)
  })
  it('한글 자판은 자리로 본다', () => {
    expect(letterKey({ key: 'ㄹ', code: 'KeyF' }, 'f')).toBe(true)
    expect(letterKey({ key: 'ㅡ', code: 'KeyM' }, 'm')).toBe(true)
    expect(letterKey({ key: 'ㄹ', code: 'KeyF' }, 'm')).toBe(false)
  })
  it('자리가 다른 라틴 자판은 찍힌 글자를 믿는다', () => {
    expect(letterKey({ key: 'u', code: 'KeyF' }, 'f')).toBe(false)
  })
})
