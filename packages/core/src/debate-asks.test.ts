// 사회자의 답 읽기 (12/29 명세 168): 까닭과 「답 A에게: …」 줄들, 또는 까닭과 「정리」
import { describe, expect, it } from 'vitest'
import { readAsks } from './debate-asks.js'

const read = (text: string) => { const x = readAsks(text, ['A', 'B']); return x.kind === 'ask' ? Object.fromEntries(x.to) : x.kind }

describe('사회자의 답 읽기', () => {
  it('참가자마다 물을 것을 읽고, 물음의 글은 그대로 둔다', () => {
    expect(read('까닭: 갈렸다\n답 A에게: `x_1`을 보세요\n답 B에게: 반례를\n둘째 줄')).toEqual({ A: '`x_1`을 보세요', B: '반례를\n둘째 줄' })
    expect(read('**까닭:** 갈렸다\n- **답 b에게:** 반례를')).toEqual({ B: '반례를' })
    expect(read('정하겠습니다.\n\n까닭: 갈렸다\n1. 답 A에게: 하나\n2. 답 B에게: 정리 3.2를 보세요\n```')).toEqual({ A: '하나', B: '정리 3.2를 보세요' })
    expect(read('답 A에게: 봐 주세요\n까닭: 갈렸다\n정리')).toEqual({ A: '봐 주세요' })
    expect(read('까닭: 갈렸다\n답 A에게: 둘을 보세요\n정리: 3.2의 가정')).toEqual({ A: '둘을 보세요\n정리: 3.2의 가정' })
    expect(read('Why: they differ\nTo 답 A: check')).toEqual({ A: 'check' })
    expect(read('Why: they differ\nTo answer A: check the sign')).toEqual({ A: 'check the sign' })
  })
  it('정리', () => {
    expect(read('까닭: 같은 판정이다\n정리')).toBe('sum')
    expect(read('Why: settled\n**Sum up**.')).toBe('sum')
    expect(read('까닭: 같다\n정리 (Sum up)')).toBe('sum')
    expect(read('까닭: 같다\n정리\n답 A에게 물을 것 없음')).toBe('sum')
    expect(readAsks('정리 — 남은 물음이 없다', ['A'])).toEqual({ kind: 'sum', why: '남은 물음이 없다' })
  })
  it('까닭이 없거나, 둘을 섞거나, 없는 참가자나 같은 참가자에게 두 번 물으면 꼴이 아니다', () => {
    for (const x of ['정리', '답 A에게: 봐 주세요', '까닭: 갈렸다', '까닭: 갈렸다\n정리\n답 A에게: 봐 주세요', '까닭: 갈렸다\n답 C에게: 봐 주세요', '까닭: 갈렸다\n답 A에게: 하나\n답 A에게: 둘', '까닭: 갈렸다\n답 A에게:', '까닭: 갈렸다\n정리하면 답 A가 맞습니다']) expect(read(x), x).toBe('bad')
  })
})
