// 「자동 처리」 옆의 서버 글 (12/28 피드백 「왜 안닿는거지..?」): 한 번 실패한 글이 남지 않고 스스로 다시 읽는지, 까닭에 따라 말이 나뉘는지
import { environmentManager, QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_AGENT_SETTINGS } from '@rw/core'
import type { AgentSettings } from '@rw/core/contract/settings'
import { AWAY_MS, agentSettingsQuery } from './agentSettingsQuery'
import { InstantToggle } from './FeedbackSend'
import { qk } from './queries'

const settings = (place?: AgentSettings['place']): AgentSettings => ({ ...DEFAULT_AGENT_SETTINGS, feedback: 'instant', ...(place && { place }) })
const away = (failed?: 'unreachable' | 'answered') => settings({ server: 'studio', error: '자세한 까닭', ...(failed && { failed }) })

function html(s: AgentSettings) {
  const client = new QueryClient()
  client.setQueryData(qk.agentChatList(), { app: true, chats: [] })
  client.setQueryData(qk.agentSettings, s)
  return renderToStaticMarkup(<QueryClientProvider client={client}><InstantToggle /></QueryClientProvider>)
}

describe('「자동 처리」 옆의 서버 글', () => {
  it('닿지 못한 것과 오류로 답한 것을 나누어 말하고, 「다시 시도」가 있다. 까닭을 모르면 닿지 않음', () => {
    expect(html(away('unreachable'))).toContain('서버(studio)에 닿지 않음')
    expect(html(away())).toContain('서버(studio)에 닿지 않음')
    expect(html(away('answered'))).toContain('서버(studio)가 오류로 답함')
    expect(html(away('answered'))).toContain('다시 시도')
    expect(html(away('answered'))).toContain('data-tip="자세한 까닭"')
  })
  it('읽혔으면 글과 단추가 없다', () => {
    const ok = html(settings({ server: 'studio' }))
    expect(ok).not.toContain('error-text')
    expect(ok).not.toContain('다시 시도')
  })
})

describe('에이전트 설정 다시 읽기', () => {
  afterEach(() => { vi.useRealTimers(); environmentManager.setIsServer(() => typeof window === 'undefined') })
  it('서버의 값을 읽지 못한 동안만 다시 읽고, 읽히면 멈춘다', async () => {
    vi.useFakeTimers()
    // 시험에는 창이 없어 서버로 보고 되풀이 읽기를 끈다: 브라우저처럼 돌린다
    environmentManager.setIsServer(() => false)
    const read = vi.fn<() => Promise<AgentSettings>>().mockResolvedValueOnce(away('unreachable')).mockResolvedValueOnce(away('unreachable')).mockResolvedValue(settings({ server: 'studio' }))
    const client = new QueryClient()
    const seen = new QueryObserver(client, { ...agentSettingsQuery, queryFn: read, refetchIntervalInBackground: true })
    const stop = seen.subscribe(() => undefined)
    await vi.advanceTimersByTimeAsync(0)
    expect(read).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(AWAY_MS * 2 + 100)
    expect(read).toHaveBeenCalledTimes(3)
    expect(seen.getCurrentResult().data?.place?.error).toBeUndefined()
    await vi.advanceTimersByTimeAsync(AWAY_MS * 10)
    expect(read).toHaveBeenCalledTimes(3)
    stop()
  })
})
