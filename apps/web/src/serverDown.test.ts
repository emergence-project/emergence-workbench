import { describe, expect, it } from 'vitest'
import { serverDownMessage } from './api/http'

describe('서버에 닿지 못할 때의 안내 (12/22)', () => {
  const COMMANDS = /pnpm|터미널|scripts\//
  it('설치한 앱과 윈도우에는 개발 명령 대신 앱을 다시 열라고 한다', () => {
    for (const x of [{ standalone: true, host: 'tauri.localhost' }, { standalone: true, host: '127.0.0.1' }, { windows: true }]) {
      expect(serverDownMessage(x)).toContain('앱을 종료했다가 다시 열어')
      expect(serverDownMessage(x)).not.toMatch(COMMANDS)
    }
  })
  it('폰처럼 다른 기기에서 열었으면 앱이 켜진 컴퓨터를 가리킨다', () => {
    expect(serverDownMessage({ host: 'my-mac.example.ts.net' })).toContain('앱이 켜져 있던 컴퓨터')
    expect(serverDownMessage({ host: '100.64.0.1' })).not.toMatch(COMMANDS)
  })
  it('저장소에서 연 화면은 명령을 그대로 알린다', () => {
    expect(serverDownMessage({ host: 'localhost' })).toContain('pnpm start')
    expect(serverDownMessage({})).toContain('적던 내용은 그대로 남아')
  })
})
