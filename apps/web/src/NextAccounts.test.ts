// 중앙이 쓸 계정에 알릴 것 (명세 137 PR 2)
import { describe, expect, it } from 'vitest'
import { centralNote } from './NextAccounts'

describe('중앙이 쓸 계정', () => {
  const none = () => undefined
  it('돈이 들 수 있으면 이유를 알린다. 고르지 않아 기본 계정을 따를 때도 같다', () => {
    const why = (id: string) => (id === 'a' ? '콘솔 계정입니다' : undefined)
    expect(centralNote({ base: 'default', roles: { central: 'a', app: 'default' } }, why)).toContain('콘솔 계정입니다')
    expect(centralNote({ base: 'a', roles: { app: 'b', feedback: 'b' } }, why)).toContain('콘솔 계정입니다')
  })
  it('맡긴 작업을 하는 계정과 같으면 알리고, 다르면 알리지 않는다', () => {
    expect(centralNote({ base: 'default', roles: {} }, none)).toContain('맡긴 작업을 하는 계정과 같습니다')
    expect(centralNote({ base: 'default', roles: { central: 'a', app: 'default', feedback: 'a' } }, none)).toContain('같습니다')
    expect(centralNote({ base: 'default', roles: { central: 'a', app: 'default', feedback: 'default' } }, none)).toBeUndefined()
  })
})
