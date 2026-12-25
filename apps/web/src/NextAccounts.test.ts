import { describe, expect, it } from 'vitest'
import { pickLabel } from './AgentAccountRoles'
import { centralNote, usesNote } from './NextAccounts'

/** 중앙이 쓸 계정에 알리는 말 (명세 137): 돈이 들 수 있는 계정, 일하는 계정과 같은 계정 */
describe('중앙이 쓸 계정', () => {
  const at = (id: string, cost?: string) => ({ id, name: id, login: true, ...(cost && { cost }) })
  const accounts = [at('default'), at('a', '콘솔 계정입니다'), at('b')]
  it('돈이 들 수 있으면 고르는 자리에 이유와 함께 보인다. 「기본을 따름」이어도 같다', () => {
    expect(centralNote({ accounts, base: 'default', roles: { central: 'a', app: 'default' } })).toMatch(/돈이 들 수 있습니다: 콘솔 계정입니다/)
    expect(centralNote({ accounts, base: 'a', roles: { app: 'b', feedback: 'b' } })).toContain('콘솔 계정입니다')
    expect(pickLabel(accounts[1]!)).toBe('a · 돈이 들 수 있음')
    expect(pickLabel(accounts[2]!)).toBe('b')
  })
  it('기기 기본 로그인이 없을 때만 중앙 · 피드백 처리가 쓰는 계정을 알린다', () => {
    const out = [{ id: 'default', name: '이 컴퓨터', login: false }, at('b')]
    expect(usesNote({ accounts: out, base: 'default', roles: { central: 'b' } })).toContain('중앙은 「b」, 피드백 처리는 「이 컴퓨터」')
    expect(usesNote({ accounts, base: 'default', roles: {} })).toBeUndefined()
    expect(usesNote({ accounts: out.slice(0, 1), base: 'default', roles: {} })).toBeUndefined()
  })
  it('맡긴 작업을 하는 계정과 같으면 알린다', () => {
    expect(centralNote({ accounts, base: 'default', roles: {} })).toContain('맡긴 작업을 하는 계정과 같습니다')
    expect(centralNote({ accounts, base: 'default', roles: { central: 'b', app: 'default', feedback: 'b' } })).toContain('같습니다')
    expect(centralNote({ accounts, base: 'default', roles: { central: 'b', app: 'default', feedback: 'default' } })).toBeUndefined()
  })
})
