import { describe, expect, it } from 'vitest'
import { relinkHow } from './api/http'
import { boxConfirm, boxDesc, boxNext } from './AppBoxRow'

describe('앱 개발 격리 켜기 (명세 134)', () => {
  it('확인 글: 다시 시작 · 폰의 QR · 다른 브라우저가 열릴 수 있음을 알린다', () => {
    expect(boxConfirm().lead).toContain('다시 시작')
    expect(boxConfirm().hint).toContain('QR')
    expect(boxConfirm().hint).toContain('다른 브라우저가 열릴 수 있습니다')
  })
  it('확인 글: 맥 앱 창이면 끊기는 것을, 옛 창일 수 있으면 새로 만들거나 크롬에서 켜는 길을 켜기 전에 알린다', () => {
    expect(boxConfirm(null).hint).not.toContain('맥 앱 창')
    const old = boxConfirm(true).hint
    for (const x of ['다시 열어도 연결되지 않습니다', 'pnpm desktop:build', 'pnpm app:open:chrome', 'QR']) expect(old).toContain(x)
    expect(boxConfirm(false).hint).toContain('다시 열면 연결됩니다')
    expect(boxConfirm(false).hint).not.toContain('pnpm')
  })
  it('줄의 글: 일하는 대화가 있으면 이유를, 오래 걸리면 풀 길을 보인다', () => {
    expect(boxDesc({ state: 'off', chats: 2 }, null, false)).toContain('대화 2개가 일하는 중')
    expect(boxDesc({ state: 'off', chats: 0 }, null, false)).not.toContain('일하는 중')
    expect(boxDesc({ state: 'restarting', chats: 0 }, 'wait', false)).toContain('다시 시작하는 중')
    const late = boxDesc({ state: 'restarting', chats: 0 }, 'wait', true)
    expect(late).toContain('pnpm service:restart')
    expect(late).toContain('pnpm app:box off')
    expect(boxDesc({ state: 'restarting', chats: 0 }, 'unlinked', true, () => relinkHow({}))).toContain('pnpm app:open')
  })
  it('기다리는 동안: 이어지면 새로 열고, 스위치가 지워졌으면 되돌아간 것으로 본다', () => {
    expect(boxNext(null)).toBe('wait')
    expect(boxNext({ state: 'restarting', chats: 0 })).toBe('wait')
    expect(boxNext('unlinked')).toBe('unlinked')
    expect(boxNext({ state: 'on', chats: 0 })).toBe('reload')
    expect(boxNext({ state: 'off', chats: 0 })).toBe('undone')
  })
})
