import { describe, expect, it } from 'vitest'
import type { ChatPlace } from './api'
import { autoOpenTarget, homeAddress, serverLinkState } from './ServerLink'

const place = (p: Partial<ChatPlace>): ChatPlace => ({ server: { machine: 'mini', label: 'Mac mini', this: false }, remote: true, live: true, url: 'https://mini.example.ts.net', open: false, ...p })

describe('연결 표시와 서버에서 열기 (1단계)', () => {
  it('서버가 다른 컴퓨터이고 닿으면 서버 화면 버튼, 닿지 않으면 「오프라인 사본」', () => {
    expect(serverLinkState(place({}), null)).toEqual({ kind: 'open', url: 'https://mini.example.ts.net/', name: 'Mac mini' })
    expect(serverLinkState(place({ live: false, error: '연결 거부' }), null)).toEqual({ kind: 'offline', name: 'Mac mini' })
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
  it('「닿으면 서버 화면으로 열기」는 켜져 있고 지금 닿을 때만', () => {
    expect(autoOpenTarget(place({ open: true }), serverLinkState(place({ open: true }), null))).toBe('https://mini.example.ts.net/')
    expect(autoOpenTarget(place({ open: false }), serverLinkState(place({}), null))).toBeNull()
    const off = place({ open: true, live: false })
    expect(autoOpenTarget(off, serverLinkState(off, null))).toBeNull()
  })
})
