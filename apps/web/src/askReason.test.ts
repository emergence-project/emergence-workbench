// 허락 카드의 「묻는 까닭」 (12/23): 서버가 「읽지 못한 명령」의 꼴로 만든 카드는 읽지 못했다고 말하고, 그 밖의 카드는 저장된 까닭을 말한다
import { unreadAsk } from '@rw/core'
import { describe, expect, it } from 'vitest'
import type { Ask } from './AgentAskFrame'
import { askReason } from './askReason'

const card = (more: Partial<Ask>): Ask => ({ kind: 'ask', at: '', id: 'a', tool: 'Bash', summary: 'x', once: true, ...more })

describe('묻는 까닭', () => {
  it('읽지 못한 곳이 있는 외부 명령(git push origin "$BR")도 읽지 못한 명령으로 묻고, 어디를 읽지 못했는지 말한다', () => {
    // 서버 critical.ts unreadShape가 만드는 꼴 (서버 시험 criticalHeavy.test.ts가 이 꼴로 만드는지 본다)
    const it0 = card({ summary: 'git push origin "$BR"', does: 'run', critical: 'outside' })
    expect(unreadAsk(it0)).toBe(true)
    expect(askReason(it0)).toMatch(/읽지 못/)
  })
  it('읽은 외부 명령은 밖과 통신한다고, 더 또렷한 까닭이 있으면 그 까닭을 말한다. 삭제 카드에는 없다', () => {
    const out = card({ summary: 'curl https://example.com', does: 'outside', critical: 'outside' })
    expect(unreadAsk(out)).toBe(false)
    expect(askReason(out)).toMatch(/밖/)
    expect(askReason(card({ does: 'outside', critical: 'merge' }))).toMatch(/main/)
    expect(askReason(card({ does: 'delete' }))).toBeUndefined()
  })
  it('요약이 잘린 명령은 까닭을 지어내지 않는다', () => {
    expect(askReason(card({ summary: 'ls …', does: 'run', critical: 'outside' }))).toMatch(/끝까지 읽지 못해/)
  })
})
