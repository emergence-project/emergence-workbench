import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'

vi.mock('./VoiceInput', () => ({
  onLocalMac: () => false,
  useVoiceArea: () => ({ active: false, start: () => undefined, clear: () => undefined, mic: null, panel: null, result: null }),
}))
// 입력란의 저장소 가운데 서버 쪽 값이 없는 것은 브라우저 쪽 값으로 그린다 (composerMic.test.tsx와 같다)
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>()
  const useSyncExternalStore: typeof react.useSyncExternalStore = (subscribe, get, server) => react.useSyncExternalStore(subscribe, get, server ?? get)
  return { ...react, useSyncExternalStore }
})
vi.stubGlobal('window', Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => undefined }) }))

const { addDraftPictures, Composer } = await import('./ChatComposer')
type Props = Parameters<typeof Composer>[0]
const cards = (keep: string) => [...renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}>
    <Composer {...{ rid: 'demo', keep, settings: { agent: 'claude', model: 'opus', effort: 'high', trust: 'auto' }, onSettings: () => undefined, onSubmit: async () => undefined, placeholder: '' } as unknown as Props} />
  </QueryClientProvider>).matchAll(/aria-label="그림 · ([^"]*)"/g)].map((m) => m[1])
const pic = (name: string) => ({ type: 'image/jpeg' as const, data: 'AA', name })

it('녹화하는 동안 입력란이 사라졌어도, 그 대화로 돌아오면 그림이 붙어 있다', () => {
  expect(addDraftPictures('chat-a', [pic('녹화 1'), pic('녹화 2')])).toBe(0)
  expect(cards('chat-a')).toEqual(['녹화 1', '녹화 2'])
  expect(cards('chat-b')).toEqual([])
})

it('먼저 붙인 그림을 지우지 않고, 자리가 없어 빠진 수를 알린다', () => {
  addDraftPictures('chat-c', [pic('앞 1'), pic('앞 2'), pic('앞 3')])
  expect(addDraftPictures('chat-c', [pic('녹화 1'), pic('녹화 2')])).toBe(1)
  expect(cards('chat-c')).toEqual(['앞 1', '앞 2', '앞 3', '녹화 1'])
})
