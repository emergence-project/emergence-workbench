// 새 대화 요청에 실을 권한 · 모델 · 노력 (12/1 대화 종류별 설정, 검토): 바꾼 칸만. 「이 맥」 대화도 같다(이 맥 서버가 이 맥 값으로 정하고 화면도 그 값을 보인다)
import { describe, expect, it } from 'vitest'
import { newChatBody } from './AgentPick'
import type { Settings } from './ChatComposer'

const shown: Settings = { agent: 'claude-code', trust: 'auto', model: 'opus', effort: 'medium' }

describe('newChatBody', () => {
  it('바꾼 칸만 보낸다 (손대지 않으면 아무것도: 직접 고름으로 적히지 않고 서버가 종류 값 · 맞는 노력으로 정함)', () => {
    expect(newChatBody({ picked: {}, shown })).toEqual({})
    expect(newChatBody({ picked: {}, shown: { ...shown, auto: { read: false, run: false, web: false } } })).toEqual({})
    expect(newChatBody({ picked: { model: 'sonnet' }, shown: { ...shown, model: 'sonnet' } })).toEqual({ model: 'sonnet' })
    expect(newChatBody({ picked: { trust: 'ask' }, shown: { ...shown, trust: 'ask' } })).toEqual({ write: 'notes', mode: 'ask' })
  })
  it('고른 「읽기만」에는 자동 허용을 싣지 않는다', () => {
    expect(newChatBody({ picked: { trust: 'read' }, shown: { ...shown, trust: 'read' } })).toEqual({ write: 'read' })
  })
  it('Codex는 에이전트를 함께', () => {
    expect(newChatBody({ picked: {}, shown: { ...shown, agent: 'codex' } })).toEqual({ agent: 'codex' })
  })
})
