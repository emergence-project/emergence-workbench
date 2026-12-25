// 허락 카드의 「묻는 까닭」 (12/23): 서버가 「읽지 못한 명령」의 꼴로 만든 카드는 읽지 못했다고 말하고, 그 밖의 카드는 저장된 까닭을 말한다
import { unreadAsk } from '@rw/core'
import { ASK_CRITICAL } from '@rw/core/contract/agentChatsItems'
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
  it('낱말로 정해진 까닭은 단정하지 않는다: 브랜치 이름 · PR 제목의 낱말로 「…하는 명령입니다」라고 말하지 않는다', () => {
    // 서버 outsideCritical이 낱말로 정한 값 그대로 (git push -u origin fix/login-form → money, 제목의 restart → restart)
    const cards = [
      card({ summary: 'git push -u origin fix/login-form', does: 'outside', critical: 'money' }),
      card({ summary: 'gh pr create --title "restart 단추 고침"', does: 'outside', critical: 'restart' }),
      card({ summary: 'git push -u origin fix/main-menu', does: 'outside', critical: 'merge' }),
      card({ summary: 'gh pr create --title ".git/hooks 안내"', does: 'outside', critical: 'git' }),
    ]
    for (const c of cards) {
      expect(askReason(c)).toMatch(/명령에 있어 사용자에게 묻습니다$/)
      expect(askReason(c)).not.toMatch(/(다루는|시작하는|합치거나|고치는)[^.]*명령입니다/)
    }
    expect(askReason(cards[0]!)).toMatch(/계정이나 비밀값/)
    expect(askReason(cards[1]!)).toMatch(/다시 시작/)
  })
  it('지우기 · 노트 갈래의 외부 카드에도 까닭 줄이 있다', () => {
    expect(askReason(card({ summary: 'gh pr create --title "지우기 확인 창"', does: 'outside', critical: 'delete' }))).toMatch(/삭제나 덮어쓰기/)
    expect(askReason(card({ summary: 'git push -u origin claude/edit_note-fix', does: 'outside', critical: 'notes' }))).toMatch(/노트/)
  })
  it('모든 까닭 값에 문장이 있다 (값이 늘면 여기서 걸린다)', () => {
    for (const critical of ASK_CRITICAL) expect(askReason(card({ does: 'outside', critical })), critical).toBeTruthy()
  })
})
