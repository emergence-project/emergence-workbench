// 사회자의 답 읽기 (12/29 명세 168): 까닭과 「답 A에게: …」 줄들, 또는 까닭과 「정리」
import { describe, expect, it } from 'vitest'
import { moderatePrompt, readAsks } from './debatePrompts.js'

const read = (text: string) => { const x = readAsks(text, ['A', 'B']); return x.kind === 'ask' ? Object.fromEntries(x.to) : x.kind }

describe('사회자의 답 읽기', () => {
  it('참가자마다 물을 것을 읽고, 물음의 글은 그대로 둔다', () => {
    expect(read('까닭: 갈렸다\n답 A에게: `x_1`을 보세요\n답 B에게: 반례를\n둘째 줄')).toEqual({ A: '`x_1`을 보세요', B: '반례를\n둘째 줄' })
    expect(read('**까닭:** 갈렸다\n- **답 b에게:** 반례를')).toEqual({ B: '반례를' })
    expect(read('Why: they differ\nTo answer A: check the sign')).toEqual({ A: 'check the sign' })
  })
  it('정리', () => {
    expect(read('까닭: 같은 판정이다\n정리')).toBe('sum')
    expect(read('Why: settled\n**Sum up**.')).toBe('sum')
  })
  it('까닭이 없거나, 둘을 섞거나, 없는 참가자나 같은 참가자에게 두 번 물으면 꼴이 아니다', () => {
    for (const x of ['정리', '답 A에게: 봐 주세요', '까닭: 갈렸다', '까닭: 갈렸다\n정리\n답 A에게: 봐 주세요', '까닭: 갈렸다\n답 C에게: 봐 주세요', '까닭: 갈렸다\n답 A에게: 하나\n답 A에게: 둘', '까닭: 갈렸다\n답 A에게:', '까닭: 갈렸다\n정리하면 답 A가 맞습니다']) expect(read(x), x).toBe('bad')
  })
  it('사회자의 지시: 투표와 자기 답은 없고, 남은 차례와 볼 것을 나누라는 말이 있다', () => {
    const p = moderatePrompt('맞아?', '', [{ kind: 'answer', label: 'A', text: '판정: 맞음 — 됨' }], ['A', 'B'], 2, false)
    for (const x of ['do not vote', 'do not give your own answer', '2 more turns', 'something different to look at', 'how to run the debate']) expect(p).toContain(x)
  })
})
