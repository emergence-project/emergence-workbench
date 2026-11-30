import { describe, expect, it } from 'vitest'
import type { ChatPlace } from './api'
import { askSoon, autoOpenStep, homeAddress, serverLinkState } from './ServerLink'

const place = (p: Partial<ChatPlace>): ChatPlace => ({ server: { machine: 'mini', label: 'Mac mini', this: false }, remote: true, live: true, checked: true, url: 'https://mini.example.ts.net', open: false, ...p })

describe('연결 표시와 서버에서 열기 (1단계)', () => {
  it('서버가 다른 컴퓨터이고 닿으면 서버 화면 버튼, 닿지 않으면 「오프라인 사본」', () => {
    expect(serverLinkState(place({}), null)).toEqual({ kind: 'open', url: 'https://mini.example.ts.net/', name: 'Mac mini' })
    expect(serverLinkState(place({ live: false, error: '연결 거부', url: undefined }), null)).toEqual({ kind: 'offline', name: 'Mac mini' })
  })
  it('아직 모르면(첫 연결 시도 전) 아무것도 보이지 않고 빨리 다시 묻는다', () => {
    const unknown = place({ live: false, checked: false, url: undefined })
    expect(serverLinkState(unknown, null).kind).toBe('none')
    expect(askSoon(unknown)).toBe(true)
    expect(askSoon(place({}))).toBe(false)
  })
  it('이어졌다가 끊겨 다시 잇는 1분 동안은 아무것도 보이지 않는다', () => {
    const r = place({ live: false, reconnecting: true, url: undefined })
    expect(serverLinkState(r, null).kind).toBe('none')
    expect(askSoon(r)).toBe(true)
  })
  it('닿아도 서버 화면이 열쇠 문이면(주소 없음) 버튼을 보이지 않는다', () => {
    expect(serverLinkState(place({ url: undefined }), null).kind).toBe('none')
  })
  it('서버가 없거나 이 컴퓨터가 서버면 아무것도 없다 (예제 모드)', () => {
    expect(serverLinkState(undefined, null).kind).toBe('none')
    expect(serverLinkState(place({ server: null, remote: false, live: false, url: undefined }), null).kind).toBe('none')
    expect(serverLinkState(place({ server: { machine: 'studio', this: true }, remote: false, live: false, url: undefined }), null).kind).toBe('none')
  })
  it('다른 컴퓨터의 창 안에서 서버 화면을 보면 「이 컴퓨터로」', () => {
    const home = homeAddress('https://mini.example.ts.net', 'http://127.0.0.1:5174/')
    expect(home).toBe('http://127.0.0.1:5174/')
    expect(serverLinkState(place({ server: { machine: 'mini', label: 'Mac mini', this: true }, remote: false, url: undefined }), home)).toEqual({ kind: 'back', home: 'http://127.0.0.1:5174/', name: 'Mac mini' })
    // 서버 자기 창 · 브라우저 · 폰: 창이 넣은 주소가 없거나 지금 출처와 같다
    expect(homeAddress('http://127.0.0.1:5174', 'http://127.0.0.1:5174/')).toBeNull()
    expect(homeAddress('https://mini.example.ts.net', undefined)).toBeNull()
    expect(homeAddress('https://mini.example.ts.net', 'javascript:alert(1)')).toBeNull()
    expect(homeAddress('https://mini.example.ts.net', 'not a url')).toBeNull()
  })
  it('「닿으면 서버 화면으로 열기」: 첫 답이 아직 모름이면 기다렸다가, 닿는다고 알게 된 답에서 한 번 넘어간다', () => {
    // 앱 서버가 막 켜짐: 아직 모름 → 표를 세우지 않는다
    expect(autoOpenStep(place({ open: true, live: false, checked: false, url: undefined }), null, false)).toEqual({ mark: false, go: null })
    // 다음 답: 닿음 → 넘어간다
    expect(autoOpenStep(place({ open: true }), null, false)).toEqual({ mark: true, go: 'https://mini.example.ts.net/' })
    // 꺼져 있으면 표만 세운다
    expect(autoOpenStep(place({ open: false }), null, false)).toEqual({ mark: true, go: null })
    // 알게 된 첫 답이 닿지 않음이면 표만 세우고, 뒤에 닿아도 끌고 가지 않는다
    expect(autoOpenStep(place({ open: true, live: false, url: undefined }), null, false)).toEqual({ mark: true, go: null })
    expect(autoOpenStep(place({ open: true }), null, true)).toEqual({ mark: false, go: null })
  })
  it('「이 컴퓨터로」로 돌아온 뒤 다시 끌려가지 않는다 (서버 화면에서는 따지지 않고, 돌아온 창은 이미 따졌다)', () => {
    const onServer = place({ server: { machine: 'mini', this: true }, remote: false, url: undefined, open: true })
    expect(autoOpenStep(onServer, 'http://127.0.0.1:5174/', false)).toEqual({ mark: false, go: null })
    expect(autoOpenStep(place({ open: true }), null, true).go).toBeNull()
  })
})
