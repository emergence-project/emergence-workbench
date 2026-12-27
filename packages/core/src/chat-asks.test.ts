import { describe, expect, it } from 'vitest'
import { agentAsks, isQuestion } from './chat-asks'
import type { ChatItem } from './contract/agentChats'

const text = (t: string): ChatItem => ({ kind: 'text', at: '2026-11-24T00:00', text: t })
const user = (t: string): ChatItem => ({ kind: 'user', at: '2026-11-24T00:01', text: t })

describe('isQuestion', () => {
  it('reads the last paragraph', () => {
    expect(isQuestion('고쳤습니다.\n\n두 안 중 어느 쪽으로 갈까요?')).toBe(true)
    expect(isQuestion('진행할지 정해 주세요.')).toBe(true)
    expect(isQuestion('왜 그런지 물으셨죠?\n\n원인은 캐시였고 고쳤습니다.')).toBe(false)
    expect(isQuestion('PR #12를 합쳤습니다.')).toBe(false)
  })
  it('does not count a request not to do something', () => {
    expect(isQuestion('그 전에는 #12의 지금 판을 합치지 말아 주세요.')).toBe(false)
    expect(isQuestion('합치지 말아주십시오.')).toBe(false)
    expect(isQuestion('합치지 말아 주세요. 대신 닫을까요?')).toBe(true)
  })
  it('skips the report section and reads what comes before it', () => {
    expect(isQuestion('## 보고\n- 결론: 고쳤다\n- 남은 일: 화면에서 확인해 주세요.')).toBe(false)
    expect(isQuestion('고쳤습니다.\n\n## 보고\n- 미확인: 왜 느린가?')).toBe(false)
    expect(isQuestion('어느 안으로 할까요?\n\n## 보고\n- 결론: 시안 둘을 만들었다')).toBe(true)
    expect(isQuestion('## 보고\n\n- 결론: 고쳤다\n\n- 남은 일: 확인해 주세요.')).toBe(false)
    // 보고 뒤에 따로 쓴 문단은 사용자에게 하는 말
    expect(isQuestion('## 보고\n- 결론: 시안 둘을 만들었다\n\n어느 안으로 할까요?')).toBe(true)
  })
})

describe('agentAsks', () => {
  it('is true until the user answers', () => {
    expect(agentAsks([user('고쳐 줘'), text('A와 B 중 어느 것으로 할까요?')])).toBe(true)
    expect(agentAsks([user('고쳐 줘'), text('A와 B 중 어느 것으로 할까요?'), user('A')])).toBe(false)
    expect(agentAsks([user('고쳐 줘'), text('끝났습니다.')])).toBe(false)
    expect(agentAsks([])).toBe(false)
  })
  it('is false in the turn that recorded a wait for another pull request, until a new message', () => {
    const items = [user('고쳐 줘'), text('합쳐지면 알려 주세요.')]
    expect(agentAsks(items)).toBe(true)
    expect(agentAsks(items, items[0]!.at)).toBe(false)
    expect(agentAsks([items[0]!, text('#12를 기다립니다. 그 사이 A와 B 중 어느 쪽으로 할까요?')], items[0]!.at)).toBe(true)
    expect(agentAsks([...items, { ...user('왜?'), at: '2026-11-24T00:05' }, text('A로 할까요?')], items[0]!.at)).toBe(true)
  })
})
