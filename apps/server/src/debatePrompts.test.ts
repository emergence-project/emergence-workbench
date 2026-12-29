// 사회자의 지시와 저장한 토론 기본값 (12/29 명세 168)
import { RoomState } from '@rw/core/contract/agentChats'
import { describe, expect, it } from 'vitest'
import { moderatePrompt } from './debatePrompts.js'

describe('사회자', () => {
  it('사회자의 지시: 투표와 자기 답은 없고, 남은 차례와 볼 것을 나누라는 말이 있다', () => {
    const p = moderatePrompt('맞아?', '', [{ kind: 'answer', label: 'A', text: '판정: 맞음 — 됨' }], ['A', 'B'], 2, false)
    for (const x of ['do not vote', 'do not give your own answer', '2 more turns', 'something different to look at', 'how to run the debate']) expect(p).toContain(x)
  })
  it('전에 저장한 방 파일(rounds · skip만 있음)도 읽고, 묻는 차례는 처음 값이다', () => {
    const judge = { agent: 'claude-code' }
    expect(RoomState.shape.debate.parse({ seats: [], judge, rounds: 1, skip: true })).toMatchObject({ judge, asks: 2 })
  })
})
