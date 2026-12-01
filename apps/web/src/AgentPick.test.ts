// 새 대화 요청에 실을 권한 · 모델 · 노력 (12/1 대화 종류별 설정, 검토): 바꾼 칸만, 「이 맥」 대화는 보인 값 그대로
import { describe, expect, it } from 'vitest'
import { newChatBody } from './AgentPick'
import type { Settings } from './ChatComposer'

const shown: Settings = { agent: 'claude-code', trust: 'auto', model: 'opus', effort: 'medium' }
const ks = { write: 'notes' as const, mode: 'auto' as const }

describe('newChatBody', () => {
  it('서버에서 도는 대화는 바꾼 칸만 보낸다', () => {
    expect(newChatBody({ picked: {}, here: false, ks, shown })).toEqual({})
    expect(newChatBody({ picked: { model: 'sonnet' }, here: false, ks, shown: { ...shown, model: 'sonnet' } })).toEqual({ model: 'sonnet' })
    expect(newChatBody({ picked: { trust: 'ask' }, here: false, ks, shown: { ...shown, trust: 'ask' } })).toEqual({ write: 'notes', mode: 'ask' })
  })
  it('「이 맥」에서 도는 대화는 보인 값(서버의 종류 값)을 그대로 보낸다: 이 맥의 설정이 더 넓어도 보인 값으로', () => {
    expect(newChatBody({ picked: {}, here: true, ks: { write: 'notes', mode: 'ask' }, shown: { ...shown, trust: 'ask' } })).toEqual({ write: 'notes', mode: 'ask', model: 'opus', effort: 'medium' })
    const narrow = { read: false, run: false, web: false }
    expect(newChatBody({ picked: {}, here: true, ks: { write: 'read', mode: 'ask' }, shown: { ...shown, trust: 'read', auto: narrow } })).toMatchObject({ write: 'read', mode: 'ask', auto: narrow })
  })
  it('고른 「읽기만」에는 자동 허용을 싣지 않는다', () => {
    expect(newChatBody({ picked: { trust: 'read' }, here: false, ks, shown: { ...shown, trust: 'read' } })).toEqual({ write: 'read' })
  })
  it('Codex는 에이전트를 함께', () => {
    expect(newChatBody({ picked: {}, here: false, ks, shown: { ...shown, agent: 'codex' } })).toEqual({ agent: 'codex' })
  })
})
