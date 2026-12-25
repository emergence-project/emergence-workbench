// 설정 › 알림의 안내 (12/25 피드백 13:45 → 12/25 결정 「맥 앱 창도 맥 알림」): 같은 화면이 새 판 맥 앱 창(알림 플러그인 있음) · 예전 판 창 · 브라우저에 뜬다.
// 창마다 맞는 안내만: 예전 판은 다시 설치하라고, 새 판은 뜨지 않을 때 맥 설정을, 브라우저는 사이트 설정을
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AlertSettings, MAC_SETTINGS_NOTE, OLD_APP_NOTE, REMOTE_NOTE } from './AlertSettings'
import { probeDesktopNotify, resetDesktopNotify } from './osNotify'

const draw = () => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><AlertSettings /></QueryClientProvider>)
const SITE = '사이트 설정에서 알림을 허락하세요'
/** 맥 앱 창: plugin = 알림 명령이 든 새 판인가, host = 화면의 서버 (다른 컴퓨터의 서버 화면이면 창이 명령을 거절한다) */
const macWindow = (plugin: boolean, host = '127.0.0.1') => vi.stubGlobal('window', {
  __rwStandalone: true,
  location: { hostname: host },
  __TAURI_INTERNALS__: { invoke: async (cmd: string) => { if (!plugin) throw new Error(`${cmd} not allowed`); return 'granted' } },
})

describe('설정 › 알림의 안내', () => {
  afterEach(() => { vi.unstubAllGlobals(); resetDesktopNotify() })
  it('예전 판 맥 앱 창(플러그인 없음): 브라우저 안내가 아니라 다시 설치하면 맥 알림이 뜬다고 알린다', async () => {
    macWindow(false)
    vi.stubGlobal('Notification', { permission: 'denied', requestPermission: async () => 'denied' })
    await probeDesktopNotify()
    const html = draw()
    expect(html).toContain(OLD_APP_NOTE)
    expect(html).not.toContain(SITE)
    expect(html).not.toContain(MAC_SETTINGS_NOTE)
  })
  it('예전 판 창에 IPC가 아예 없어도 같은 안내', async () => {
    vi.stubGlobal('window', { __rwStandalone: false })
    vi.stubGlobal('Notification', undefined)
    await probeDesktopNotify()
    expect(draw()).toContain(OLD_APP_NOTE)
  })
  it('다른 컴퓨터의 서버 화면(https)에서는 다시 설치하라는 안내가 아니라 그 화면에서는 뜨지 않는다고', async () => {
    macWindow(false, 'mac-studio.example.ts.net')
    vi.stubGlobal('Notification', undefined)
    await probeDesktopNotify()
    const html = draw()
    expect(html).toContain(REMOTE_NOTE)
    expect(html).not.toContain(OLD_APP_NOTE)
    expect(html).not.toContain(MAC_SETTINGS_NOTE)
  })
  it('새 판 맥 앱 창(플러그인 있음): 예전 판 안내 대신, 뜨지 않으면 맥 설정에서 허락하라고만', async () => {
    macWindow(true)
    // 창의 WKWebView가 가진 Notification은 막힘이어도 플러그인을 따른다
    vi.stubGlobal('Notification', { permission: 'denied', requestPermission: async () => 'denied' })
    await probeDesktopNotify()
    const html = draw()
    expect(html).toContain(MAC_SETTINGS_NOTE)
    expect(html).not.toContain(OLD_APP_NOTE)
    expect(html).not.toContain(SITE)
  })
  it('맥 앱 창에서 플러그인을 확인하기 전에는 어느 안내도 띄우지 않는다', () => {
    macWindow(false)
    const html = draw()
    expect(html).not.toContain(OLD_APP_NOTE)
    expect(html).not.toContain(MAC_SETTINGS_NOTE)
  })
  it('브라우저에서 막혔으면 사이트 설정 안내 그대로', () => {
    vi.stubGlobal('Notification', { permission: 'denied', requestPermission: async () => 'denied' })
    const html = draw()
    expect(html).toContain(SITE)
    expect(html).not.toContain(OLD_APP_NOTE)
    expect(html).not.toContain(MAC_SETTINGS_NOTE)
  })
})
