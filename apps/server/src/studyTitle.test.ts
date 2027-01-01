import { describe, expect, it } from 'vitest'
import { planTitle, spellingOf } from './studyTitle.js'

const named = (id: string, title: string, ...goals: string[]) => planTitle(id, spellingOf([{ title, goals }]))

describe('아직 없는 노트의 이름 (2027-01-01 피드백)', () => {
  it('약어는 장 제목과 학습 목표의 표기를 따른다', () => {
    expect(named('lstm', '순서가 있는 자료 — RNN · LSTM과 긴 의존성 문제')).toBe('LSTM')
    expect(named('relu-network', '활성 함수', 'ReLU의 기울기를 구한다')).toBe('ReLU network')
  })

  it('사람 이름은 글 가운데에 대문자로 적혔을 때 따른다', () => {
    expect(named('modern-hopfield-network', '물리와 만나는 곳 — Hopfield 망과 attention', 'modern Hopfield 갱신과 attention의 대응을 보인다')).toBe('Modern Hopfield network')
    expect(named('modern-hopfield-network', '연속 Hopfield 망')).toBe('Modern Hopfield network')
  })

  it('첫 낱말이거나 제목이라 큰 글자, 소문자로도 적힌 낱말은 따르지 않는다', () => {
    expect(named('self-attention', 'Attention — query와 key')).toBe('Self attention')
    expect(named('self-attention', 'Multi-Head Attention Layers')).toBe('Self attention')
    expect(named('self-attention', '번역과 Attention', 'attention을 식으로 쓴다')).toBe('Self attention')
  })

  it('수식과 코드의 글자는 따르지 않는다', () => {
    expect(named('kl-divergence', '확률', '$KL$을 구한다', '`KL`을 부른다')).toBe('Kl divergence')
  })

  it('표기가 없으면 첫 글자만 크게, 사용자가 적은 이름은 그대로', () => {
    expect(named('vanishing-gradient', 'RNN')).toBe('Vanishing gradient')
    expect(named('concepts/Lstm cell', 'LSTM')).toBe('Lstm cell')
    expect(named('Lstm', 'LSTM')).toBe('Lstm')
    expect(planTitle('lstm')).toBe('Lstm')
  })
})
