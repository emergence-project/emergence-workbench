import { describe, expect, it } from 'vitest'
import { aiReady, lowerFirst } from './SetupChecklist'

// 시작 준비의 「AI 연결」 (12/12, 명세 85): 에이전트 하나라도 깔리고 로그인했으면 끝
describe('aiReady', () => {
  it('목록을 아직 못 받았으면 빈 목록', () => {
    expect(aiReady(undefined)).toEqual([])
  })
  it('깔리고 로그인한 것만, 로그인을 모르면 깔린 것도', () => {
    expect(aiReady([
      { id: 'claude-code', installed: true, login: false },
      { id: 'codex', installed: true, login: true },
      { id: 'gemini', installed: true },
    ])).toEqual(['codex', 'gemini'])
  })
  it('Claude 구독이 없어도 ChatGPT(Codex) 하나면 끝', () => {
    expect(aiReady([
      { id: 'claude-code', installed: true, login: false },
      { id: 'codex', installed: true, login: true },
      { id: 'gemini', installed: false, login: false },
    ])).toEqual(['codex'])
  })
  it('깔리지 않은 것은 로그인 파일이 있어도 셈하지 않는다', () => {
    expect(aiReady([
      { id: 'claude-code', installed: true, login: false },
      { id: 'codex', installed: false, login: true },
      { id: 'gemini', installed: false },
    ])).toEqual([])
  })
})

describe('lowerFirst', () => {
  it('문장 가운데서 첫 글자만 소문자, 약어는 그대로', () => {
    expect(lowerFirst('First project')).toBe('first project')
    expect(lowerFirst('AI connection')).toBe('AI connection')
  })
})
