// 대화 종류별 설정 표의 「직접 고름」 셈 (12/1 검토): 서버에서 도는 대화는 서버의 값, 이 맥의 대화는 이 맥의 값과 견준다
import { describe, expect, it } from 'vitest'
import { DEFAULT_AGENT_SETTINGS, normalizeAgentSettings } from '@rw/core'
import { pickedChats } from './AgentKindTable'

const chat = (extra: Record<string, unknown> = {}) => ({ id: 'c', rid: 'p', agent: 'claude-code', archived: false, write: 'notes' as const, mode: 'ask' as const, modeBy: 'pick' as const, ...extra })

describe('직접 고른 대화 수', () => {
  // 맞추지 않은 맥: 표는 이 맥 값(프로젝트 = 묻기), 서버 값은 theirs(프로젝트 = 자동)
  const mine = normalizeAgentSettings({ kinds: { project: { trust: 'ask' } } }, DEFAULT_AGENT_SETTINGS)
  const s = { ...mine, place: { server: 'studio', theirs: { per: DEFAULT_AGENT_SETTINGS.per, review: DEFAULT_AGENT_SETTINGS.review, kinds: DEFAULT_AGENT_SETTINGS.kinds } } }
  it('서버에서 도는 대화는 서버의 종류 값과 견준다: 서버 값(자동)과 다른 묻기는 직접 고름', () => {
    expect(pickedChats([chat()], s, {}).project).toHaveLength(1)
  })
  it('이 맥에서 도는 대화는 이 맥 값과 견준다: 이 맥 값(묻기)과 같으면 세지 않는다', () => {
    expect(pickedChats([chat({ local: true })], s, {}).project).toBeUndefined()
  })
  it('종류를 따른 대화 · 보관한 대화는 세지 않는다', () => {
    expect(pickedChats([chat({ modeBy: 'kind' }), chat({ archived: true })], s, {})).toEqual({})
  })
})
