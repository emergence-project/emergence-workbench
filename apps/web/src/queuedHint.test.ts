import { describe, expect, it } from 'vitest'
import { QUEUE_WHYS } from '@rw/core/contract/agentChats'
import { queuedHint } from './queuedHint'

describe('줄 선 대화의 입력란 안내 (12/26)', () => {
  it('까닭마다 다른 말이고, 메모리나 CPU를 기다릴 때는 앞 대화가 끝나야 한다고 하지 않는다', () => {
    const all = [...QUEUE_WHYS, undefined].map(queuedHint)
    expect(new Set(all).size).toBe(all.length)
    expect(queuedHint('memory')).toBe('메모리에 여유가 생기면 시작합니다 · 이어서 쓰기')
    expect(queuedHint('cpu')).toBe('막 시작한 대화의 몫까지 CPU에 여유가 생기면 시작합니다 · 이어서 쓰기')
  })
})
