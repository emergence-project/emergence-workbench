// 댓글에서 온 대화가 그 댓글 줄에 맞추는 동안 (12/28)
import { describe, expect, it } from 'vitest'
import { keepSpot, type CommentSpot } from './commentSpot'

const call: CommentSpot = { chat: 'a', comment: 'c-1', n: 1, at: 0 }

describe('댓글 줄로 가는 부름', () => {
  it('그 대화를 보는 동안에는 8초가 지나도 지킨다', () => {
    const kept = keepSpot(null, call, 'a', 100)
    expect(kept).toBe(call)
    expect(keepSpot(kept, call, 'a', 60_000)).toBe(call)
  })
  it('다른 대화에 다녀오면 잊는다: 나중에 그냥 열었을 때 댓글로 가지 않는다', () => {
    const away = keepSpot(keepSpot(null, call, 'a', 100), call, 'b', 1000)
    expect(keepSpot(away, call, 'a', 9000)).toBeNull()
  })
  it('늦은 부름은 버리고, 같은 댓글을 다시 누르면 다시 간다', () => {
    expect(keepSpot(null, call, 'a', 9000)).toBeNull()
    const again = { ...call, n: 2, at: 9000 }
    expect(keepSpot(call, again, 'a', 9001)).toBe(again)
  })
})
