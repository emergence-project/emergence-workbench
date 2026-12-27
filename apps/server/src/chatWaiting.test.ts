import { describe, expect, it } from 'vitest'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { WAITING_MAX, waitingOf } from './chatWaiting.js'

const at = '2026-11-30T00:00:00.000Z'
const ask = (summary: string, more: Partial<Extract<ChatItem, { kind: 'ask' }>> = {}): ChatItem => ({ kind: 'ask', at, id: 'a1', tool: 'Bash', summary, ...more })

describe('waitingOf (목록 줄 아래 기다리는 것 한 줄)', () => {
  it('허락은 기다리는 카드의 명령 첫 줄', () => {
    const items: ChatItem[] = [ask('git status', { answer: 'allow' }), ask('git push origin claude/sidebar\n# 두 번째 줄')]
    expect(waitingOf(items, { wait: 'ask' })).toEqual({ kind: 'ask', text: 'git push origin claude/sidebar' })
  })
  it('계획은 머리 기호를 뺀 첫 줄', () => {
    expect(waitingOf([ask('', { plan: '\n## 계획\n1. 노트 읽기' })], { wait: 'plan' })).toEqual({ kind: 'plan', text: '계획' })
  })
  it('묻고 끝낸 대화는 마지막 글의 끝 문단을 한 줄로', () => {
    const items: ChatItem[] = [
      { kind: 'user', at, text: '정리해 줘' },
      { kind: 'text', at, text: '정리했습니다.\n\n2절을 나눌까요?\n아니면 그대로 둘까요?' },
    ]
    expect(waitingOf(items, { asks: true })).toEqual({ kind: 'question', text: '2절을 나눌까요? 아니면 그대로 둘까요?' })
  })
  it('보고 절이 붙은 글은 그 앞의 물음을 보인다', () => {
    expect(waitingOf([{ kind: 'text', at, text: '2절을 나눌까요?\n\n## 보고\n- 결론: 정리했다' }], { asks: true })).toEqual({ kind: 'question', text: '2절을 나눌까요?' })
  })
  it('기다리는 것이 없으면 없음, 긴 글은 자름', () => {
    expect(waitingOf([ask('ls')], {})).toBeUndefined()
    const long = waitingOf([ask('x'.repeat(400))], { wait: 'ask' })
    expect(long?.text.length).toBe(WAITING_MAX)
    expect(long?.text.endsWith('…')).toBe(true)
  })
})
