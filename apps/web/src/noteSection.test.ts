import { describe, expect, it } from 'vitest'
import { findSection, splitLinkTarget } from './noteSection'

describe('[[노트#절]] (명세 83)', () => {
  it('링크 대상을 노트와 절로 나눈다', () => {
    expect(splitLinkTarget('Berry phase#Adiabatic loop')).toEqual({ target: 'Berry phase', section: 'Adiabatic loop' })
    expect(splitLinkTarget('folder/Berry phase')).toEqual({ target: 'Berry phase' })
    expect(splitLinkTarget('#Proof')).toEqual({ target: '', section: 'Proof' })
    expect(splitLinkTarget('Berry phase#')).toEqual({ target: 'Berry phase' })
  })

  it('절 제목을 빈칸 · 대소문자 · 앞 번호를 가리지 않고 찾는다. 없으면 -1 (맨 위를 연다)', () => {
    const headings = ['Definition', '1.2 Adiabatic  loop', 'Proof', 'Remarks']
    expect(findSection(headings, 'proof')).toBe(2)
    expect(findSection(headings, 'Adiabatic loop')).toBe(1)
    expect(findSection(headings, ' 1.2  adiabatic loop ')).toBe(1)
    expect(findSection(headings, 'Definition#Proof')).toBe(2)
    expect(findSection(headings, 'Chapter#Remarks')).toBe(3)
    expect(findSection(headings, 'Nothing')).toBe(-1)
    expect(findSection(headings, '  ')).toBe(-1)
  })
})
