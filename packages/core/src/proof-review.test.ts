import { describe, expect, it } from 'vitest'
import { namedParts } from './headings.js'
import { premiseText, proofText } from './proof-review.js'

const P = '머리 글\n\n### 1) 유도\n\nA\n\n#### 보조정리\n\nB\n\n### 2) 마무리\n\nC\n\n### 1) 유도\n\nD\n'
describe('증명 검토에서 고르고 건네는 글', () => {
  it('제목마다 아래 제목까지 담고, 같은 제목은 번호로 가른다', () => {
    expect(namedParts(P).map((p) => p.name)).toEqual(['1) 유도', '1) 유도 › 보조정리', '2) 마무리', '1) 유도 (2)'])
    expect(proofText(P, '1) 유도')).toBe('### 1) 유도\n\nA\n\n#### 보조정리\n\nB')
    expect(proofText(P, '1) 유도 (2)')).toBe('### 1) 유도\n\nD')
    expect(proofText(P)).toBe(P.trim())
    for (const x of [proofText(P, '없는 제목'), proofText('  \n'), proofText(undefined)]) expect(x).toBeNull()
  })
  it('정의 · 가정 제목이 있으면 그 부분만, 없으면 1절 전체', () => {
    expect(premiseText('### 목표\n\nX\n\n### 정의와 기호\n\nY\n\n#### 표기\n\nZ\n\n### 계획\n\nW')).toEqual({ text: '### 정의와 기호\n\nY\n\n#### 표기\n\nZ', whole: false })
    expect(premiseText('목표 X')).toEqual({ text: '목표 X', whole: true })
    expect(premiseText('')).toBeNull()
  })
})
