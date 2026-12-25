// 대화 종류별 설정 표의 「직접 고름」 셈: 그 종류의 계정과 다른 계정을 직접 골라 도는 열린 대화 (권한은 세지 않는다, 명세 138 PR 3)
import { describe, expect, it } from 'vitest'
import { pickedChats } from './AgentKindTable'
import type { ClaudeAccounts } from './api'

const chat = (extra: Record<string, unknown> = {}) => ({ id: 'c', rid: 'p', agent: 'claude-code', archived: false, account: 'work', accountBy: 'pick' as const, ...extra })
const book = { kind: 'claude', accounts: [], roles: { project: 'home' }, base: 'home' } as unknown as ClaudeAccounts

describe('직접 고른 대화 수', () => {
  it('그 종류의 계정과 다른 계정을 직접 고른 대화를 센다', () => {
    expect(pickedChats([chat()], { claude: book }).project).toHaveLength(1)
  })
  it('종류의 계정과 같은 계정 · 종류를 따른 대화 · 보관한 대화는 세지 않는다', () => {
    expect(pickedChats([chat({ account: 'home' }), chat({ accountBy: 'kind' }), chat({ archived: true })], { claude: book })).toEqual({})
  })
  it('권한을 직접 고른 것만으로는 세지 않는다', () => {
    expect(pickedChats([chat({ accountBy: 'kind', modeBy: 'pick', mode: 'ask', write: 'notes' })], { claude: book })).toEqual({})
  })
})
