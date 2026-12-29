import { describe, expect, it } from 'vitest'
import { conceptParts, isBlankSlot, partName } from './concept-parts.js'

const names = (blocks: string[], section?: string) => conceptParts(blocks, section).map((p) => p.length)

describe('개념노트의 새 글을 읽는 단위로 나누기', () => {
  it('성질 하나의 설명 · 식 · 증명이 한 단위다', () => {
    expect(conceptParts(['1. **Monotone.** A', '**Proof.** B ∎', '2. **Clique.** C, then', '$$x$$', '**Proof.** D ∎'], 'Properties')).toEqual([
      ['1. **Monotone.** A', '**Proof.** B ∎'], ['2. **Clique.** C, then', '$$x$$', '**Proof.** D ∎']])
  })
  it('증명 안의 번호는 나누지 않는다. ∎가 없으면 증명은 그 문단까지다', () => {
    expect(names(['1. A', '**Proof.** Steps:', '1. first', '2. second ∎', '2. B'], 'Properties')).toEqual([4, 1])
    expect(names(['1. A', '**Proof.** short', '2. B', '**Proof.** short'], '성질')).toEqual([2, 2])
  })
  it('정의에 딸린 목록은 정의와 함께이고, 제목은 첫 단위에 붙는다', () => {
    expect(names(['## Definition', 'A topology satisfies', '1. a', '2. b', '## Properties', '1. A', '2. B', '## Examples', '**Example 1.** x', 'more', '**Example 2.** y'])).toEqual([4, 2, 1, 3, 1])
  })
  it('접힌 제안의 이름', () => {
    expect(partName('2. **Clique bound.** If $G$\n\n**Proof.** x ∎')).toBe('Clique bound')
    expect(partName('## Definition\n\nA proper coloring')).toBe('Definition')
    expect(partName('1. $\\chi(H) \\le 3$ for [[planar graph|planar]] graphs $G$ [@x2020].')).toBe('… for planar graphs G.')
    expect(partName('**Proof.** Only a proof ∎')).toBe('Proof. Only a proof ∎')
  })
  it('빈 틀의 자리', () => {
    expect(['1. ', '**Proof.** ∎', '-', '**증명.**'].every((b) => isBlankSlot(b))).toBe(true)
    expect(['1. a', '## Properties', '**Proof.** x ∎'].some((b) => isBlankSlot(b))).toBe(false)
  })
})
