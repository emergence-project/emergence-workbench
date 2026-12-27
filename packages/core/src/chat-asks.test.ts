import { describe, expect, it } from 'vitest'
import { agentAsks, askedText, isQuestion } from './chat-asks'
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
  it('keeps the request that comes before a request not to do something', () => {
    expect(isQuestion('어느 안인지 정해 주세요. 그 전에는 합치지 말아 주세요.')).toBe(true)
    expect(isQuestion('화면에서 확인해 주세요. 그 전에는 합치지 말아 주세요.')).toBe(true)
    expect(isQuestion('화면에서 확인해 주세요\n그 전에는 합치지 말아 주세요')).toBe(true)
    expect(isQuestion('어느 안인지 정해 주시고, 그 전에는 합치지 말아 주세요.')).toBe(true)
    expect(isQuestion('시험을 돌렸습니다. 그 전에는 합치지 말아 주세요.')).toBe(false)
    // 한 문장에 부탁과 당부가 함께
    expect(isQuestion('화면에서 확인해 주시고, 그 전에는 합치지 말아 주세요.')).toBe(true)
    expect(isQuestion('화면에서 확인해 주세요, 그 전에는 합치지 말아 주세요.')).toBe(true)
    expect(isQuestion('합치지 말아 주시고, 닫지도 말아 주세요.')).toBe(false)
    expect(isQuestion('확인해 주신 판이 들어갈 때까지, 그 전에는 합치지 말아 주세요.')).toBe(false)
  })
  it('skips the report section and reads what comes before it', () => {
    expect(isQuestion('## 보고\n- 결론: 고쳤다\n- 남은 일: 화면에서 확인해 주세요.')).toBe(false)
    // 원래 피드백의 예: 보고의 마지막 줄이 당부
    expect(isQuestion('## 보고\n- 결론: #12를 기다린다\n- 남은 일: 그 전에는 #12의 지금 판을 합치지 말아 주세요.')).toBe(false)
    expect(isQuestion('어느 안으로 할까요?\n\n## 보고\n- 결론: 시안 둘을 만들었다')).toBe(true)
  })
  it('reads a paragraph written after the report, also when it is a list', () => {
    expect(isQuestion('## 보고\n- 결론: 시안 둘을 만들었다\n\n어느 안으로 할까요?')).toBe(true)
    expect(isQuestion('## 보고\n- 결론: 시안 둘을 만들었다\n\n1. 어느 안으로 할까요?\n2. 언제 올릴까요?')).toBe(true)
    expect(isQuestion('## 보고\n\n- 결론: 시안 둘을 만들었다\n\n- 화면에서 확인해 주세요.')).toBe(true)
    expect(isQuestion('## 보고\n\n- 결론: 고쳤다\n- 남은 일: 확인해 주세요.')).toBe(false)
  })
  it('keeps a clear question inside the report', () => {
    expect(isQuestion('## 보고\n- 사용자가 정할 것: 어느 안으로 할까요?\n- 남은 일: 없음')).toBe(true)
    expect(isQuestion('## 보고\n- 남은 일: 어느 안인지 정해 주세요.')).toBe(true)
  })
  const DECIDE = ['Please choose A or B.', 'Let me know which one you prefer.', '어느 안인지 알려 주세요.', '정해 주시면 바로 만든다.']
  const REST = ['정해 주신 대로 고쳤다', '알려 주신 화면을 고쳤다', '화면에서 확인해 주세요.', '그 전에는 합치지 말아 주세요.', 'I chose A and confirmed it.']
  it.each(DECIDE)('counts a request to decide in a report and while waiting for a pull request: %s', (s) => {
    expect(isQuestion(`## 보고\n- 결론: 시안 둘을 만들었다\n- 남은 일: ${s}`)).toBe(true)
    expect(askedText(s, true)).toBe(s)
  })
  it.each(REST)('does not count other text there: %s', (s) => {
    expect(isQuestion(`## 보고\n- 결론: 시안 둘을 만들었다\n- 남은 일: ${s}`)).toBe(false)
    expect(askedText(s, true)).toBeUndefined()
  })
  it('gives the text that asks', () => {
    expect(askedText('## 보고\n- 정할 것: 어느 안으로 할까요?\n- 남은 일: 없음')).toBe('- 정할 것: 어느 안으로 할까요?')
    expect(askedText('2절을 나눌까요?\n\n## 보고\n- 결론: 정리했다\n\n이상입니다.')).toBe('2절을 나눌까요?')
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
    const items = [user('고쳐 줘'), text('합쳐지면 화면에서 확인해 주세요.')]
    expect(agentAsks(items)).toBe(true)
    expect(agentAsks(items, items[0]!.at)).toBe(false)
    expect(agentAsks([items[0]!, text('#12를 기다립니다. 그 사이 A와 B 중 어느 쪽으로 할까요?')], items[0]!.at)).toBe(true)
    expect(agentAsks([...items, { ...user('왜?'), at: '2026-11-24T00:05' }, text('A로 할까요?')], items[0]!.at)).toBe(true)
  })
})
