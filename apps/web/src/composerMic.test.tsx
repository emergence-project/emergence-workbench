import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'

// The microphone needs the local Mac app and the dictation setting; here only its place in the composer is checked
const mic = vi.hoisted(() => ({ on: true }))
vi.mock('./VoiceInput', () => ({
  onLocalMac: () => true,
  useVoiceArea: () => ({ active: false, start: () => undefined, clear: () => undefined, mic: mic.on ? <i data-ui="mic" /> : null, panel: null, result: null }),
}))

// Some stores of the composer have no server snapshot: draw them with the browser one
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>()
  const useSyncExternalStore: typeof react.useSyncExternalStore = (subscribe, get, server) => react.useSyncExternalStore(subscribe, get, server ?? get)
  return { ...react, useSyncExternalStore }
})

const { Composer } = await import('./ChatComposer')
type Props = Parameters<typeof Composer>[0]
const draw = (onStop?: () => void) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}>
    <Composer {...{ rid: 'demo', settings: { agent: 'claude', model: 'opus', effort: 'high', trust: 'auto' }, onSettings: () => undefined, onSubmit: async () => undefined, onStop, placeholder: '' } as unknown as Props} />
  </QueryClientProvider>)

it('일하는 중에 글이 비어 있어도 멈추기 왼쪽에 마이크가 보인다', () => {
  mic.on = true
  expect(draw(() => undefined)).toMatch(/<i data-ui="mic"><\/i><button[^>]*data-ui="대화 멈추기"/)
  expect(draw()).toMatch(/<i data-ui="mic"><\/i><button[^>]*data-ui="지시 보내기"/)
})

it('받아쓰기를 끄면 멈추기만 보인다', () => {
  mic.on = false
  const html = draw(() => undefined)
  expect(html).toContain('data-ui="대화 멈추기"')
  expect(html).not.toContain('data-ui="mic"')
})
