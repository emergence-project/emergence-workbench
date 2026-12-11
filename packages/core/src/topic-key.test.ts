import { describe, expect, it } from 'vitest'
import { looseTopicKey, topicKey } from './topic-key.js'

const same = (a: string, b: string) => expect(topicKey(a)).toBe(topicKey(b))
const differ = (a: string, b: string) => expect(topicKey(a)).not.toBe(topicKey(b))

describe('topicKey (spec 54)', () => {
  it('keeps letters and meaningful symbols apart', () => {
    differ('σ-algebra', 'algebra')
    differ('C*-algebra', 'C-algebra')
    differ('SU(2)', 'SU2')
    differ('𝔤', 'g')
    differ("A'", 'A')
  })

  it('folds case, accents and word separators', () => {
    same('Kosterlitz-Thouless', 'Kosterlitz–Thouless')
    same('Kosterlitz_Thouless', 'Kosterlitz Thouless')
    same('Kosterlitz—Thouless', 'kosterlitz−thouless')
    same('quantum  physics', 'Quantum Physics')
    same('Itô', 'Ito')
    same('S(q, ω)', 'S(q,ω)')
    same('Ψ', 'ψ')
  })

  it('reads Korean the same in NFC and NFD', () => {
    same('홀스타인–프리마코프 변환', '홀스타인-프리마코프 변환'.normalize('NFD'))
    expect(topicKey('그래프')).toBe('그래프')
  })

  it('never returns an empty key for a non-empty name made of letters', () => {
    expect(topicKey('Ω')).toBe('ω')
    expect(topicKey('Ω')).not.toBe('')
  })

  it('keeps the old keys for plain Latin and Korean names', () => {
    expect(topicKey('Hilbert space')).toBe('hilbertspace')
    expect(topicKey('Mermin–Wagner Theorem')).toBe('merminwagnertheorem')
    expect(topicKey('란다우–립시츠–길버트 방정식')).toBe('란다우립시츠길버트방정식')
  })

  it('loose key drops symbols for suggestions only', () => {
    expect(looseTopicKey('C*-algebra')).toBe(looseTopicKey('C-algebra'))
    expect(looseTopicKey('SU(2)')).toBe('su2')
  })
})
