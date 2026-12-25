import { describe, expect, it } from 'vitest'
import { boxConfirm, boxDesc, boxNext } from './AppBoxRow'

describe('앱 개발 격리 켜기 (명세 134)', () => {
  it('확인 글: 다시 시작 · 폰의 QR · 다른 브라우저가 열릴 수 있음을 알린다', () => {
    expect(boxConfirm().lead).toContain('다시 시작')
    expect(boxConfirm().hint).toContain('QR')
    expect(boxConfirm().hint).toContain('다른 브라우저가 열릴 수 있습니다')
  })
  it('줄의 글: 일하는 대화가 있으면 이유를, 오래 걸리면 풀 길을 보인다', () => {
    expect(boxDesc({ state: 'off', chats: 2 }, null, false)).toContain('대화 2개가 일하는 중')
    expect(boxDesc({ state: 'off', chats: 0 }, null, false)).not.toContain('일하는 중')
    expect(boxDesc({ state: 'restarting', chats: 0 }, 'wait', false)).toContain('다시 시작하는 중')
    const late = boxDesc({ state: 'restarting', chats: 0 }, 'wait', true)
    expect(late).toContain('pnpm service:restart')
    expect(late).toContain('pnpm app:box off')
    expect(boxDesc({ state: 'restarting', chats: 0 }, 'unlinked', true)).toContain('pnpm app:open')
  })
  it('기다리는 동안: 이어지면 새로 열고, 스위치가 지워졌으면 되돌아간 것으로 본다', () => {
    expect(boxNext(null)).toBe('wait')
    expect(boxNext({ state: 'restarting', chats: 0 })).toBe('wait')
    expect(boxNext('unlinked')).toBe('unlinked')
    expect(boxNext({ state: 'on', chats: 0 })).toBe('reload')
    expect(boxNext({ state: 'off', chats: 0 })).toBe('undone')
  })
})
