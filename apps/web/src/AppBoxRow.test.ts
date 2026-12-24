import { describe, expect, it } from 'vitest'
import { boxConfirm, boxNext } from './AppBoxRow'

describe('앱 개발 격리 켜기 (명세 134)', () => {
  it('확인 글: 다시 시작과 폰의 QR을 늘 알리고, 일하는 대화가 있을 때만 그 수를 알린다', () => {
    expect(boxConfirm(0).lead).toContain('다시 시작')
    expect(boxConfirm(0).hint).toContain('QR')
    expect(boxConfirm(0).hint).not.toContain('일하는 중')
    expect(boxConfirm(2).hint).toContain('대화 2개가 일하는 중')
  })
  it('기다리는 동안: 이어지면 새로 열고, 스위치가 지워졌으면 되돌아간 것으로 본다', () => {
    expect(boxNext(null)).toBe('wait')
    expect(boxNext({ state: 'restarting', chats: 0 })).toBe('wait')
    expect(boxNext('unlinked')).toBe('unlinked')
    expect(boxNext({ state: 'on', chats: 0 })).toBe('reload')
    expect(boxNext({ state: 'off', chats: 0 })).toBe('undone')
  })
})
