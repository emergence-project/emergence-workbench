import { beforeEach, describe, expect, it, vi } from 'vitest'

const filled: [string, string][] = []
vi.mock('./ChatComposer', () => ({ fillDraft: (chat: string, text: string) => { filled.push([chat, text]) } }))
const { moveUnsent, unsentAnswers } = await import('./FeedbackAnswer')

// 답 입력란이 맡은 대화의 입력란으로 바뀌면 적던 답을 옮긴다 (12/23). 커서와 화면은 scripts/shots/feedback-draft.mjs
describe('적던 피드백 답을 맡은 대화로 옮기기', () => {
  beforeEach(() => {
    filled.length = 0
    unsentAnswers.clear()
    unsentAnswers.set('가', '폴더는 남겨 줘')
    unsentAnswers.set('가\n시안 card-keep:', '여기를 크게')
    unsentAnswers.set('가나', '다른 항목의 글')
  })

  it('보고서 아래: 그 항목에서 적던 글만 옮기고, 크게 본 창과 다른 항목의 글은 둔다', () => {
    moveUnsent('가', 'c1')
    expect(filled).toEqual([['c1', '폴더는 남겨 줘']])
    expect([...unsentAnswers.keys()]).toEqual(['가\n시안 card-keep:', '가나'])
  })

  it('크게 본 창: 무엇을 보고 적었는지를 앞에 붙여 옮긴다', () => {
    moveUnsent('가', 'c1', true)
    expect(filled).toEqual([['c1', '시안 card-keep: 여기를 크게']])
    expect([...unsentAnswers.keys()]).toEqual(['가', '가나'])
  })

  it('두 번 불러도 한 번만 옮긴다', () => {
    moveUnsent('가', 'c1')
    moveUnsent('가', 'c1')
    expect(filled).toHaveLength(1)
  })
})
