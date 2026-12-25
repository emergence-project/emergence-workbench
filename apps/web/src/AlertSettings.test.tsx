// 설정 › 알림의 안내 (12/25 피드백 13:45): 맥 앱 창은 알림 플러그인이 없어 늘 막힘으로 보인다. 브라우저 사이트 설정 안내 대신 맥 앱 창의 사실을 알린다
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AlertSettings, DESKTOP_NOTE } from './AlertSettings'

const draw = (desktop: boolean) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><AlertSettings desktop={desktop} /></QueryClientProvider>)
const SITE = '사이트 설정에서 알림을 허락하세요'

describe('설정 › 알림의 막힘 안내', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it('맥 앱 창에서는 브라우저 안내가 아니라 맥 앱 창이 아직 맥 알림을 띄우지 못한다고 알린다', () => {
    vi.stubGlobal('Notification', { permission: 'denied', requestPermission: async () => 'denied' })
    const html = draw(true)
    expect(html).toContain(DESKTOP_NOTE)
    expect(html).not.toContain(SITE)
  })
  it('브라우저에서 막혔으면 사이트 설정 안내 그대로', () => {
    vi.stubGlobal('Notification', { permission: 'denied', requestPermission: async () => 'denied' })
    const html = draw(false)
    expect(html).toContain(SITE)
    expect(html).not.toContain(DESKTOP_NOTE)
  })
  it('맥 앱 창에 Notification이 아예 없어도 같은 안내', () => {
    vi.stubGlobal('Notification', undefined)
    expect(draw(true)).toContain(DESKTOP_NOTE)
  })
})
