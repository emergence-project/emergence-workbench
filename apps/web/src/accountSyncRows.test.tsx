// 계정 › 캘린더와 메모의 두 줄: 상태마다 보이는 글과 할 일 (2027-01-01 승인 시안: 좋을 때는 한 줄, 문제가 있을 때만 까닭과 단추)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CalendarRow } from './CalendarFeedSettings'
import { MemoSyncRow } from './MemoSyncRow'
import type { CalendarFeeds } from './api'
import { qk } from './queries'

const now = new Date()
const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 5)
/** 줄의 단추 이름들 (달력의 「추가」는 늘 있어 뺀다) */
const buttons = (html: string) => [...html.matchAll(/<(?:button|a)[^>]*data-ui="([^"]+)"/g)].map((m) => m[1]).filter((n) => n !== '달력 주소 추가')
const text = (html: string) => html.replace(/<[^>]+>/g, '')

describe('메모 줄', () => {
  const repo = { state: 'ok', branch: 'main', remote: null }
  const draw = (personal: object | null, sync: object | null = null) => {
    const client = new QueryClient()
    if (personal) client.setQueryData(qk.personalRepo, { repo, app: null, lastPull: null, lastOk: null, pushError: null, ...personal })
    client.setQueryData(qk.account, { sync })
    return renderToStaticMarkup(<QueryClientProvider client={client}><MemoSyncRow /></QueryClientProvider>)
  }
  it('아직 읽지 못했으면 읽는 중', () => {
    expect(text(draw(null))).toContain('읽는 중')
  })
  it('맞췄으면 때와 함께 한 줄이고 단추가 없다', () => {
    const html = draw({ lastOk: at.getTime(), lastPull: { at: at.getTime(), error: null } })
    expect(text(html)).toContain('내 컴퓨터 모두에서 보입니다 · 09:05에 맞춤')
    expect(buttons(html)).toEqual([])
    expect(html).not.toContain('role="alert"')
  })
  it('받지 못했거나 올리지 못했으면 까닭과 「동기화하기」', () => {
    const pull = draw({ lastOk: at.getTime(), lastPull: { at: now.getTime(), error: '받지 못한 까닭' } })
    expect(text(pull)).toContain('09:05 뒤로 맞추지 못했습니다. 받지 못한 까닭')
    const push = draw({ lastOk: null, lastPull: { at: now.getTime(), error: null }, pushError: '올리지 못한 까닭' })
    expect(text(push)).toContain('맞추지 못했습니다. 올리지 못한 까닭')
    for (const html of [pull, push]) { expect(buttons(html)).toEqual(['메모 동기화하기']); expect(html).toContain('role="alert"') }
  })
  it('개인 저장소가 없으면 정하게 하고, 설치판이면 이 컴퓨터에만 있다고만 적는다', () => {
    const none = draw({ repo: null })
    expect(text(none)).toContain('이 컴퓨터에만 있습니다. 개인 저장소를 정하면')
    expect(buttons(none)).toEqual(['개인 저장소 정하기'])
    const bundled = draw({ repo: null }, { on: true })
    expect(text(bundled)).toContain('이 컴퓨터에만 있습니다.')
    expect(buttons(bundled)).toEqual([])
  })
})

describe('구글 캘린더 줄', () => {
  const feed = { id: '00000000', label: '연구', host: 'calendar.google.com', added: at.toISOString() }
  const draw = (sync: Partial<CalendarFeeds['sync']>, o: { none?: true; canConnect?: false; google?: true; busy?: true } = {}) => renderToStaticMarkup(
    <CalendarRow got={{ calendars: o.none ? [] : [feed], sync: { connected: true, running: false, at: null, error: null, ...sync } }} googleConnected={!!o.google} canConnect={o.canConnect ?? true} busy={!!o.busy} onConnect={() => {}} onSync={() => {}} onAdd={() => {}} />)

  it('맞췄으면 때와 함께 한 줄이고, 처음 맞추는 동안에는 맞추는 중', () => {
    const ok = draw({ at: at.toISOString() })
    expect(text(ok)).toContain('내 컴퓨터 모두에서 보입니다 · 09:05에 맞춤')
    expect(buttons(ok)).toEqual([])
    expect(text(draw({ running: true }))).toContain('다른 컴퓨터와 맞추는 중')
  })
  it('맞추지 못했으면 까닭과 「동기화하기」, 맞추는 중에는 누를 수 없다', () => {
    const html = draw({ at: at.toISOString(), error: '까닭' })
    expect(text(html)).toContain('09:05 뒤로 맞추지 못했습니다. 까닭')
    expect(buttons(html)).toEqual(['캘린더 동기화하기'])
    expect(html).not.toContain('disabled')
    for (const wait of [draw({ error: '까닭', running: true }), draw({ error: '까닭' }, { busy: true })]) expect(wait).toMatch(/disabled[^>]*>맞추는 중…/)
  })
  it('로그인이 만료됐으면 「다시 연결」만 보인다', () => {
    const html = draw({ expired: true, error: '까닭' })
    expect(text(html)).toContain('구글 로그인이 만료되어')
    expect(buttons(html)).toEqual(['캘린더 구글 다시 연결'])
  })
  it('연결하지 않았으면 이 컴퓨터에서만 보인다고 적고, 연결할 수 있을 때만 단추를 둔다', () => {
    const html = draw({ connected: false })
    expect(text(html)).toContain('이 컴퓨터에서만 보입니다.')
    expect(buttons(html)).toEqual(['캘린더 구글에 연결'])
    expect(buttons(draw({ connected: false }, { canConnect: false }))).toEqual([])
  })
  it('주소가 없으면 무엇을 넣는지 적고, 계정만 연결한 사람에게는 바뀐 것을 알린다', () => {
    const html = draw({ connected: false }, { none: true })
    expect(text(html)).toContain('iCal 형식의 비공개 주소')
    expect(buttons(html)).toEqual([])
    expect(html).not.toContain('캘린더 연결 바뀜')
    expect(draw({}, { none: true, google: true })).toContain('캘린더 연결 바뀜')
  })
})
