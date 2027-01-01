// 폰 「답할 것」의 「내가 확인」 (12/28): 보지 않고 승인하는 길(한꺼번에 · 줄에서 바로)에 들지 않고, 줄의 단추는 조건을 보이는 시트를 연다.
// 줄을 눌러 시트가 뜨는 것까지는 브라우저로 본다: 화면 그림 phone-feedback-check
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ComponentProps, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FeedbackItem } from '../api'
import type { Button as ButtonPart } from '../parts/Button'
import type { TurnItem } from './turns'

const seen = vi.hoisted(() => ({ items: [] as TurnItem[], clicks: {} as Record<string, () => unknown>, review: vi.fn(async (_key: string, _verdict: string, _note?: string, _base?: string) => ({})) }))
vi.mock('./turns', async (orig) => ({ ...(await orig<typeof import('./turns')>()), useTurns: () => ({ items: seen.items, count: 0, loading: false, projects: [], failed: { research: [], feedback: [] } }) satisfies ReturnType<typeof import('./turns')['useTurns']> }))
vi.mock('../api', async (orig) => {
  const real = await orig<typeof import('../api')>()
  return { ...real, api: { ...real.api, reviewFeedback: seen.review } }
})
vi.mock('../parts/Button', async (orig) => {
  const real = await orig<typeof import('../parts/Button')>()
  return { ...real, Button: (p: ComponentProps<typeof ButtonPart> & { 'data-ui'?: string }) => { if (p['data-ui']) seen.clicks[p['data-ui']] = p.onClick as () => unknown; return <real.Button {...p} /> } }
})
const { ConfirmLine, PhoneTurns, TurnSheet } = await import('./PhoneTurns')

const turn = (key: string, done_when: object[]): TurnItem => ({
  kind: 'feedback', key: `fb:${key}`, at: '2026-12-28T10:00', turn: 'confirm',
  item: { key, date: '2026-12-28', time: '10:00', target: '피드백', n: 1, text: key, kind: '수정', status: { state: '반영', note: '수정 완료 (#9)', handled_at: '2026-12-28T10:00', done_when } } as unknown as FeedbackItem,
})
const plain = turn('목록 고침', [{ text: '목록이 보인다.', pr: true }])
const mine = turn('창 고침', [{ text: '목록이 보인다.', pr: true }, { text: '맥 앱 창에서도 같다.', user: true }, { text: '소리가 난다.', user: true }])
const draw = (node: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>)
const list = (...items: TurnItem[]) => { seen.items = items; return draw(<PhoneTurns onSaved={() => undefined} />) }

describe('폰 「답할 것」의 「내가 확인」', () => {
  beforeEach(() => { seen.clicks = {}; seen.review.mockClear() })

  it('「확인만 모두 승인」은 「내가 확인」이 남은 피드백을 빼고 승인한다', async () => {
    expect(list(plain, mine)).toContain('승인 한 번이면 끝나는 1개를')
    seen.clicks['확인만 모두 승인']!()
    await vi.waitFor(() => expect(seen.review).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r))
    expect(seen.review.mock.calls).toEqual([['목록 고침', '승인', undefined, '2026-12-28T10:00']])
  })

  it('「내가 확인」이 남은 것뿐이면 줄은 보이고 「확인만 모두 승인」은 없다', () => {
    const html = list(mine)
    expect(html).toContain('data-ui="확인만 줄"')
    expect(html).not.toContain('확인만 모두 승인')
  })

  it('그 줄의 단추는 「내가 확인 n」 하나이고, 누르면 승인하지 않고 시트를 연다', () => {
    const onOpen = vi.fn(), onApprove = vi.fn()
    const html = draw(<ConfirmLine x={mine} onOpen={onOpen} busy={false} onApprove={onApprove} />)
    expect(html.match(/<button/g)).toHaveLength(1)
    expect(html).toMatch(/내가 확인 2<\/button>/)
    seen.clicks['내가 확인할 조건']!()
    expect([onOpen.mock.calls.length, onApprove.mock.calls.length]).toEqual([1, 0])
  })

  it('볼 조건이 없는 줄은 지금처럼 바로 승인한다', () => {
    const onOpen = vi.fn(), onApprove = vi.fn()
    expect(draw(<ConfirmLine x={plain} onOpen={onOpen} busy={false} onApprove={onApprove} />)).not.toContain('내가 확인')
    seen.clicks['승인']!()
    expect([onOpen.mock.calls.length, onApprove.mock.calls.length]).toEqual([0, 1])
  })

  it('시트는 내가 확인할 조건만 줄마다 보이고, 조건이 없으면 그 칸이 없다', () => {
    const html = draw(<TurnSheet x={mine} onClose={() => undefined} onSaved={() => undefined} />)
    expect(html).toContain('☐ 맥 앱 창에서도 같다.')
    expect(html).toContain('☐ 소리가 난다.')
    expect(html).not.toContain('☐ 목록이 보인다.')
    expect(html).toContain('data-ui="처리 승인"')
    expect(draw(<TurnSheet x={plain} onClose={() => undefined} onSaved={() => undefined} />)).not.toContain('내가 확인할 조건')
  })
})
